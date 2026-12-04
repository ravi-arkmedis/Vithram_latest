import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const ITEM_ROW_FIELDS = [
  'description',
  'spec',
  'required_qty',
  'stock_qty',
  'procure_qty',
  'supplier_po',
  'required_date',
  'remarks',
] as const

const OUTSOURCING_ROW_FIELDS = [
  'operation_name',
  'qty',
  'supplier_code',
  'supplier_name',
  'poll',
  'target_start',
  'target_end',
  'critical_stage',
  'abc_rep',
  'remarks',
] as const

const REWORK_ROW_FIELDS = [
  'supplier_code',
  'part_name',
  'operation_name',
  'planned_qty',
  'produced_qty',
  'accepted_qty',
  'rejected_qty',
  'rework_reason',
  'rework_detail',
  'rework_status',
  'verified_by',
  'delivery_target',
  'delivery_actual',
  'delivery_reason',
  'remarks',
] as const

function normaliseRows<T extends readonly string[]>(rows: unknown, fields: T) {
  if (!Array.isArray(rows)) return []
  return rows
    .map((row: unknown) => {
      const r = (row ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of fields) out[f] = String(r[f] ?? '')
      return out
    })
    .filter((r) => Object.values(r).some((v) => v.trim() !== ''))
}

// GET /api/planning-sheets — list all saved PLN/R/01 Planning Sheets, newest
// first. Optionally filter by ?orderId=<uuid> (linked to that order) or
// ?orderId=none (standalone, not linked to any order).
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('planning_sheets').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ sheets: data ?? [] })
}

// POST /api/planning-sheets — create a new PLN/R/01 Planning Sheet
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const {
    title,
    doc_no,
    rev_no,
    rev_date,
    sheet_no,
    customer_name,
    product_description,
    packing_description,
    po_number,
    delivery_date,
    logistics,
    planned_on,
    items,
    packing_rows,
    outsourcing_part_name,
    outsourcing_qty,
    outsourcing_drg_no,
    outsourcing_rows,
    logistics_service_provider_plan,
    logistics_service_provider_actual,
    logistics_budget_plan,
    logistics_budget_actual,
    fir_ref_no,
    dispatch_ref_no,
    invoice_no,
    packing_checklist_verified,
    prepared_by_1,
    prepared_date_1,
    reviewed_by_1,
    reviewed_date_1,
    rework_rows,
    supplier_ncr_no,
    ncr_raised_by,
    ncr_closure_status,
    lesson_positives,
    lesson_negatives,
    prepared_by_2,
    prepared_date_2,
    reviewed_by_2,
    reviewed_date_2,
  } = body

  if (!title || typeof title !== 'string' || !title.trim()) {
    return NextResponse.json({ error: 'title is required' }, { status: 400 })
  }

  const normalisedItems = normaliseRows(items, ITEM_ROW_FIELDS)
  const normalisedPackingRows = normaliseRows(packing_rows, ITEM_ROW_FIELDS)
  const normalisedOutsourcingRows = normaliseRows(outsourcing_rows, OUTSOURCING_ROW_FIELDS)
  const normalisedReworkRows = normaliseRows(rework_rows, REWORK_ROW_FIELDS)

  const { data, error } = await supabase
    .from('planning_sheets')
    .insert({
      title: title.trim(),
      doc_no: doc_no || 'PLN/R/01',
      rev_no: rev_no || '00',
      rev_date: rev_date || '01.12.2022',
      sheet_no: sheet_no || null,
      customer_name: customer_name || null,
      product_description: product_description || null,
      packing_description: packing_description || null,
      po_number: po_number || null,
      delivery_date: delivery_date || null,
      logistics: logistics || null,
      planned_on: planned_on || null,
      items: normalisedItems,
      packing_rows: normalisedPackingRows,
      outsourcing_part_name: outsourcing_part_name || null,
      outsourcing_qty: outsourcing_qty || null,
      outsourcing_drg_no: outsourcing_drg_no || null,
      outsourcing_rows: normalisedOutsourcingRows,
      logistics_service_provider_plan: logistics_service_provider_plan || null,
      logistics_service_provider_actual: logistics_service_provider_actual || null,
      logistics_budget_plan: logistics_budget_plan || null,
      logistics_budget_actual: logistics_budget_actual || null,
      fir_ref_no: fir_ref_no || null,
      dispatch_ref_no: dispatch_ref_no || null,
      invoice_no: invoice_no || null,
      packing_checklist_verified: Boolean(packing_checklist_verified),
      prepared_by_1: prepared_by_1 || null,
      prepared_date_1: prepared_date_1 || null,
      reviewed_by_1: reviewed_by_1 || null,
      reviewed_date_1: reviewed_date_1 || null,
      rework_rows: normalisedReworkRows,
      supplier_ncr_no: supplier_ncr_no || null,
      ncr_raised_by: ncr_raised_by || null,
      ncr_closure_status: ncr_closure_status || null,
      lesson_positives: lesson_positives || null,
      lesson_negatives: lesson_negatives || null,
      prepared_by_2: prepared_by_2 || null,
      prepared_date_2: prepared_date_2 || null,
      reviewed_by_2: reviewed_by_2 || null,
      reviewed_date_2: reviewed_date_2 || null,
      order_id: body.orderId && body.orderId !== 'none' ? body.orderId : null,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ sheet: data }, { status: 201 })
}
