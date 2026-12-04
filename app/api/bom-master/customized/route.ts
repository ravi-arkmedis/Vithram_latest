import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { normaliseBomRows } from '../route'
import { nextNumericRevNo, validateAndResolveBomRows } from '@/lib/bom-master-server'
import { normalizeBomDate } from '@/lib/bom-date'

// POST /api/bom-master/customized
//
//   { mode: 'create', source_bom_id, customized_item_id, doc_no, report_date, rev_date, rows }
//     Saves a NEW separate BOM under an OC-saved Customized Item ID at Rev No 00,
//     copied from the clicked standard BOM. The standard BOM is never modified.
//
//   { mode: 'revision', base_bom_id, doc_no, report_date, rev_date, rows }
//     Saves the next system-assigned Rev No of an existing customized BOM.
//
// Requires scripts/195_bom_master_customized_product_bom.sql.

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

function isMissingColumn(err: { code?: string; message?: string } | null | undefined) {
  if (!err) return false
  return err.code === '42703' || err.code === 'PGRST204' || /bom_kind|customized_item_id/i.test(err.message ?? '')
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const mode = body?.mode === 'revision' ? 'revision' : body?.mode === 'create' ? 'create' : null
  if (!mode) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  // Setup check: the customized columns must exist (script 195 run).
  const probe = await supabase.from('bom_master').select('bom_kind').limit(1)
  if (probe.error && isMissingColumn(probe.error)) {
    return NextResponse.json(
      { error: 'Customized Product BOM is not set up yet. Run scripts/195_bom_master_customized_product_bom.sql first.' },
      { status: 503 },
    )
  }

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  // ── Header + row validation (same rules as the existing BOM form) ──
  const reportDateRaw = typeof body.report_date === 'string' ? body.report_date.trim() : ''
  const revDateRaw = typeof body.rev_date === 'string' ? body.rev_date.trim() : ''
  const docNo = typeof body.doc_no === 'string' && body.doc_no.trim() !== '' ? body.doc_no.trim() : null
  if (!reportDateRaw) return NextResponse.json({ error: 'Date is required.' }, { status: 400 })
  const reportDate = normalizeBomDate(reportDateRaw)
  if (!reportDate) return NextResponse.json({ error: 'Date must be a valid calendar date (dd/mm/yyyy).' }, { status: 400 })
  if (!revDateRaw) return NextResponse.json({ error: 'Rev Date is required.' }, { status: 400 })
  const revDate = normalizeBomDate(revDateRaw)
  if (!revDate) return NextResponse.json({ error: 'Rev Date must be a valid calendar date (dd/mm/yyyy).' }, { status: 400 })

  const resolved = await validateAndResolveBomRows(normaliseBomRows(body.rows))
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: 400 })
  const finalRows = resolved.rows

  // ── Create: first BOM (Rev 00) under a Customized Item ID ──
  if (mode === 'create') {
    const sourceBomId = typeof body.source_bom_id === 'string' ? body.source_bom_id.trim() : ''
    const customId = typeof body.customized_item_id === 'string' ? body.customized_item_id.trim() : ''
    if (!sourceBomId) return NextResponse.json({ error: 'Source standard BOM is missing.' }, { status: 400 })
    if (!customId) return NextResponse.json({ error: 'Select a Customized Item ID.' }, { status: 400 })

    const { data: src } = await supabase.from('bom_master').select('*').eq('id', sourceBomId).maybeSingle()
    if (!src) return NextResponse.json({ error: 'The source standard BOM could not be found.' }, { status: 404 })
    if (src.bom_kind === 'customized') {
      return NextResponse.json({ error: 'A customized BOM cannot be used as the source. Start from a standard BOM.' }, { status: 400 })
    }

    const { data: cfg, error: cfgErr } = await service
      .from('customized_item_configs')
      .select('*')
      .ilike('customized_item_id', escapeLike(customId))
      .maybeSingle()
    if (cfgErr || !cfg) {
      return NextResponse.json(
        { error: `Customized Item ID "${customId}" was not found. It must first be saved from an OC Product line.` },
        { status: 404 },
      )
    }

    const idsBothPresent = Boolean(cfg.source_product_id && src.product_id)
    const sameProduct = idsBothPresent
      ? String(cfg.source_product_id) === String(src.product_id)
      : Boolean(
          cfg.source_product_code &&
            src.product_code &&
            String(cfg.source_product_code).trim().toLowerCase() === String(src.product_code).trim().toLowerCase(),
        )
    if (!sameProduct) {
      return NextResponse.json(
        {
          error: `Customized Item ID "${cfg.customized_item_id}" was created from ${cfg.source_product_name || cfg.source_product_code || 'a different Product'}, which does not match this standard BOM (${src.product_name}).`,
        },
        { status: 400 },
      )
    }

    const { data: existing } = await supabase
      .from('bom_master')
      .select('id, rev_no')
      .eq('bom_kind', 'customized')
      .ilike('customized_item_id', escapeLike(cfg.customized_item_id))
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (existing) {
      return NextResponse.json(
        {
          error: `Customized Item ID "${cfg.customized_item_id}" already has a BOM (Rev ${existing.rev_no}). Open it for reuse, Edit or New Revision.`,
          existing_bom_id: existing.id,
        },
        { status: 409 },
      )
    }

    const { data, error } = await supabase
      .from('bom_master')
      .insert({
        bom_kind: 'customized',
        product_id: null,
        product_name: String(cfg.description ?? '').trim() || cfg.customized_item_id,
        product_code: cfg.customized_item_id,
        customized_item_id: cfg.customized_item_id,
        customized_item_config_id: cfg.id,
        source_bom_id: src.id,
        source_rev_no: src.rev_no ?? null,
        source_product_id: src.product_id ?? cfg.source_product_id ?? null,
        source_product_code: src.product_code ?? cfg.source_product_code ?? null,
        source_product_name: src.product_name ?? cfg.source_product_name ?? null,
        doc_no: docNo,
        rev_no: '00',
        report_date: reportDate,
        rev_date: revDate,
        rows: finalRows,
        created_by: user.id,
      })
      .select()
      .single()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: `Customized Item ID "${cfg.customized_item_id}" already has a BOM. Open it instead of creating another.` },
          { status: 409 },
        )
      }
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ bom: data }, { status: 201 })
  }

  // ── Revision: next system-assigned Rev No of an existing customized BOM ──
  const baseId = typeof body.base_bom_id === 'string' ? body.base_bom_id.trim() : ''
  if (!baseId) return NextResponse.json({ error: 'Base customized BOM is missing.' }, { status: 400 })
  const { data: base } = await supabase.from('bom_master').select('*').eq('id', baseId).maybeSingle()
  if (!base || base.bom_kind !== 'customized' || !base.customized_item_id) {
    return NextResponse.json({ error: 'The customized BOM to revise could not be found.' }, { status: 404 })
  }

  const { data: siblings } = await supabase
    .from('bom_master')
    .select('rev_no')
    .eq('bom_kind', 'customized')
    .ilike('customized_item_id', escapeLike(base.customized_item_id))
  const revNo = nextNumericRevNo((siblings ?? []).map((s: { rev_no: string | null }) => s.rev_no ?? ''))

  const { data, error } = await supabase
    .from('bom_master')
    .insert({
      bom_kind: 'customized',
      product_id: null,
      product_name: base.product_name,
      product_code: base.product_code,
      customized_item_id: base.customized_item_id,
      customized_item_config_id: base.customized_item_config_id ?? null,
      source_bom_id: base.source_bom_id ?? null,
      source_rev_no: base.source_rev_no ?? null,
      source_product_id: base.source_product_id ?? null,
      source_product_code: base.source_product_code ?? null,
      source_product_name: base.source_product_name ?? null,
      doc_no: docNo,
      rev_no: revNo,
      report_date: reportDate,
      rev_date: revDate,
      rows: finalRows,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Another revision was just saved. Please reopen and try again.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ bom: data }, { status: 201 })
}
