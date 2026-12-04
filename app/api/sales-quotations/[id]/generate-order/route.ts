import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { quotationRowsToOcLines, toDateInputValue, type QuotationRowInput } from '@/lib/oc-quotation-lines'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

function num(v: unknown): number {
  const n = Number.parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : 0
}

/** Combines a party's structured Name + Address fields into one address block. */
function addressBlock(name: string | null, address: string | null): string {
  return [name, address].filter((v) => (v ?? '').trim() !== '').join('\n')
}

interface SalesQuotationRow extends QuotationRowInput {
  description: string
  item_id: string
  hsn_code: string
  delivery_date: string
  quantity: string
  unit: string
  rate: string
  cgst_rate: string
  sgst_rate: string
}

// POST /api/sales-quotations/[id]/generate-order
// Creates a brand-new Order from a saved Sales Quotation's header and line
// items, then links the quotation to that order. Purely additive — does not
// modify how orders are normally created via the "New Order" screen.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()

  const { data: quotation, error: fetchError } = await service
    .from('sales_quotations')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (fetchError) return NextResponse.json({ error: fetchError.message }, { status: 500 })
  if (!quotation) return NextResponse.json({ error: 'Sales quotation not found' }, { status: 404 })

  if (quotation.order_id) {
    const { data: existingOrder } = await service
      .from('orders')
      .select('id, order_number')
      .eq('id', quotation.order_id)
      .maybeSingle()
    return NextResponse.json(
      {
        error: 'An order has already been generated from this sales quotation.',
        order: existingOrder ?? null,
      },
      { status: 409 },
    )
  }

  const rows: SalesQuotationRow[] = Array.isArray(quotation.rows) ? quotation.rows : []
  const lineItems = quotationRowsToOcLines(rows)

  const totalOrderValue = lineItems.reduce((s, i) => s + i.totalValue, 0)
  const earliestDeliveryDate = rows
    .map((r) => r.delivery_date)
    .filter((d): d is string => Boolean(d))
    .sort()[0] ?? quotation.delivery_date ?? null

  // Generate order number
  const year = new Date().getFullYear()
  const rand = String(Math.floor(Math.random() * 90000) + 10000)
  const orderNumber = `VT-${year}-${rand}`

  const { data: order, error: orderError } = await service
    .from('orders')
    .insert({
      order_number: orderNumber,
      customer_name: quotation.buyer_name || null,
      billing_address: addressBlock(quotation.buyer_name, quotation.buyer_address) || null,
      shipping_address: addressBlock(quotation.delivery_name, quotation.delivery_address) || null,
      customer_po_number: null,
      po_date: quotation.sq_date || null,
      po_value: totalOrderValue || num(quotation.total_amount),
      currency: 'INR',
      quotation_number: quotation.sq_number || null,
      quotation_date: toDateInputValue(quotation.sq_date) || quotation.sq_date || null,
      quotation_id: quotation.id,
      quotation_amendment: quotation.amendment ?? '0',
      line_items: lineItems,
      required_delivery_date: earliestDeliveryDate,
      payment_terms: quotation.payment_terms_footer || quotation.payment_terms || null,
      product_category: 'standard',
      risk_score: 'low',
      total_order_value: totalOrderValue,
      current_stage: 'sales',
      status: 'pending',
      created_by: user.id,
    })
    .select()
    .single()

  if (orderError) {
    return NextResponse.json({ error: orderError.message }, { status: 400 })
  }

  // Seed department checklists — same master template every order gets.
  const { data: checklistItems } = await service
    .from('checklist_items')
    .select('*')
    .order('sequence', { ascending: true })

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

    const { error: seedError } = await service.from('order_checklists').insert(checklistRows)
    if (seedError) console.error('[v0] Checklist seed error (generate-order):', seedError.message)
  }

  // Link the quotation to the order it produced.
  const { error: linkError } = await service
    .from('sales_quotations')
    .update({ order_id: order.id })
    .eq('id', id)

  if (linkError) console.error('[v0] Failed to link quotation to order:', linkError.message)

  // CRM attribution: if this quotation came from a CRM visit or forecast, credit the order to
  // that Sales Manager (direct channel). Best-effort only; it never blocks order creation.
  try {
    const { data: crmVisit } = await service
      .from('crm_visits')
      .select('sales_manager_id, region')
      .eq('quotation_id', id)
      .maybeSingle()
    const { data: crmForecast } = await service
      .from('crm_forecasts')
      .select('id, sales_manager_id')
      .eq('quotation_id', id)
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

  return NextResponse.json({ order, orderNumber })
}
