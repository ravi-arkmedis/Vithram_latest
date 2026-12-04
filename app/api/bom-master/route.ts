import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import {
  nextRevNoForProduct,
  resolveLinkedProduct,
  validateAndResolveBomRows,
} from '@/lib/bom-master-server'
import { normalizeBomDate } from '@/lib/bom-date'

const ROW_FIELDS = [
  'pos_no',
  'item_id',
  'item_code',
  'part_name',
  'drawing_no',
  'drawing_reviewed_date',
  'dimension',
  'material',
  'qty',
  'uom',
  'remarks',
] as const

export function normaliseBomRows(rows: unknown): Record<string, string>[] {
  if (!Array.isArray(rows)) return []
  return (rows as unknown[])
    .map((row: unknown) => {
      const r = (row ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '').trim()
      return out
    })
    .filter((r) => Object.values(r).some((v) => v !== ''))
}

// GET /api/bom-master — list all saved BOM Master records, newest first
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('bom_master')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ boms: data ?? [] })
}

// POST /api/bom-master — create a new BOM Master record (also used for New Revision).
// The BOM must be linked to a Product Master record; Product Name / Code come from that
// record and Rev No is always assigned by the system (00, then next number per Product).
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))

  const linked = await resolveLinkedProduct(body.product_id)
  if ('error' in linked) return NextResponse.json({ error: linked.error }, { status: 400 })
  const { product } = linked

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

  // Rev No is unique per Product; retry once if another save took the same number meanwhile.
  for (let attempt = 0; attempt < 2; attempt++) {
    const revNo = await nextRevNoForProduct(product.id)
    const { data, error } = await supabase
      .from('bom_master')
      .insert({
        product_id: product.id,
        product_name: product.product_name,
        product_code: product.product_code,
        doc_no: docNo,
        rev_no: revNo,
        report_date: reportDate,
        rev_date: revDate,
        rows: resolved.rows,
        created_by: user.id,
      })
      .select()
      .single()
    if (!error) return NextResponse.json({ bom: data }, { status: 201 })
    if (error.code !== '23505' || attempt === 1) {
      return NextResponse.json({ error: error.message }, { status: error.code === '23505' ? 409 : 500 })
    }
  }
  return NextResponse.json({ error: 'Could not assign a Rev No. Please try again.' }, { status: 500 })
}
