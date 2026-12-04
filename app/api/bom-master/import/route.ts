import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { normaliseBomRows } from '../route'
import { resolveLinkedProduct, validateAndResolveBomRows } from '@/lib/bom-master-server'
import { normalizeBomDate } from '@/lib/bom-date'

// POST /api/bom-master/import
//   { report_date, rev_date, doc_no?, sheets: [{ sheet_name, product_id, rows }] }
// Every sheet is fully validated first; BOMs are only inserted when all sheets are valid, and
// a failed insert removes the BOMs already inserted by this request, so an invalid import
// never leaves a partial result. Rev No is system-assigned per Product.
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const sheets: unknown[] = Array.isArray(body.sheets) ? body.sheets : []
  if (sheets.length === 0) return NextResponse.json({ error: 'The import has no sheets to save.' }, { status: 400 })

  const docNo = typeof body.doc_no === 'string' && body.doc_no.trim() !== '' ? body.doc_no.trim() : null
  const reportDateRaw = typeof body.report_date === 'string' ? body.report_date.trim() : ''
  const revDateRaw = typeof body.rev_date === 'string' ? body.rev_date.trim() : ''
  if (!reportDateRaw) return NextResponse.json({ error: 'Date is required.' }, { status: 400 })
  const reportDate = normalizeBomDate(reportDateRaw)
  if (!reportDate) return NextResponse.json({ error: 'Date must be a valid calendar date (dd/mm/yyyy).' }, { status: 400 })
  if (!revDateRaw) return NextResponse.json({ error: 'Rev Date is required.' }, { status: 400 })
  const revDate = normalizeBomDate(revDateRaw)
  if (!revDate) return NextResponse.json({ error: 'Rev Date must be a valid calendar date (dd/mm/yyyy).' }, { status: 400 })

  const prepared: {
    product: { id: string; product_code: string; product_name: string }
    rows: Record<string, string>[]
  }[] = []
  for (const raw of sheets) {
    const sheet = (raw ?? {}) as Record<string, unknown>
    const label = String(sheet.sheet_name ?? 'Sheet')
    const linked = await resolveLinkedProduct(sheet.product_id)
    if ('error' in linked) return NextResponse.json({ error: `${label}: ${linked.error}` }, { status: 400 })
    const resolved = await validateAndResolveBomRows(normaliseBomRows(sheet.rows))
    if ('error' in resolved) return NextResponse.json({ error: `${label}: ${resolved.error}` }, { status: 400 })
    prepared.push({ product: linked.product, rows: resolved.rows })
  }

  // The database function validates and inserts ALL sheets in one transaction.
  // If ANY insert fails, Postgres rolls back the entire workbook automatically.
  // Requires scripts/203_bom_phase1_integrity_atomic_import.sql in Supabase.
  const { data, error } = await supabase.rpc('bom_import_atomic', {
    p_sheets: prepared.map((p) => ({ product_id: p.product.id, rows: p.rows })),
    p_doc_no: docNo,
    p_report_date: reportDate,
    p_rev_date: revDate,
  })
  if (error) {
    const migrationMissing = error.code === 'PGRST202' || error.code === '42883'
    return NextResponse.json(
      { error: migrationMissing
        ? 'BOM Phase 1 database update is required. Run scripts/203_bom_phase1_integrity_atomic_import.sql in Supabase before importing.'
        : `Import cancelled; no BOMs were saved. ${error.message}` },
      { status: migrationMissing ? 503 : error.code === '23505' ? 409 : 400 },
    )
  }
  return NextResponse.json({ boms: data ?? [] }, { status: 201 })
}
