import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { applyGrnAcceptanceToInventory } from '@/lib/qc/apply-grn-acceptance'
import { saveGrnReceipt } from '@/lib/grn-receipts'
import { getPoReview, syncGrnWithPo } from '@/lib/grn-po-sync'
import { saveGrnJoReceipt } from '@/lib/grn-jo-receipts'
import { syncJoCompletionHistory } from '@/lib/job-order-completion-history'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const REQUIRED_DELIVERY_FIELDS: { key: string; label: string }[] = [
  { key: 'invoice_number', label: 'Invoice Number' },
  { key: 'invoice_date',   label: 'Invoice Date' },
  { key: 'vehicle_no',     label: 'Vehicle No.' },
]

// Invoice Number, Invoice Date and Vehicle No. must be present before a GRN is "Created".
// Returns an error response naming the missing fields, or null when everything is present.
function validateCreatedGrn(values: Record<string, unknown>) {
  const gaps = REQUIRED_DELIVERY_FIELDS.filter(f => !String(values[f.key] ?? '').trim())
  if (gaps.length === 0) return null
  return NextResponse.json(
    {
      error: `Required before creating the GRN: ${gaps.map(g => g.label).join(', ')}.`,
      missing: gaps.map(g => g.key),
    },
    { status: 400 },
  )
}

// Display name of the logged-in user, recorded as "Received By" when a GRN is created.
async function getReceiverName(
  service: ReturnType<typeof getServiceClient>,
  user: { id: string; email?: string | null },
) {
  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  return profile?.name || user.email || null
}

// GET /api/grn — list GRNs with optional filters
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const status      = searchParams.get('status')
  const source_type = searchParams.get('source_type')
  const search      = searchParams.get('search')
  const page        = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
  const pageSize    = Math.min(100, parseInt(searchParams.get('page_size') ?? '20'))

  const service = getServiceClient()
  const poIdFilter = searchParams.get('po_id')
  const ready = searchParams.get('ready')

  // Search also matches the Job Order number (original and rework returns) and the incoming Rework Reference
  // saved on the receipt itself. Later outgoing rework sendings are never matched.
  const term = (search ?? '').trim().replace(/[,()]/g, ' ')
  let searchFilter: string | null = null
  if (term) {
    const parts = [
      `grn_number.ilike.%${term}%`,
      `source_reference_no.ilike.%${term}%`,
      `component_name.ilike.%${term}%`,
      `supplier_name.ilike.%${term}%`,
      `rework_reference.ilike.%${term}%`,
    ]
    const { data: matchedJos } = await service
      .from('job_orders').select('id').ilike('jo_number', `%${term}%`).limit(500)
    const joIds = (matchedJos ?? []).map((j: { id: string }) => j.id)
    if (joIds.length > 0) parts.push(`and(source_type.eq.JO,source_id.in.(${joIds.join(',')}))`)
    searchFilter = parts.join(',')
  }

  // Same list scope for the rows and the Draft / Created counts; only the status filter differs.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const applyScope = (q: any) => {
    if (source_type && source_type !== 'All') q = q.eq('source_type', source_type)
    if (poIdFilter) q = q.eq('source_type', 'PO').eq('source_id', poIdFilter)
    if (ready === 'Yes') q = q.eq('ready_for_stores', true)
    if (ready === 'No')  q = q.eq('ready_for_stores', false)
    if (searchFilter)    q = q.or(searchFilter)
    return q
  }

  // Receipt status is Draft or Created only; QC outcomes stored on the receipt never change it.
  let query = applyScope(service.from('grn').select('*', { count: 'exact' }))
    .order('grn_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)
  if (status === 'Draft')        query = query.eq('status', 'Draft')
  else if (status === 'Created') query = query.neq('status', 'Draft')
  else if (status && status !== 'All') query = query.eq('status', status)

  const draftCountQuery   = applyScope(service.from('grn').select('id', { count: 'exact', head: true })).eq('status', 'Draft')
  const createdCountQuery = applyScope(service.from('grn').select('id', { count: 'exact', head: true })).neq('status', 'Draft')

  const [{ data, error, count }, draftRes, createdRes] = await Promise.all([query, draftCountQuery, createdCountQuery])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const draftCount   = draftRes.count ?? 0
  const createdCount = createdRes.count ?? 0
  // A submitted PO receipt whose every Item line follows Raw Material Testing carries no ordinary QC totals and
  // is never ready for the ordinary Stores action (display only; nothing is written).
  const rawMaterialOnly = new Set<string>()
  try {
    const poRows = ((data ?? []) as { id: string; status: string; source_type: string }[])
      .filter(g => g.source_type === 'PO' && g.status !== 'Draft' && g.status !== 'Cancelled')
    if (poRows.length > 0) {
      const { data: lineRows } = await service
        .from('grn_line_items')
        .select('grn_id, item_code, qc_required')
        .in('grn_id', poRows.map(g => g.id))
      const codes = [...new Set((lineRows ?? []).map(l => String(l.item_code ?? '').trim()).filter(Boolean))]
      const rmCodes = new Set<string>()
      if (codes.length > 0) {
        const { data: typeRows } = await service
          .from('inventory_items')
          .select('item_code, inventory_item_types ( name )')
          .in('item_code', codes)
        for (const r of (typeRows ?? []) as Record<string, any>[]) {
          const t = Array.isArray(r.inventory_item_types) ? r.inventory_item_types[0] : r.inventory_item_types
          if (String(t?.name ?? '').trim().toLowerCase() === 'raw material') rmCodes.add(String(r.item_code ?? '').trim().toLowerCase())
        }
      }
      const byGrn = new Map<string, { all: boolean; any: boolean }>()
      for (const l of lineRows ?? []) {
        const isRm = l.qc_required === true && rmCodes.has(String(l.item_code ?? '').trim().toLowerCase())
        const cur = byGrn.get(l.grn_id) ?? { all: true, any: false }
        cur.any = true
        if (!isRm) cur.all = false
        byGrn.set(l.grn_id, cur)
      }
      for (const [id, v] of byGrn) if (v.any && v.all) rawMaterialOnly.add(id)
    }
  } catch {
    rawMaterialOnly.clear()
  }

  const grns = (data ?? []).map((g: { id: string; status: string; ready_for_stores?: boolean }) => ({
    ...g,
    receipt_status: g.status === 'Draft' ? 'Draft' : 'Created',
    ...(rawMaterialOnly.has(g.id) ? { raw_material_only: true, ready_for_stores: false } : {}),
  }))

  return NextResponse.json({
    grns,
    total: count ?? 0,
    page,
    pageSize,
    counts: { All: draftCount + createdCount, Draft: draftCount, Created: createdCount },
  })
}

// POST /api/grn — create a new GRN
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  // PO receipts are saved item-by-item through one atomic function (see lib/grn-receipts.ts).
  if ((body.source_type ?? 'PO') === 'PO') {
    const result = await saveGrnReceipt(service, user, {
      action: body.action === 'create' ? 'create' : 'draft',
      poId: body.source_id,
      header: body,
      lines: Array.isArray(body.lines) ? body.lines : [],
      requestKey: body.request_key ?? null,
    })
    if (!result.ok) return NextResponse.json({ error: result.error, missing: result.missing }, { status: result.status })
    const { data: sourcePo } = await service.from('purchase_orders').select('*').eq('id', body.source_id).maybeSingle()
    if (sourcePo) await syncGrnWithPo(service, result.id, sourcePo, true)
    const { data: saved } = await service.from('grn').select('*').eq('id', result.id).single()
    return NextResponse.json({ grn: saved, grn_number: saved?.grn_number }, { status: 201 })
  }

  // Job Order receipts of the shared GRN form are saved against one exact sending (see lib/grn-jo-receipts.ts).
  if (body.source_type === 'JO' && ['draft', 'create'].includes(body.action)) {
    const result = await saveGrnJoReceipt(service, user, {
      action: body.action,
      sendingId: body.sending_id,
      header: body,
      lines: Array.isArray(body.lines) ? body.lines : [],
      requestKey: body.request_key ?? null,
    })
    if (!result.ok) return NextResponse.json({ error: result.error, missing: result.missing }, { status: result.status })
    const { data: saved } = await service.from('grn').select('*').eq('id', result.id).single()
    if (body.action === 'create') {
      await syncJoCompletionHistory(service, saved?.source_id, { source: `GRN ${saved?.grn_number ?? ''} created`.trim() })
    }
    return NextResponse.json({ grn: saved, grn_number: saved?.grn_number }, { status: 201 })
  }

  const {
    grn_date, status, source_type, source_id, source_reference_no,
    work_order_id, wo_number,
    component_code, component_name, uom,
    po_jo_qty, received_qty, accepted_qty, rejected_qty,
    supplier_code, supplier_name,
    vehicle_no, dc_number, invoice_number, invoice_date, invoice_amount,
    inspector_name, inspection_date, qc_remarks, rejection_reason,
    destination, remarks,
    line_items,
  } = body

  const isCreated = status === 'Created'
  if (isCreated) {
    const invalid = validateCreatedGrn({ invoice_number, invoice_date, vehicle_no })
    if (invalid) return invalid
  }
  const receivedBy = isCreated
    ? { received_by: user.id, received_by_name: await getReceiverName(service, user) }
    : {}

  // Insert GRN header
  const { data: grn, error: grnErr } = await service
    .from('grn')
    .insert({
      grn_number:          '',
      grn_date:            grn_date || new Date().toISOString().split('T')[0],
      status:              status   || 'Draft',
      source_type:         source_type || 'PO',
      source_id:           source_id   || null,
      source_reference_no: source_reference_no || null,
      work_order_id:       work_order_id || null,
      wo_number:           wo_number    || null,
      component_code, component_name, uom,
      po_jo_qty:           Number(po_jo_qty)     || 0,
      received_qty:        Number(received_qty)  || 0,
      accepted_qty:        Number(accepted_qty)  || 0,
      rejected_qty:        Number(rejected_qty)  || 0,
      supplier_code, supplier_name,
      vehicle_no, dc_number, invoice_number,
      invoice_date:   invoice_date   || null,
      invoice_amount: invoice_amount ? Number(invoice_amount) : null,
      inspector_name, inspection_date: inspection_date || null,
      qc_remarks, rejection_reason,
      destination: destination || 'Stores',
      remarks,
      ...receivedBy,
      created_by: user.id,
      updated_by: user.id,
    })
    .select()
    .single()

  if (grnErr) return NextResponse.json({ error: grnErr.message }, { status: 500 })

  // Insert line items if provided
  if (Array.isArray(line_items) && line_items.length > 0) {
    const rows = line_items.map((li: Record<string, unknown>) => ({
      po_source_claim_id: li.po_source_claim_id || null,
      grn_id:            grn.id,
      item_code:         li.item_code,
      item_name:         li.item_name,
      uom:               li.uom,
      batch_no:          li.batch_no,
      heat_no:           li.heat_no,
      ordered_qty:       Number(li.ordered_qty)  || 0,
      received_qty:      Number(li.received_qty) || 0,
      accepted_qty:      Number(li.accepted_qty) || 0,
      rejected_qty:      Number(li.rejected_qty) || 0,
      inspection_status: li.inspection_status || 'Pending',
      rejection_reason:  li.rejection_reason,
      remarks:           li.remarks,
    }))
    await service.from('grn_line_items').insert(rows)
  }

  // If GRN is Accepted/Partially Accepted → update source PO / JO received_qty
  // and reflect the accepted quantity in Inventory Levels.
  if (status === 'Accepted' || status === 'Partially Accepted') {
    if (source_id) {
      const table = source_type === 'JO' ? 'job_orders' : 'purchase_orders'
      const qtyField = source_type === 'JO' ? 'completed_qty' : 'received_qty'
      await service
        .from(table)
        .update({ [qtyField]: Number(accepted_qty) || 0, updated_by: user.id })
        .eq('id', source_id)
    }
    await applyGrnAcceptanceToInventory(service, grn, user.id)
  }

  return NextResponse.json({ grn, grn_number: grn.grn_number }, { status: 201 })
}

// PATCH /api/grn — update GRN header (status, quantities, inspection result)
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  // Purchase Order receipts are only changed through Save Draft, Create GRN or Amend GRN.
  const { data: current } = await service.from('grn').select('source_type, source_id, status').eq('id', id).maybeSingle()
  if (current?.source_type === 'PO') {
    if (!['draft', 'create', 'amend'].includes(body.action)) {
      return NextResponse.json(
        { error: 'A GRN can only be changed with Save Draft, Create GRN or Amend GRN.' },
        { status: 400 },
      )
    }
    // A saved draft whose PO changed since it was saved must be reviewed before the GRN is created.
    const savesReceipt = body.action === 'draft' || body.action === 'create'
    const review = current.status === 'Draft' && savesReceipt ? await getPoReview(service, id) : null
    if (body.action === 'create' && review?.required && body.po_review_ack !== true) {
      return NextResponse.json(
        {
          error: 'The Purchase Order changed after this draft was saved. Review the changed details and confirm before creating the GRN.',
          po_review_required: true,
          changes: review.changes,
        },
        { status: 409 },
      )
    }
    const result = await saveGrnReceipt(service, user, {
      action: body.action,
      grnId: id,
      poId: current.source_id,
      header: body,
      lines: Array.isArray(body.lines) ? body.lines : [],
      reason: body.reason,
      requestKey: body.request_key ?? null,
      expectedVersion: body.expected_version ?? null,
    })
    if (!result.ok) return NextResponse.json({ error: result.error, missing: result.missing }, { status: result.status })
    if (review?.po) {
      // The saved baseline only moves forward once Stores has confirmed the changed details.
      await syncGrnWithPo(service, result.id, review.po, !review.required || body.po_review_ack === true)
    }
    const { data: saved } = await service.from('grn').select('*').eq('id', result.id).single()
    return NextResponse.json({ grn: saved })
  }

  // Job Order receipts of the shared GRN form: the sending is always the one saved on the GRN, never the request.
  if (current?.source_type === 'JO' && ['draft', 'create', 'amend'].includes(body.action)) {
    const { data: joGrn } = await service.from('grn').select('source_sending_id').eq('id', id).maybeSingle()
    if (!joGrn?.source_sending_id) {
      return NextResponse.json(
        { error: 'This Job Order GRN has no saved sending link, so it cannot be changed here.' },
        { status: 409 },
      )
    }
    const result = await saveGrnJoReceipt(service, user, {
      action: body.action,
      grnId: id,
      sendingId: joGrn.source_sending_id,
      header: body,
      lines: Array.isArray(body.lines) ? body.lines : [],
      reason: body.reason,
      requestKey: body.request_key ?? null,
      expectedVersion: body.expected_version ?? null,
    })
    if (!result.ok) return NextResponse.json({ error: result.error, missing: result.missing }, { status: result.status })
    const { data: saved } = await service.from('grn').select('*').eq('id', result.id).single()
    if (body.action === 'create' || body.action === 'amend') {
      await syncJoCompletionHistory(service, saved?.source_id, {
        source: `GRN ${saved?.grn_number ?? ''} ${body.action === 'amend' ? 'amended' : 'created'}`.trim(),
        reason: body.action === 'amend' ? body.reason : null,
      })
    }
    return NextResponse.json({ grn: saved })
  }

  // A Job Order receipt linked to its sending is only changed through Save Draft, Create GRN or Amend GRN,
  // so a saved or created receipt cannot be overwritten or re-created by a plain field update.
  if (current?.source_type === 'JO') {
    const { data: linked } = await service.from('grn').select('source_sending_id').eq('id', id).maybeSingle()
    if (linked?.source_sending_id) {
      return NextResponse.json(
        { error: 'A GRN can only be changed with Save Draft, Create GRN or Amend GRN.' },
        { status: 400 },
      )
    }
  }

  // GRN number and receiver are system-managed and can never be set from the client.
  delete fields.grn_number
  delete fields.received_by
  delete fields.received_by_name

  const { data: existing } = await service
    .from('grn')
    .select('status, invoice_number, invoice_date, vehicle_no')
    .eq('id', id)
    .single()

  if (existing) {
    const nextStatus = fields.status ?? existing.status
    if (nextStatus === 'Created') {
      const invalid = validateCreatedGrn({
        invoice_number: 'invoice_number' in fields ? fields.invoice_number : existing.invoice_number,
        invoice_date:   'invoice_date'   in fields ? fields.invoice_date   : existing.invoice_date,
        vehicle_no:     'vehicle_no'     in fields ? fields.vehicle_no     : existing.vehicle_no,
      })
      if (invalid) return invalid
    }
    if (fields.status === 'Created' && existing.status !== 'Created') {
      fields.received_by = user.id
      fields.received_by_name = await getReceiverName(service, user)
    }
  }

  const { data, error } = await service
    .from('grn')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // If accepting → update source PO / JO received qty and reflect the
  // accepted quantity in Inventory Levels.
  const accepting = fields.status === 'Accepted' || fields.status === 'Partially Accepted'
  if (accepting) {
    if (data.source_id) {
      const table    = data.source_type === 'JO' ? 'job_orders' : 'purchase_orders'
      const qtyField = data.source_type === 'JO' ? 'completed_qty' : 'received_qty'
      await service
        .from(table)
        .update({ [qtyField]: Number(data.accepted_qty) || 0, updated_by: user.id })
        .eq('id', data.source_id)
    }
    await applyGrnAcceptanceToInventory(service, data, user.id)
  }

  return NextResponse.json({ grn: data })
}
