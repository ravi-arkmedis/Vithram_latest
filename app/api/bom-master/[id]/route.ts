import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { normaliseBomRows } from '../route'
import { resolveLinkedProduct, validateAndResolveBomRows } from '@/lib/bom-master-server'
import { normalizeBomDate } from '@/lib/bom-date'

// PUT /api/bom-master/[id] — update an existing BOM Master record
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // OC-lock: once an Order Confirmation has used this Rev No, it becomes
  // read-only. Further changes must go through "Create New Revision"
  // (a new bom_master row), not an edit of the locked one.
  const { data: existingBom } = await supabase.from('bom_master').select('*').eq('id', id).maybeSingle()
  if (existingBom?.locked_by_oc) {
    return NextResponse.json(
      { error: 'This Rev No has been used by an Order Confirmation and is now read-only. Use "Create New Revision" instead.' },
      { status: 409 },
    )
  }
  if (!existingBom) {
    return NextResponse.json({ error: 'The BOM could not be found.' }, { status: 404 })
  }
  const isCustomizedBom = existingBom.bom_kind === 'customized'

  const body = await request.json().catch(() => ({}))

  const resolved = await validateAndResolveBomRows(normaliseBomRows(body.rows))
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: 400 })

  const docNo = typeof body.doc_no === 'string' && body.doc_no.trim() !== '' ? body.doc_no.trim() : null
  const reportDateRaw = typeof body.report_date === 'string' ? body.report_date.trim() : ''
  const revDateRaw = typeof body.rev_date === 'string' ? body.rev_date.trim() : ''
  if (!reportDateRaw) return NextResponse.json({ error: 'Date is required.' }, { status: 400 })
  const reportDate = normalizeBomDate(reportDateRaw)
  if (!reportDate) return NextResponse.json({ error: 'Date must be a valid calendar date (dd/mm/yyyy).' }, { status: 400 })
  if (!revDateRaw) return NextResponse.json({ error: 'Rev Date is required.' }, { status: 400 })
  const revDate = normalizeBomDate(revDateRaw)
  if (!revDate) return NextResponse.json({ error: 'Rev Date must be a valid calendar date (dd/mm/yyyy).' }, { status: 400 })

  if (isCustomizedBom) {
    // A customized BOM keeps its identity: Customized Item ID, name, source and
    // Rev No are system-owned. Only Doc No, dates and the component lines change.
    const { data, error } = await supabase
      .from('bom_master')
      .update({
        product_id: null,
        product_name: existingBom.product_name,
        product_code: existingBom.product_code,
        rev_no: existingBom.rev_no,
        doc_no: docNo,
        report_date: reportDate,
        rev_date: revDate,
        rows: resolved.rows,
      })
      .eq('id', id)
      .eq('locked_by_oc', false)
      .select()
      .single()
    if (error) return NextResponse.json({ error: error.code === 'PGRST116' ? 'BOM was locked by a Customer Order during editing. Refresh and create a new revision.' : error.message }, { status: error.code === 'PGRST116' ? 409 : 500 })
    return NextResponse.json({ bom: data })
  }

  // Standard BOM: it stays linked to its Product Master record; Product Name / Code
  // come from that record. Rev No is never taken from the request — the existing
  // Rev No is kept (a missing legacy one gets the next system-assigned number).
  const linked = await resolveLinkedProduct(existingBom.product_id)
  if ('error' in linked) return NextResponse.json({ error: linked.error }, { status: 400 })
  const { product } = linked

  const existingRev = String(existingBom.rev_no ?? '').trim()
  if (!existingRev) return NextResponse.json({ error: 'This legacy BOM is missing a Rev No. Create a new controlled revision instead of silently changing its identity.' }, { status: 409 })
  const revNo = existingRev

  const { data, error } = await supabase
    .from('bom_master')
    .update({
      product_id: product.id,
      product_name: product.product_name,
      product_code: product.product_code,
      doc_no: docNo,
      rev_no: revNo,
      report_date: reportDate,
      rev_date: revDate,
      rows: resolved.rows,
    })
    .eq('id', id)
    .eq('locked_by_oc', false)
    .select()
    .single()

  if (error) {
    return NextResponse.json(
      { error: error.code === 'PGRST116' ? 'BOM was locked by a Customer Order during editing. Refresh and create a new revision.' : error.code === '23505' ? 'Another BOM already uses this Rev No for the Product.' : error.message },
      { status: error.code === '23505' || error.code === 'PGRST116' ? 409 : 500 },
    )
  }
  return NextResponse.json({ bom: data })
}

// DELETE /api/bom-master/[id] — delete a BOM Master record
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // OC-lock: once an Order Confirmation has used this Rev No, it becomes
  // read-only and cannot be deleted either.
  const { data: existingBom } = await supabase.from('bom_master').select('locked_by_oc').eq('id', id).maybeSingle()
  if (existingBom?.locked_by_oc) {
    return NextResponse.json(
      { error: 'This Rev No has been used by an Order Confirmation and is now read-only. It cannot be deleted.' },
      { status: 409 },
    )
  }

  const { error } = await supabase.from('bom_master').delete().eq('id', id).eq('locked_by_oc', false)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
