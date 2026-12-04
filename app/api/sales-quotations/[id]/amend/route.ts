import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { VITHRAM_BANK, VITHRAM_COMPANY } from '@/lib/constants/vithram-company'
import { sqOptionalColumns } from '@/lib/sales-quotation-extras'
import {
  SQ_HEADER_FIELDS,
  SQ_ROW_FIELDS,
  diffQuotations,
  normaliseRows,
} from '@/lib/sales-quotation-versioning'
import { isStructuredTaxType, prepareStructuredQuotation } from '@/lib/sales-quotation-calc'

// POST /api/sales-quotations/[id]/amend
// Saves a completed amendment as a NEW version row. The earlier version is
// left untouched except for its is_latest flag. Nothing is written until this
// endpoint is called, so opening the amend screen and leaving creates no
// amendment and no history entry.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: source, error: sourceError } = await supabase
    .from('sales_quotations')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (sourceError) return NextResponse.json({ error: sourceError.message }, { status: 500 })
  if (!source) return NextResponse.json({ error: 'Sales quotation not found' }, { status: 404 })
  if (source.is_latest === false) {
    return NextResponse.json(
      { error: 'Only the latest version of a quotation can be amended.', code: 'NOT_LATEST' },
      { status: 409 },
    )
  }

  const body = await request.json()
  if (!Array.isArray(body.rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  const rootId: string = source.root_id ?? source.id

  const { data: versions, error: versionsError } = await supabase
    .from('sales_quotations')
    .select('amendment')
    .or(`id.eq.${rootId},root_id.eq.${rootId}`)
  if (versionsError) return NextResponse.json({ error: versionsError.message }, { status: 500 })

  const highest = (versions ?? []).reduce((max, v) => {
    const n = Number.parseInt(String(v.amendment ?? '0'), 10)
    return Number.isNaN(n) ? max : Math.max(max, n)
  }, 0)
  const nextAmendment = String(highest + 1)

  // Quotations created with a Tax Type keep that structure when amended.
  let structuredDerived: Record<string, string> | null = null
  let structuredRows: Record<string, string>[] | null = null
  let structuredRoundOff: { mode: string; before: string; adjustment: string } | null = null
  if (isStructuredTaxType(String(body.tax_type ?? ''))) {
    const prepared = prepareStructuredQuotation(body, body.rows as unknown[], SQ_ROW_FIELDS)
    if ('error' in prepared) {
      return NextResponse.json({ error: prepared.error }, { status: 400 })
    }
    structuredRows = prepared.rows
    structuredDerived = prepared.derived
    structuredRoundOff = prepared.roundOff
  }

  const insertPayload: Record<string, unknown> = {
    rows: structuredRows ?? normaliseRows(body.rows),
    created_by: user.id,
    root_id: rootId,
    is_latest: true,
    order_id: source.order_id ?? null,
  }
  for (const f of SQ_HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  if (structuredDerived) {
    for (const [k, v] of Object.entries(structuredDerived)) {
      insertPayload[k] = v.trim() !== '' ? v : null
    }
  }
  // Transit Insurance and Attachments are stored per version, so an earlier
  // version's values are never touched by this new row.
  Object.assign(insertPayload, sqOptionalColumns(body, source))
  if (structuredDerived) Object.assign(insertPayload, VITHRAM_BANK)
  // Fixed values: the SQ Number never changes, the Amendment is system-assigned
  // and the supplier company details are always the approved ones.
  insertPayload.sq_number = source.sq_number
  // The numbering mode is locked at creation and carried into every version.
  if ('sq_number_mode' in source && source.sq_number_mode) {
    insertPayload.sq_number_mode = source.sq_number_mode
  }
  // Round-off is stored per version. Columns are only written when needed:
  // a rounded amendment, or a source that already has the columns (so an
  // amendment that removes rounding resets them).
  if (structuredRoundOff && (structuredRoundOff.mode !== 'none' || 'round_off_mode' in source)) {
    insertPayload.round_off_mode = structuredRoundOff.mode
    insertPayload.grand_total_before_round_off = structuredRoundOff.before
    insertPayload.round_off_adjustment = structuredRoundOff.adjustment
  }
  insertPayload.amendment = nextAmendment
  insertPayload.supplier_name = VITHRAM_COMPANY.name
  insertPayload.supplier_address = VITHRAM_COMPANY.address
  insertPayload.supplier_gstin = VITHRAM_COMPANY.gstin

  const { data: created, error: insertError } = await supabase
    .from('sales_quotations')
    .insert(insertPayload)
    .select()
    .single()
  if (insertError) {
    if (insertError.message.includes('round_off')) {
      return NextResponse.json(
        { error: 'Round Off needs script 147_sales_quotation_number_roundoff.sql to be run first.' },
        { status: 500 },
      )
    }
    return NextResponse.json({ error: insertError.message }, { status: 500 })
  }

  const { error: flagError } = await supabase
    .from('sales_quotations')
    .update({ is_latest: false })
    .eq('id', source.id)
  if (flagError) {
    await supabase.from('sales_quotations').delete().eq('id', created.id)
    return NextResponse.json({ error: flagError.message }, { status: 500 })
  }

  // History is best-effort: a logging failure must never fail the save.
  const { data: profile } = await supabase.from('profiles').select('name').eq('id', user.id).single()
  await supabase.from('sales_quotation_history').insert({
    root_id: rootId,
    quotation_id: created.id,
    sq_number: created.sq_number,
    amendment: nextAmendment,
    action: 'amended',
    user_id: user.id,
    user_name: profile?.name ?? user.email ?? null,
    changes: diffQuotations(source, created),
  })

  return NextResponse.json({ quotation: created }, { status: 201 })
}
