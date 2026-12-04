import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { computeOc, isOcTaxType, validateOcAmounts, type OcCalcInput } from '@/lib/oc-calc'
import { normalizeFreightResponsibility } from '@/lib/oc-freight'
import { resolveBomParts, fetchBomInventoryItem, insertBomPart } from '@/lib/order-bom-planning'
import {
  OC_NUMBER_MAX_LENGTH,
  findOcNumberClash,
  generateAutomaticOcNumber,
  normalizeOcNumberMode,
} from '@/lib/oc-number'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/orders  — create a new order + seed its department checklists
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  // OC Number: generated only here (Create Order), never while preparing or auto-saving a draft.
  const ocNumberMode = normalizeOcNumberMode(body.ocNumberMode)
  let orderNumber: string
  if (ocNumberMode === 'manual') {
    orderNumber = String(body.manualOcNumber ?? '').trim()
    if (!orderNumber) {
      return NextResponse.json({ error: 'Enter an OC Number, or switch OC Number to Automatic.' }, { status: 400 })
    }
    if (orderNumber.length > OC_NUMBER_MAX_LENGTH) {
      return NextResponse.json({ error: `OC Number must be ${OC_NUMBER_MAX_LENGTH} characters or fewer.` }, { status: 400 })
    }
    const { clash, error: clashError } = await findOcNumberClash(service, orderNumber)
    if (clashError) return NextResponse.json({ error: clashError }, { status: 500 })
    if (clash) {
      return NextResponse.json({ error: `OC Number "${orderNumber}" already belongs to another OC. Enter a different number.` }, { status: 409 })
    }
  } else {
    const generated = await generateAutomaticOcNumber(service)
    if (!generated.number) return NextResponse.json({ error: generated.error }, { status: 500 })
    orderNumber = generated.number
  }

  // Generating from a quotation: block if that exact quotation record already produced an OC.
  const sourceQuotationId: string | null =
    body.generateFromQuotation && body.quotationId ? String(body.quotationId) : null
  if (sourceQuotationId) {
    const { data: srcQuotation, error: srcError } = await service
      .from('sales_quotations')
      .select('id, order_id')
      .eq('id', sourceQuotationId)
      .maybeSingle()
    if (srcError) return NextResponse.json({ error: srcError.message }, { status: 500 })
    if (!srcQuotation) {
      return NextResponse.json({ error: 'The source quotation could not be found.' }, { status: 400 })
    }
    if (srcQuotation.order_id) {
      return NextResponse.json({ error: 'An order has already been generated from this quotation.' }, { status: 409 })
    }
  }

  // Calculate total order value
  const lineItems: Array<{ quantity: number; rate: number; totalValue: number }> = body.lineItems ?? []

  // ── Customized product lines: validate IDs before anything is created ──
  // A new Customized Item ID must be unique; an existing configuration must be
  // selected (never re-created) when the ID is already in use.
  const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`)
  const customizedLines = (lineItems as any[])
    .map((li, index) => ({ li, index }))
    .filter(({ li }) => li?.lineType !== 'component' && li?.productKind === 'customized')
  const newCustomizedLines: Array<{ li: any; index: number }> = []
  if (customizedLines.length > 0) {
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
          .select('id, customized_item_id, source_product_code')
          .eq('id', li.customConfigId)
          .maybeSingle()
        if (existingErr) return NextResponse.json({ error: existingErr.message }, { status: 500 })
        if (!existing || String(existing.customized_item_id).toLowerCase() !== customId.toLowerCase()) {
          return NextResponse.json({ error: `Line ${lineNo}: the selected customized configuration could not be found. Please select it again.` }, { status: 400 })
        }
        if (String(existing.source_product_code ?? '').trim().toUpperCase() !== String(li.sourceProductCode).trim().toUpperCase()) {
          return NextResponse.json({ error: `Line ${lineNo}: the saved customized configuration belongs to a different standard Product.` }, { status: 400 })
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
        .select('id')
        .ilike('customized_item_id', escapeLike(customId))
        .limit(1)
      if (clashErr) return NextResponse.json({ error: clashErr.message }, { status: 500 })
      if (clash && clash.length > 0) {
        return NextResponse.json({ error: `Line ${lineNo}: Customized Item ID "${customId}" already exists. Select the existing configuration instead of creating a new one.` }, { status: 409 })
      }
      newCustomizedLines.push({ li, index })
    }
  }

  // Exact quotation-version link — only written when a quotation was selected,
  // so OCs without a quotation never touch the new columns.
  const quotationLinkFields: Record<string, unknown> = body.quotationId
    ? { quotation_id: body.quotationId, quotation_amendment: body.quotationAmendment || null }
    : {}
  const totalOrderValue = lineItems.reduce((sum: number, item) => sum + (item.totalValue ?? 0), 0)

  // ── OC discount / Tax Type / Extra Charges / Round Off ──────────────────
  // Recomputed on the server from the raw inputs so saved totals can never
  // disagree with the line items. Only runs when the form sent a Tax Type;
  // any other caller saves exactly as before.
  let savedLineItems: unknown[] = lineItems
  let ocAmountFields: Record<string, unknown> = {}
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

  // Calculate risk score
  let riskPoints = 0
  if (body.newDesign) riskPoints += 2
  if (body.importedMaterial) riskPoints += 1
  if (body.criticalDelivery) riskPoints += 2
  if (body.customerOutstanding) riskPoints += 2
  if (body.advancePending) riskPoints += 1
  if (body.deliveryPriority === 'critical') riskPoints += 2
  if (body.productCategory === 'custom') riskPoints += 1
  const riskScore = riskPoints >= 6 ? 'high' : riskPoints >= 3 ? 'medium' : 'low'

  // The order and new customized identities MUST commit in the same database
  // transaction. A failed insert cannot leave behind a reusable master record,
  // and duplicate IDs cannot turn a successful order into an orphaned configuration.
  // OC drafts and quotation preparation never call this endpoint.
  const orderPayload = {
      order_number: orderNumber,
      ...(ocNumberMode === 'manual' ? { oc_number_mode: 'manual' } : {}),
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
      advance_percentage: body.advancePercentage || 0,
      advance_amount: body.advanceAmount || 0,
      credit_days: body.creditDays === null || body.creditDays === undefined || String(body.creditDays).trim() === ''
        ? null
        : Number(body.creditDays),
      payment_terms: body.paymentTerms || null,
      milestone_based_payment: body.milestoneBasedPayment ?? false,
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
      current_stage: 'sales',
      status: 'pending',
      created_by: user.id,
  }
  const configPayload = newCustomizedLines.map(({ li, index }) => ({
    customized_item_id: String(li.productCode).trim(),
    description: String(li.productDescription ?? '').trim() || null,
    source_product_code: String(li.sourceProductCode).trim(),
    source_line_no: index + 1,
    uom: li.uom || null,
    hsn_code: li.hsnCode || null,
    created_by: user.id,
  }))
  const { data: created, error: orderError } = await service.rpc('create_order_with_customized_configs', {
    p_order: orderPayload,
    p_new_configs: configPayload,
  })
  const order = created as { id: string; [key: string]: unknown } | null


  if (orderError || !order) {
    if (orderError?.code === 'PGRST202' || orderError?.code === '42883') {
      return NextResponse.json({ error: 'Run database migration 204_oc_customized_config_atomic_finalization.sql before creating an OC.' }, { status: 503 })
    }
    if (orderError?.code === '23505' && /order_number/i.test(orderError.message)) {
      return NextResponse.json({ error: `OC Number "${orderNumber}" already belongs to another OC. Enter a different number.` }, { status: 409 })
    }
    if (/oc_number_mode/i.test(orderError?.message ?? '')) {
      return NextResponse.json({ error: 'Manual OC Numbering needs database script 146_oc_number_mode.sql to be run first.' }, { status: 400 })
    }
    return NextResponse.json({ error: orderError?.message ?? 'Order could not be created' }, { status: 400 })
  }

  // Link the source quotation record to the OC it produced (the quotation is otherwise untouched).
  if (sourceQuotationId) {
    const { error: linkError } = await service
      .from('sales_quotations')
      .update({ order_id: order.id })
      .eq('id', sourceQuotationId)
      .is('order_id', null)
    if (linkError) console.error('[v0] Failed to link quotation to order:', linkError.message)

    try {
      const { data: crmVisit } = await service
        .from('crm_visits')
        .select('sales_manager_id, region')
        .eq('quotation_id', sourceQuotationId)
        .maybeSingle()
      const { data: crmForecast } = await service
        .from('crm_forecasts')
        .select('id, sales_manager_id')
        .eq('quotation_id', sourceQuotationId)
        .eq('status', 'open')
        .maybeSingle()
      const managerId = crmVisit?.sales_manager_id ?? crmForecast?.sales_manager_id ?? null
      if (managerId) {
        await service
          .from('orders')
          .update({ crm_channel: 'direct', crm_sales_manager_id: managerId, crm_region: crmVisit?.region ?? null })
          .eq('id', order.id)
      }
      if (crmForecast) await service.from('crm_forecasts').update({ order_id: order.id }).eq('id', crmForecast.id)
    } catch (crmError) {
      console.error('[v0] CRM attribution skipped:', crmError)
    }
  }

  // New configurations were saved atomically with the OC by the SQL function.
  // Existing configurations were reused without modifying their master Description.

  // Fetch all checklist master items (department-specific templates)
  const { data: checklistItems, error: clError } = await service
    .from('checklist_items')
    .select('*')
    .order('sequence', { ascending: true })

  if (clError) {
    // Order was created — don't fail the whole request, just warn
    console.error('[v0] Could not seed checklists:', clError.message)
    return NextResponse.json({ order, checklistsSeeded: false })
  }

  // Seed order_checklists — one row per master checklist item
  if (checklistItems && checklistItems.length > 0) {
    const checklistRows = checklistItems.map((ci: {
      id: string
      department: string
      item: string
      mandatory: boolean
      sequence: number
      eta_value?: number | null
      eta_unit?: string | null
    }) => ({
      order_id: order.id,
      checklist_item_id: ci.id,
      department: ci.department,
      item: ci.item,
      mandatory: ci.mandatory,
      sequence: ci.sequence,
      completed: false,
      eta_value: ci.eta_value ?? null,
      eta_unit: ci.eta_unit ?? null,
    }))

    const { error: seedError } = await service
      .from('order_checklists')
      .insert(checklistRows)

    if (seedError) {
      console.error('[v0] Checklist seed error:', seedError.message)
    }
  }

  // BOM selection now occurs explicitly per OC Product line in BOM Explosion.
  // Creating an OC must NOT silently select a latest revision, lock a BOM,
  // seed material demand or create Assembly Orders. Existing historical order_bom
  // rows remain untouched, and migration 206 backfills unambiguous old links.

  return NextResponse.json({ order, orderNumber, checklistsSeeded: true })
}

// GET /api/orders — list all orders
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ orders: data })
}
