import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// GET /api/drawing-lists — list all saved "List of Drawings" forms, newest first
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('drawing_lists')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Backward-compat: rows moved from a nested `groups: [{ rows: [...] }]`
  // shape to a flat `rows: [...]` array (see 061_drawing_lists_flat_rows.sql,
  // which also backfills this in the database). If a record still only has
  // the old `groups` column — e.g. the migration hasn't been run yet —
  // flatten it on the fly here so the screen never breaks.
  const lists = (data ?? []).map((row: Record<string, unknown>) => {
    if (Array.isArray(row.rows) && row.rows.length > 0) return row
    const groups = Array.isArray(row.groups) ? (row.groups as Array<{ rows?: unknown[] }>) : []
    const flattened = groups.flatMap((g) => (Array.isArray(g?.rows) ? g.rows : []))
    return { ...row, rows: flattened }
  })

  return NextResponse.json({ lists })
}

// POST /api/drawing-lists — create a new "List of Drawings" form
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { title, doc_no, rev_no, rev_date, rows, prepared_by, approved_by } = body

  if (!title || typeof title !== 'string' || !title.trim()) {
    return NextResponse.json({ error: 'title is required' }, { status: 400 })
  }
  if (!Array.isArray(rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  // Normalise the dynamic rows so only known fields reach the JSONB column,
  // and drop any completely blank rows the user left behind. The S.No shown
  // on the sheet is simply this array's index + 1, so it always increases as
  // rows are appended.
  const normalisedRows = (rows as unknown[])
    .map((row: unknown) => {
      const r = (row ?? {}) as Record<string, unknown>
      return {
        part_name: String(r.part_name ?? ''),
        part_number: String(r.part_number ?? ''),
        drawing_number: String(r.drawing_number ?? ''),
        rev_no: String(r.rev_no ?? ''),
        rev_date: String(r.rev_date ?? ''),
        remarks: String(r.remarks ?? ''),
      }
    })
    .filter((r) => Object.values(r).some((v) => v.trim() !== ''))

  if (normalisedRows.length === 0) {
    return NextResponse.json(
      { error: 'Add at least one drawing row before saving.' },
      { status: 400 },
    )
  }

  const { data, error } = await supabase
    .from('drawing_lists')
    .insert({
      title: title.trim(),
      doc_no: doc_no || 'DES/D/02',
      rev_no: rev_no || '00',
      rev_date: rev_date || '01.12.2022',
      rows: normalisedRows,
      prepared_by: prepared_by || null,
      approved_by: approved_by || null,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ list: data }, { status: 201 })
}
