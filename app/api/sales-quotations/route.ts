import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isStructuredTaxType, prepareStructuredQuotation } from '@/lib/sales-quotation-calc'
import { VITHRAM_BANK } from '@/lib/constants/vithram-company'
import { sqOptionalColumns } from '@/lib/sales-quotation-extras'
import {
  SQ_NUMBER_MAX_LENGTH,
  findSqNumberClash,
  generateAutomaticSqNumber,
  normalizeSqNumberMode,
  type SqNumberMode,
} from '@/lib/sales-quotation-number'

const HEADER_FIELDS = [
  'title',
  'sq_number',
  'sq_date',
  'enquiry_date',
  'delivery_date',
  'amendment',
  'enquiry_no',
  'no_of_items',
  'payment_terms',
  'total_amount',
  'supplier_name',
  'supplier_address',
  'supplier_contact_person',
  'supplier_contact_no',
  'supplier_email',
  'supplier_gstin',
  'buyer_name',
  'buyer_address',
  'buyer_contact_person',
  'buyer_contact_no',
  'buyer_email',
  'buyer_gstin',
  'buyer_place_of_supply',
  'buyer_kind_attention',
  'delivery_name',
  'delivery_address',
  'delivery_gstin',
  'sq_amount_words',
  'cgst_words',
  'sgst_words',
  'igst_total',
  'cess_total',
  'comments',
  'payment_terms_footer',
  'terms_and_conditions',
  'bank_name',
  'ac_name',
  'ac_number',
  'branch',
  'ifsc_code',
  'micr_code',
  'swift_code',
] as const

const ROW_FIELDS = [
  'description',
  'item_id',
  'hsn_code',
  'delivery_date',
  'quantity',
  'unit',
  'rate',
  'cgst_rate',
  'sgst_rate',
  'line_type',
  'master_id',
  'igst_rate',
  'comments',
] as const

// GET /api/sales-quotations — list all saved Sales Quotation forms,
// newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const searchParams = new URL(request.url).searchParams
  const orderId = searchParams.get('orderId')
  // Older amendment versions stay stored but are hidden unless asked for
  // (the quotation list screen passes includeVersions=1 to group them).
  const includeVersions = searchParams.get('includeVersions') === '1'

  let query = supabase.from('sales_quotations').select('*').order('created_at', { ascending: false })
  if (!includeVersions) {
    query = query.eq('is_latest', true)
  }
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ quotations: data ?? [] })
}

// POST /api/sales-quotations — create a new Sales Quotation
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { rows } = body

  if (!Array.isArray(rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  // Duplicate Quotation: saved as a brand-new quotation (Amendment 0, its own
  // version group). The source is only read, never modified; its id is kept
  // purely for traceability. Skipped entirely for every normal save.
  const duplicatedFromId = typeof body.duplicatedFromId === 'string' ? body.duplicatedFromId.trim() : ''
  const enteredSqNumber = String(body.sq_number ?? '').trim()
  // Older clients send no mode: a typed number keeps meaning "manual".
  const sqNumberMode: SqNumberMode =
    body.sq_number_mode === undefined
      ? enteredSqNumber
        ? 'manual'
        : 'automatic'
      : normalizeSqNumberMode(body.sq_number_mode)
  if (duplicatedFromId) {
    const { data: duplicateSource, error: duplicateSourceError } = await supabase
      .from('sales_quotations')
      .select('id, sq_number')
      .eq('id', duplicatedFromId)
      .maybeSingle()
    if (duplicateSourceError) return NextResponse.json({ error: duplicateSourceError.message }, { status: 500 })
    if (!duplicateSource) {
      return NextResponse.json({ error: 'The quotation being duplicated was not found.' }, { status: 404 })
    }
    if (
      sqNumberMode === 'manual' &&
      String(duplicateSource.sq_number ?? '').trim().toLowerCase() === enteredSqNumber.toLowerCase()
    ) {
      return NextResponse.json(
        { error: 'A duplicate must have a different SQ Number from the source quotation.' },
        { status: 400 },
      )
    }
  }
  if (sqNumberMode === 'manual') {
    if (!enteredSqNumber) {
      return NextResponse.json({ error: 'Enter an SQ Number.' }, { status: 400 })
    }
    if (enteredSqNumber.length > SQ_NUMBER_MAX_LENGTH) {
      return NextResponse.json(
        { error: `SQ Number must be ${SQ_NUMBER_MAX_LENGTH} characters or fewer.` },
        { status: 400 },
      )
    }
    const { clash, error: clashError } = await findSqNumberClash(supabase, enteredSqNumber)
    if (clashError) return NextResponse.json({ error: clashError }, { status: 500 })
    if (clash) {
      return NextResponse.json(
        { error: `SQ Number ${enteredSqNumber} is already used by another quotation.` },
        { status: 409 },
      )
    }
  }

  // New-style quotations (with a Tax Type) are validated and have their
  // derived figures recomputed server-side; older clients keep the old path.
  const structured = isStructuredTaxType(String(body.tax_type ?? ''))
  let structuredDerived: Record<string, string> | null = null
  let structuredRows: Record<string, string>[] | null = null
  let structuredRoundOff: { mode: string; before: string; adjustment: string } | null = null
  if (structured) {
    const prepared = prepareStructuredQuotation(body, rows as unknown[], ROW_FIELDS)
    if ('error' in prepared) {
      return NextResponse.json({ error: prepared.error }, { status: 400 })
    }
    structuredRows = prepared.rows
    structuredDerived = prepared.derived
    structuredRoundOff = prepared.roundOff
  }

  // Normalise the dynamic line-item rows so only known fields reach the
  // JSONB column, and drop any completely blank rows the user left behind.
  const normalisedRows =
    structuredRows ??
    (rows as unknown[])
      .map((row: unknown) => {
        const r = (row ?? {}) as Record<string, unknown>
        const out: Record<string, string> = {}
        for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '')
        return out
      })
      .filter((r) => Object.values(r).some((v) => v.trim() !== ''))

  const hasHeaderContent = HEADER_FIELDS.some((f) => {
    const v = body[f]
    return typeof v === 'string' && v.trim() !== ''
  })

  if (normalisedRows.length === 0 && !hasHeaderContent) {
    return NextResponse.json(
      { error: 'Fill in at least one field or line item before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { rows: normalisedRows, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  // The new columns are only written for new-style quotations so saving
  // an older-style quotation never depends on them existing.
  if (structuredDerived) {
    for (const [k, v] of Object.entries(structuredDerived)) {
      insertPayload[k] = v.trim() !== '' ? v : null
    }
  }
  // Bank details are always Vithram's approved account, never user-entered.
  if (structured) Object.assign(insertPayload, VITHRAM_BANK)
  Object.assign(insertPayload, sqOptionalColumns(body))
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null
  // A brand-new quotation is always Amendment 0; later amendments are assigned by the amend endpoint.
  insertPayload.amendment = '0'
  // The source link is written only for duplicates, so normal saves never depend on the column.
  if (duplicatedFromId) {
    insertPayload.duplicated_from_id = duplicatedFromId
  }
  // New columns (script 147) are only written when the user actually chose
  // something other than the defaults, so normal saves never depend on them.
  if (sqNumberMode === 'manual') {
    insertPayload.sq_number = enteredSqNumber
    insertPayload.sq_number_mode = 'manual'
  }
  if (structuredRoundOff && structuredRoundOff.mode !== 'none') {
    insertPayload.round_off_mode = structuredRoundOff.mode
    insertPayload.grand_total_before_round_off = structuredRoundOff.before
    insertPayload.round_off_adjustment = structuredRoundOff.adjustment
  }

  // Automatic numbers are generated here, and regenerated if a concurrent
  // save grabs the same number first.
  let data: Record<string, any> | null = null
  let error: { message: string; code?: string } | null = null
  for (let attempt = 0; attempt < 5; attempt++) {
    if (sqNumberMode === 'automatic') {
      const generated = await generateAutomaticSqNumber(supabase)
      if (!generated.number) {
        return NextResponse.json({ error: generated.error ?? 'Could not generate an SQ Number.' }, { status: 500 })
      }
      insertPayload.sq_number = generated.number
    }
    const result = await supabase.from('sales_quotations').insert(insertPayload).select().single()
    data = result.data
    error = result.error
    if (!error) break
    const isNumberRace = error.code === '23505' && String(error.message).includes('sq_number')
    if (!(isNumberRace && sqNumberMode === 'automatic')) break
  }

  if (error || !data) {
    const message = error?.message ?? 'Failed to save quotation'
    if (duplicatedFromId && message.includes('duplicated_from_id')) {
      return NextResponse.json(
        { error: 'Duplicate Quotation needs script 142_sales_quotation_duplicate_source.sql to be run first.' },
        { status: 500 },
      )
    }
    if (message.includes('sq_number_mode') || message.includes('round_off')) {
      return NextResponse.json(
        { error: 'Manual SQ Number and Round Off need script 147_sales_quotation_number_roundoff.sql to be run first.' },
        { status: 500 },
      )
    }
    if (error?.code === '23505') {
      return NextResponse.json(
        { error: 'This SQ Number is already used by another quotation.' },
        { status: 409 },
      )
    }
    return NextResponse.json({ error: message }, { status: 500 })
  }

  // History is best-effort: a logging failure must never fail the save.
  const { data: profile } = await supabase.from('profiles').select('name').eq('id', user.id).single()
  await supabase.from('sales_quotation_history').insert({
    root_id: data.id,
    quotation_id: data.id,
    sq_number: data.sq_number,
    amendment: '0',
    action: 'created',
    user_id: user.id,
    user_name: profile?.name ?? user.email ?? null,
    changes: [],
  })

  return NextResponse.json({ quotation: data }, { status: 201 })
}
