import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { computeOc, isOcTaxType, validateOcAmounts, type OcCalcInput } from '@/lib/oc-calc'
import { getOcAmendBlock } from '@/lib/oc-amend-guard'
import { normalizeFreightResponsibility } from '@/lib/oc-freight'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const SETUP_MESSAGE = 'OC amendments are not set up yet. Please run scripts/145_oc_amendments.sql first.'

// GET /api/orders/[id]/amend — opening an amendment: eligibility + latest saved OC.
// Read-only: never creates a version or touches the amendment counter.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  const { data: order, error } = await service.from('orders').select('*').eq('id', id).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })

  const block = await getOcAmendBlock(service, id)
  const current = Number(order.oc_amendment_number ?? 0)
  return NextResponse.json({
    order,
    ocNumber: order.order_number,
    currentAmendmentNumber: current,
    nextAmendmentNumber: current + 1,
    blocked: block.blocked,
    reason: block.reason,
  })
}

// POST /api/orders/[id]/amend — save the amendment as a new version.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const service = getServiceClient()

  const { data: order, error: orderErr } = await service.from('orders').select('*').eq('id', id).maybeSingle()
  if (orderErr) return NextResponse.json({ error: orderErr.message }, { status: 500 })
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })

  // Re-checked on save: downstream use may have happened after the form was opened.
  const block = await getOcAmendBlock(service, id)
  if (block.blocked) {
    return NextResponse.json({ error: block.reason, blocked: true }, { status: block.checkFailed ? 500 : 409 })
  }

  const current = Number(order.oc_amendment_number ?? 0)
  if (body.expectedAmendmentNumber !== undefined && Number(body.expectedAmendmentNumber) !== current) {
    return NextResponse.json(
      { error: `This OC was amended by someone else (now at Amendment ${current}). Reopen Amend OC to continue from the latest version.` },
      { status: 409 },
    )
  }
  const next = current + 1

  const lineItems: Array<{ quantity: number; rate: number; totalValue: number }> = body.lineItems ?? []

  // ── Customized product lines: same validations as OC creation ───────────
  // Configurations created by this same OC in an earlier version are reused.
  const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`)
  const customizedLines = (lineItems as any[])
    .map((li, index) => ({ li, index }))
    .filter(({ li }) => li?.lineType !== 'component' && li?.productKind === 'customized')
  const newCustomizedLines: Array<{ li: any; index: number }> = []
  const seenNewIds = new Set<string>()
  for (const { li, index } of customizedLines) {
    const lineNo = index + 1
    const customId = String(li.productCode ?? '').trim()
    if (!customId) {
      return NextResponse.json({ error: `Line ${lineNo}: enter or select a Customized Item ID.` }, { status: 400 })
    }
    if (!String(li.sourceProductCode ?? '').trim()) {
      return NextResponse.json({ error: `Line ${lineNo}: select the standard Product this customization is based on.` }, { status: 400 })
    }

    if (li.customConfigId) {
      const { data: existing, error: existingErr } = await service
        .from('customized_item_configs')
        .select('id, customized_item_id')
        .eq('id', li.customConfigId)
        .maybeSingle()
      if (existingErr) return NextResponse.json({ error: existingErr.message }, { status: 500 })
      if (!existing || String(existing.customized_item_id).toLowerCase() !== customId.toLowerCase()) {
        return NextResponse.json({ error: `Line ${lineNo}: the selected customized configuration could not be found. Please select it again.` }, { status: 400 })
      }
      continue
    }

    const key = customId.toUpperCase()
    if (seenNewIds.has(key)) {
      return NextResponse.json({ error: `Line ${lineNo}: Customized Item ID "${customId}" is used on more than one new line. Select the existing configuration instead.` }, { status: 409 })
    }
    seenNewIds.add(key)

    const { data: clash, error: clashErr } = await service
      .from('customized_item_configs')
      .select('id, source_order_id')
      .ilike('customized_item_id', escapeLike(customId))
      .limit(5)
    if (clashErr) return NextResponse.json({ error: clashErr.message }, { status: 500 })
    if (clash && clash.length > 0) {
      const ownConfig = clash.some((c: { source_order_id: string | null }) => c.source_order_id === id)
      if (!ownConfig) {
        return NextResponse.json({ error: `Line ${lineNo}: Customized Item ID "${customId}" already exists. Select the existing configuration instead of creating a new one.` }, { status: 409 })
      }
      continue
    }
    newCustomizedLines.push({ li, index })
  }

  const quotationLinkFields: Record<string, unknown> = body.quotationId
    ? { quotation_id: body.quotationId, quotation_amendment: body.quotationAmendment || null }
    : {}
  const totalOrderValue = lineItems.reduce((sum: number, item) => sum + (item.totalValue ?? 0), 0)

  // ── Discount / Tax Type / Extra Charges / Round Off (same as OC creation) ─
  let savedLineItems: unknown[] = lineItems
  let ocAmountFields: Record<string, unknown> = {}
  let advanceBase = totalOrderValue
  if (isOcTaxType(body.taxType)) {
    const ocInput: OcCalcInput = {
      lines: (lineItems as any[]).map((li) => ({
        quantity: li?.quantity,
        rate: li?.rate,
        cgstRate: li?.cgstRate,
        sgstRate: li?.sgstRate,
        igstRate: li?.igstRate,
      })),
      taxType: body.taxType,
      discountType: body.discountType,
      discountValue: body.discountValue,
      packing: {
        amount: body.packingCharges,
        cgstRate: body.packingCgstRate,
        sgstRate: body.packingSgstRate,
        igstRate: body.packingIgstRate,
      },
      freight: {
        amount: body.freightCharges,
        cgstRate: body.freightCgstRate,
        sgstRate: body.freightSgstRate,
        igstRate: body.freightIgstRate,
      },
      roundOffMode: body.roundOffMode,
      currency: body.currency,
    }
    const ocError = validateOcAmounts(ocInput)
    if (ocError) return NextResponse.json({ error: ocError }, { status: 400 })

    const oc = computeOc(ocInput)
    advanceBase = oc.grandTotal
    const rateOrNull = (v: unknown) => (String(v ?? '').trim() === '' ? null : Number(v))
    const hasDiscount = body.discountType === 'percentage' || body.discountType === 'fixed'

    savedLineItems = (lineItems as any[]).map((li, i) => ({
      ...li,
      cgstRate: Number(li?.cgstRate) || 0,
      sgstRate: Number(li?.sgstRate) || 0,
      igstRate: Number(li?.igstRate) || 0,
      discountShare: oc.lines[i].discountShare,
      taxableAfterDiscount: oc.lines[i].taxableAfterDiscount,
      cgstAmount: oc.lines[i].cgstAmount,
      sgstAmount: oc.lines[i].sgstAmount,
      igstAmount: oc.lines[i].igstAmount,
      lineTotal: oc.lines[i].total,
    }))

    ocAmountFields = {
      tax_type: body.taxType,
      discount_type: hasDiscount ? body.discountType : null,
      discount_value: hasDiscount ? rateOrNull(body.discountValue) : null,
      discount_amount: oc.discountAmount,
      subtotal_amount: oc.subtotal,
      taxable_after_discount: oc.taxableAfterDiscount,
      packing_charges: oc.packing.amount,
      packing_cgst_rate: oc.packing.cgstRate,
      packing_sgst_rate: oc.packing.sgstRate,
      packing_igst_rate: oc.packing.igstRate,
      freight_charges: oc.freight.amount,
      freight_cgst_rate: oc.freight.cgstRate,
      freight_sgst_rate: oc.freight.sgstRate,
      freight_igst_rate: oc.freight.igstRate,
      extra_charges_amount: oc.extraChargesAmount,
      total_taxable_amount: oc.totalTaxable,
      cgst_total: oc.cgstTotal,
      sgst_total: oc.sgstTotal,
      igst_total: oc.igstTotal,
      total_tax_amount: oc.totalTax,
      grand_total_before_round_off: oc.grandTotalBeforeRoundOff,
      round_off_mode: oc.roundOffMode,
      round_off_adjustment: oc.roundOffAdjustment,
      grand_total: oc.grandTotal,
      grand_total_words: oc.words.total,
      cgst_words: oc.words.cgst,
      sgst_words: oc.words.sgst,
      igst_words: oc.words.igst,
    }
  }

  let riskPoints = 0
  if (body.newDesign) riskPoints += 2
  if (body.importedMaterial) riskPoints += 1
  if (body.criticalDelivery) riskPoints += 2
  if (body.customerOutstanding) riskPoints += 2
  if (body.advancePending) riskPoints += 1
  if (body.deliveryPriority === 'critical') riskPoints += 2
  if (body.productCategory === 'custom') riskPoints += 1
  const riskScore = riskPoints >= 6 ? 'high' : riskPoints >= 3 ? 'medium' : 'low'

  const advancePercentage = Number(body.advancePercentage) || 0
  const creditDaysRaw = body.creditDays
  const creditDays = creditDaysRaw === null || creditDaysRaw === undefined || String(creditDaysRaw).trim() === ''
    ? null
    : Number(creditDaysRaw)

  // order_number, stage, status, created_by, milestone_based_payment and the
  // downstream tables are intentionally not touched.
  const updateFields: Record<string, unknown> = {
    customer_name: body.customerName || null,
    customer_code: body.customerCode || null,
    contact_person: body.contactPerson || null,
    mobile_number: body.mobileNumber || null,
    email: body.email || null,
    gst_number: body.gstNumber || null,
    pan_number: body.panNumber || null,
    billing_address: body.billingAddress || null,
    shipping_address: body.shippingAddress || null,
    state: body.state || null,
    country: body.country || null,
    pincode: body.pincode || null,
    customer_po_number: body.customerPONumber || null,
    po_date: body.poDate || null,
    po_value: body.poValue || 0,
    currency: body.currency || 'INR',
    quotation_number: body.quotationNumber || null,
    quotation_date: body.quotationDate || null,
    ...quotationLinkFields,
    revision_number: body.revisionNumber || null,
    sales_person: body.salesPerson || null,
    line_items: savedLineItems,
    ...ocAmountFields,
    required_delivery_date: body.requiredDeliveryDate || null,
    partial_dispatch_allowed: body.partialDispatchAllowed ?? false,
    delivery_priority: body.deliveryPriority || 'normal',
    project_name: body.projectName || null,
    advance_percentage: advancePercentage,
    advance_amount: round2((advancePercentage / 100) * advanceBase),
    credit_days: creditDays,
    payment_terms: body.paymentTerms || null,
    freight_scope: normalizeFreightResponsibility(body.freightScope),
    insurance_scope: body.insuranceScope || 'vithram',
    dispatch_location: body.dispatchLocation || null,
    transport_mode: body.transportMode || null,
    logistics_provider_code: body.logisticsProviderCode || null,
    logistics_provider_name: body.logisticsProviderName || null,
    logistics_contact_person: body.logisticsContactPerson || null,
    logistics_phone: body.logisticsPhone || null,
    logistics_email: body.logisticsEmail || null,
    logistics_payment_type: body.logisticsPaymentType || null,
    product_type: body.productType || null,
    pump_type: body.pumpType || null,
    material_grade: body.materialGrade || null,
    pressure_rating: body.pressureRating || null,
    special_requirements: body.specialRequirements || null,
    customer_specifications: body.customerSpecifications || null,
    product_category: body.productCategory || 'standard',
    number_of_components: body.numberOfComponents || 0,
    estimated_work_centres: body.estimatedWorkCentres || 0,
    estimated_production_hours: body.estimatedProductionHours || 0,
    estimated_material_cost: body.estimatedMaterialCost || 0,
    sales_owner: body.salesOwner || null,
    project_owner: body.projectOwner || null,
    planning_owner: body.planningOwner || null,
    engineering_owner: body.engineeringOwner || null,
    new_design: body.newDesign ?? false,
    imported_material: body.importedMaterial ?? false,
    critical_delivery: body.criticalDelivery ?? false,
    customer_outstanding: body.customerOutstanding ?? false,
    advance_pending: body.advancePending ?? false,
    risk_score: riskScore,
    total_order_value: totalOrderValue,
    oc_amendment_number: next,
  }

  // 1. Make sure the version being replaced is preserved (original OC = 0).
  const { data: baseline, error: baselineErr } = await service
    .from('order_amendments')
    .select('id')
    .eq('order_id', id)
    .eq('amendment_number', current)
    .maybeSingle()
  if (baselineErr) {
    const missing = baselineErr.code === '42P01' || baselineErr.code === 'PGRST205'
    return NextResponse.json({ error: missing ? SETUP_MESSAGE : baselineErr.message }, { status: 500 })
  }
  if (!baseline) {
    const { error: baseInsertErr } = await service.from('order_amendments').insert({
      order_id: id,
      order_number: order.order_number,
      amendment_number: current,
      snapshot: order,
      created_by: order.created_by ?? null,
      created_at: order.created_at ?? undefined,
    })
    if (baseInsertErr && baseInsertErr.code !== '23505') {
      return NextResponse.json({ error: baseInsertErr.message }, { status: 500 })
    }
  }

  // 2. Insert the new version first; the unique key rejects a concurrent save of the same number.
  const { error: versionErr } = await service.from('order_amendments').insert({
    order_id: id,
    order_number: order.order_number,
    amendment_number: next,
    snapshot: { ...order, ...updateFields },
    created_by: user.id,
  })
  if (versionErr) {
    if (versionErr.code === '23505') {
      return NextResponse.json({ error: 'This OC was just amended by someone else. Reopen Amend OC to continue from the latest version.' }, { status: 409 })
    }
    return NextResponse.json({ error: versionErr.message }, { status: 500 })
  }

  // 3. Move the live order to the new version (only if nobody else has since).
  const { data: updated, error: updateErr } = await service
    .from('orders')
    .update(updateFields)
    .eq('id', id)
    .eq('oc_amendment_number', current)
    .select()
    .maybeSingle()

  if (updateErr || !updated) {
    await service.from('order_amendments').delete().eq('order_id', id).eq('amendment_number', next)
    if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 400 })
    return NextResponse.json({ error: 'This OC was just amended by someone else. Reopen Amend OC to continue from the latest version.' }, { status: 409 })
  }

  // New customized configurations only; existing ones are never modified.
  if (newCustomizedLines.length > 0) {
    const configRows = newCustomizedLines.map(({ li, index }) => ({
      customized_item_id: String(li.productCode).trim(),
      description: li.productDescription || null,
      source_product_code: li.sourceProductCode || null,
      source_product_name: li.sourceProductName || null,
      uom: li.uom || null,
      hsn_code: li.hsnCode || null,
      source_order_id: id,
      source_order_number: order.order_number,
      source_line_no: index + 1,
      created_by: user.id,
    }))
    const { error: configErr } = await service.from('customized_item_configs').insert(configRows)
    if (configErr) console.error('[v0] Customized config save error (amend):', configErr.message)
  }

  return NextResponse.json({ order: updated, orderNumber: order.order_number, amendmentNumber: next })
}
