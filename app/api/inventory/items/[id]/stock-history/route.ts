import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { computeStockDisplay } from '@/lib/inventory/stock-display'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/inventory/items/[id]/stock-history
// Returns every opening-stock entry and stock correction recorded for the
// item, in date order, including the quantity change and resulting balance.
// [id] can be either the item's real UUID, or the item_code-derived slug.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id: slug } = await params
  const service = getServiceClient()

  const { data: itemRows, error: lookupError } = await service
    .from('inventory_items')
    .select('id, item_code, item_name, current_stock, reserved_stock, inventory_uoms ( abbreviation, name )')

  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 })

  const item = (itemRows ?? []).find((r: any) => r.id === slug)
    ?? (itemRows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)

  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  const { data: transactions, error } = await service
    .from('inventory_stock_transactions')
    .select(`
      id,
      transaction_type,
      transaction_date,
      quantity_change,
      previous_stock,
      resulting_stock,
      comment,
      reason,
      import_reference,
      created_by,
      created_at,
      inventory_store_locations ( name )
    `)
    .eq('item_id', (item as any).id)
    .order('transaction_date', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Receive into Stock writes its movement to stores_transactions (type GRN_RECEIPT), not to
  // inventory_stock_transactions. Read it here, unchanged, so it appears in this same history.
  const { data: grnReceipts, error: grnError } = await service
    .from('stores_transactions')
    .select('id, transaction_date, qty_change, stock_before, stock_after, store_location, remarks, source_id, source_reference_no, created_by, created_at')
    .eq('inventory_item_id', (item as any).id)
    .eq('source_type', 'GRN')
    .eq('transaction_type', 'GRN_RECEIPT')

  if (grnError) return NextResponse.json({ error: grnError.message }, { status: 500 })

  const grnIds = Array.from(new Set((grnReceipts ?? []).map((r: any) => r.source_id).filter(Boolean))) as string[]
  const grnNumbers = new Map<string, string>()
  if (grnIds.length > 0) {
    const { data: grnRows } = await service.from('grn').select('id, grn_number').in('id', grnIds)
    for (const g of grnRows ?? []) {
      if ((g as any).grn_number) grnNumbers.set((g as any).id, (g as any).grn_number)
    }
  }

  const grnTransactions = (grnReceipts ?? []).map((r: any) => ({
    id: r.id,
    transaction_type: 'grn_receipt',
    transaction_date: r.transaction_date,
    quantity_change: Number(r.qty_change) || 0,
    previous_stock: Number(r.stock_before) || 0,
    resulting_stock: Number(r.stock_after) || 0,
    comment: r.remarks ?? null,
    reason: null,
    import_reference: null,
    created_by: r.created_by ?? null,
    created_at: r.created_at,
    inventory_store_locations: { name: r.store_location ?? null },
    grn_id: r.source_id ?? null,
    grn_number: (r.source_id && grnNumbers.get(r.source_id)) || r.source_reference_no || null,
  }))

  // Work Order handovers and accepted unused returns (script 158). These never change Current Stock.
  // If the new tables cannot be read, the existing history above is still returned, but it is
  // flagged as incomplete so the screen never presents it as the full history.
  let incompleteMessage: string | null = null
  const sourceByTxn = new Map<string, any>()
  const sourceById = new Map<string, any>()
  let issues: any[] = []
  let acceptedReturns: any[] = []

  const [srcRes, issRes, retRes] = await Promise.all([
    service
      .from('inventory_stock_sources')
      .select('id, stores_transaction_id, grn_id, grn_number, grn_line_item_id, heat_no, testing_entry_id, store_location')
      .eq('inventory_item_id', (item as any).id),
    service.from('inventory_material_issues').select('*').eq('inventory_item_id', (item as any).id),
    service
      .from('inventory_material_returns')
      .select('*')
      .eq('inventory_item_id', (item as any).id)
      .eq('status', 'Accepted'),
  ])
  if (srcRes.error || issRes.error || retRes.error) {
    incompleteMessage =
      'Work Order handovers and returns could not be loaded, so this history may be incomplete. ' +
      'If scripts/158_inventory_stock_sources_and_wo_handover.sql has not been run yet, run it in Supabase.'
  } else {
    for (const s of srcRes.data ?? []) {
      sourceByTxn.set((s as any).stores_transaction_id, s)
      sourceById.set((s as any).id, s)
    }
    issues = issRes.data ?? []
    acceptedReturns = retRes.data ?? []
  }

  const istDate = (iso: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
  const issueById = new Map<string, any>(issues.map((i: any) => [i.id, i]))

  // Movement columns are explicit for every event type. A value an event does not change is a real 0.
  const opening = (transactions ?? []).map((t: any) => ({
    ...t,
    change_current: Number(t.quantity_change) || 0,
    change_reserved: 0,
    change_available: Number(t.quantity_change) || 0,
  }))

  const receipts = grnTransactions.map((t: any) => {
    const src = sourceByTxn.get(t.id)
    return {
      ...t,
      change_current: t.quantity_change,
      change_reserved: 0,
      change_available: t.quantity_change,
      grn_line_item_id: src?.grn_line_item_id ?? null,
      heat_no: src?.heat_no ?? null,
      testing_entry_id: src?.testing_entry_id ?? null,
    }
  })

  const handovers = issues.map((i: any) => {
    const src = sourceById.get(i.stock_source_id)
    const qty = Number(i.quantity) || 0
    return {
      id: `issue-${i.id}`,
      transaction_type: 'material_handover',
      // Issue Date (Issue to Production) when present, otherwise the recording date exactly as before.
      // created_at below stays the actual recording time.
      transaction_date: i.issue_date ?? istDate(i.confirmed_at),
      quantity_change: 0,
      change_current: 0,
      change_reserved: qty,
      change_available: -qty,
      previous_stock: null,
      resulting_stock: null,
      comment: `Handed over to Production for ${i.wo_number ?? 'Work Order'}`,
      reason: null,
      import_reference: null,
      created_by: i.confirmed_by ?? null,
      recorded_by_name: i.confirmed_by_name ?? null,
      created_at: i.confirmed_at,
      inventory_store_locations: { name: src?.store_location ?? null },
      grn_id: src?.grn_id ?? null,
      grn_number: src?.grn_number ?? null,
      grn_line_item_id: src?.grn_line_item_id ?? null,
      heat_no: i.heat_no ?? src?.heat_no ?? null,
      testing_entry_id: src?.testing_entry_id ?? null,
      work_order_id: i.work_order_id,
      wo_number: i.wo_number ?? null,
      issue_id: i.id,
      return_id: null,
    }
  })

  const returns = acceptedReturns.map((r: any) => {
    const src = sourceById.get(r.stock_source_id)
    const issue = issueById.get(r.issue_id)
    const qty = Number(r.quantity) || 0
    return {
      id: `return-${r.id}`,
      transaction_type: 'material_return',
      // Stock Date is the saved Return Date (when Production returned the material). created_at below stays the actual acceptance time.
      transaction_date: r.return_date ?? istDate(r.submitted_at ?? r.accepted_at),
      quantity_change: 0,
      change_current: 0,
      change_reserved: -qty,
      change_available: qty,
      previous_stock: null,
      resulting_stock: null,
      comment: `Unused material returned from ${issue?.wo_number ?? 'Work Order'}, accepted by Stores`,
      reason: null,
      import_reference: null,
      created_by: r.accepted_by ?? null,
      recorded_by_name: r.accepted_by_name ?? null,
      created_at: r.accepted_at ?? r.submitted_at,
      inventory_store_locations: { name: src?.store_location ?? null },
      grn_id: src?.grn_id ?? null,
      grn_number: src?.grn_number ?? null,
      grn_line_item_id: src?.grn_line_item_id ?? null,
      heat_no: issue?.heat_no ?? src?.heat_no ?? null,
      testing_entry_id: src?.testing_entry_id ?? null,
      work_order_id: r.work_order_id,
      wo_number: issue?.wo_number ?? null,
      issue_id: r.issue_id,
      return_id: r.id,
    }
  })

  // Job Order sends (script 182) reduce BOTH Current and Reserved Stock; reversals put them back.
  const sendEvents: any[] = []
  const sendsRes = await service
    .from('job_order_send_postings')
    .select('*')
    .eq('inventory_item_id', (item as any).id)
  if (sendsRes.error) {
    incompleteMessage =
      (incompleteMessage ? incompleteMessage + ' ' : '') +
      'Job Order sends could not be loaded, so this history may be incomplete.'
  } else if ((sendsRes.data ?? []).length > 0) {
    const sends = sendsRes.data ?? []
    const joIds = Array.from(new Set(sends.map((s: any) => s.job_order_id).filter(Boolean))) as string[]
    const joNumbers = new Map<string, string>()
    if (joIds.length > 0) {
      const { data: jos } = await service.from('job_orders').select('id, jo_number').in('id', joIds)
      for (const j of jos ?? []) if ((j as any).jo_number) joNumbers.set((j as any).id, (j as any).jo_number)
    }
    const nameIds = Array.from(
      new Set(sends.flatMap((s: any) => [s.posted_by, s.reversed_by]).filter(Boolean)),
    ) as string[]
    const sendNames = new Map<string, string>()
    if (nameIds.length > 0) {
      const { data: profs } = await service.from('profiles').select('id, name').in('id', nameIds)
      for (const p of profs ?? []) if ((p as any).name) sendNames.set((p as any).id, (p as any).name)
    }
    for (const s of sends as any[]) {
      const qty = Number(s.qty) || 0
      const src = sourceById.get(s.stock_source_id)
      const base = {
        quantity_change: 0,
        previous_stock: null,
        resulting_stock: null,
        reason: null,
        import_reference: null,
        inventory_store_locations: { name: src?.store_location ?? null },
        grn_id: src?.grn_id ?? null,
        grn_number: src?.grn_number ?? null,
        heat_no: src?.heat_no ?? null,
        job_order_id: s.job_order_id ?? null,
        jo_number: joNumbers.get(s.job_order_id) ?? null,
        issue_id: s.material_issue_id ?? null,
      }
      const postedAt = s.posted_at ?? s.created_at
      if (postedAt) {
        sendEvents.push({
          ...base,
          id: `jo-send-${s.id}`,
          transaction_type: 'jo_send',
          transaction_date: istDate(postedAt),
          change_current: -qty,
          change_reserved: -qty,
          change_available: 0,
          comment: `Sent to vendor on Job Order ${joNumbers.get(s.job_order_id) ?? ''}`.trim(),
          created_by: s.posted_by ?? null,
          recorded_by_name: s.posted_by ? (sendNames.get(s.posted_by) ?? null) : null,
          created_at: postedAt,
        })
      }
      if (s.status === 'Reversed' && s.reversed_at) {
        sendEvents.push({
          ...base,
          id: `jo-send-rev-${s.id}`,
          transaction_type: 'jo_send_reversed',
          transaction_date: istDate(s.reversed_at),
          change_current: qty,
          change_reserved: qty,
          change_available: 0,
          comment: `Send reversed on Job Order ${joNumbers.get(s.job_order_id) ?? ''}`.trim(),
          created_by: s.reversed_by ?? null,
          recorded_by_name: s.reversed_by ? (sendNames.get(s.reversed_by) ?? null) : null,
          created_at: s.reversed_at,
        })
      }
    }
  }

  // Which source each Correct Stock posting adjusted (script 200). Older corrections have no allocation rows.
  const correctionNotes = new Map<string, string>()
  const [allocRes, balRes] = await Promise.all([
    service
      .from('inventory_stock_correction_allocations')
      .select('correction_txn_id, stock_source_id, allocation_kind, qty_change')
      .eq('inventory_item_id', (item as any).id),
    service
      .from('inventory_stock_source_balances')
      .select('id, grn_number, heat_no, correction_qty')
      .eq('inventory_item_id', (item as any).id),
  ])
  if (!allocRes.error && !balRes.error) {
    const balById = new Map<string, any>((balRes.data ?? []).map((b: any) => [b.id, b]))
    const byTxn = new Map<string, string[]>()
    for (const a of allocRes.data ?? []) {
      const b = a.stock_source_id ? balById.get(a.stock_source_id) : null
      const label =
        a.allocation_kind === 'opening'
          ? 'Opening Stock'
          : `${b?.grn_number ?? 'Receipt'}${b?.heat_no ? ` / Heat ${b.heat_no}` : ''}`
      const list = byTxn.get(a.correction_txn_id) ?? []
      list.push(`${label}: ${Number(a.qty_change) > 0 ? '+' : ''}${Number(a.qty_change)}`)
      byTxn.set(a.correction_txn_id, list)
    }
    for (const [txnId, list] of byTxn) correctionNotes.set(txnId, `Source: ${list.join('; ')}`)

    // Older reductions are attributed only when the saved events leave a single possible source.
    const legacy = (balRes.data ?? []).filter((b: any) => Number(b.correction_qty) < 0)
    const unallocated = (transactions ?? []).filter(
      (t: any) => t.transaction_type === 'stock_correction' && Number(t.quantity_change) < 0 && !byTxn.has(t.id),
    )
    if (legacy.length === 1 && unallocated.length >= 1) {
      for (const t of unallocated) {
        correctionNotes.set(
          (t as any).id,
          `Source: ${legacy[0].grn_number ?? 'Receipt'}${legacy[0].heat_no ? ` / Heat ${legacy[0].heat_no}` : ''} (inferred from receipt order)`,
        )
      }
    }
  }
  for (const t of opening as any[]) {
    t.source_note = correctionNotes.get(t.id) ?? null
  }

  const {data:ocAssemblyEvents,error:ocAssemblyError}=await service.from('oc_assembly_stock_events')
    .select('id,event_type,confirmation_id,bom_line_no,assembly_order_id,current_delta,reserved_delta,available_delta,source_details,actor_id,created_at')
    .eq('inventory_item_id',(item as any).id).order('created_at',{ascending:true})
  if(ocAssemblyError)incompleteMessage=[incompleteMessage,'OC Assembly stock events unavailable; verify migration 216.'].filter(Boolean).join(' ')
  const ocStockEvents=(ocAssemblyEvents||[]).map((e:any)=>({
    id:e.id,transaction_type:e.event_type.toLowerCase().replaceAll(' ','_'),
    transaction_date:istDate(e.created_at),quantity_change:Number(e.current_delta||0),
    change_current:Number(e.current_delta||0),change_reserved:Number(e.reserved_delta||0),
    change_available:Number(e.available_delta||0),
    previous_stock:null,resulting_stock:null,
    comment:`OC BOM line ${e.bom_line_no}; Assembly ${e.assembly_order_id||'not yet assigned'}; ${JSON.stringify(e.source_details)}`,
    source_note:JSON.stringify(e.source_details),reason:null,created_by:e.actor_id,created_at:e.created_at,
    inventory_store_locations:{name:null}
  }))
  const allTransactions = [...opening, ...receipts, ...handovers, ...returns, ...sendEvents,...ocStockEvents].sort((a: any, b: any) => {
    const byDate = String(a.transaction_date).localeCompare(String(b.transaction_date))
    if (byDate !== 0) return byDate
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  })

  // Handovers and returns leave Current Stock unchanged, so their Resulting Stock is the running
  // Current Stock after the preceding stock-changing event.
  let runningCurrent: number | null = null
  for (const t of allTransactions as any[]) {
    if (t.transaction_type === 'material_handover' || t.transaction_type === 'material_return') {
      t.previous_stock = runningCurrent
      t.resulting_stock = runningCurrent
    } else if (t.transaction_type === 'jo_send' || t.transaction_type === 'jo_send_reversed' || t.transaction_type === 'reserve_stock' || t.transaction_type === 'issue_to_assembly' || t.transaction_type === 'correct_assembly_issue') {
      t.previous_stock = runningCurrent
      runningCurrent = runningCurrent === null ? null : Number((runningCurrent + t.change_current).toFixed(3))
      t.resulting_stock = runningCurrent
    } else {
      runningCurrent = Number(t.resulting_stock)
    }
  }

  const creatorIds = Array.from(
    new Set(allTransactions.map((t: any) => t.created_by).filter(Boolean)),
  ) as string[]
  const creatorNames = new Map<string, string>()
  if (creatorIds.length > 0) {
    const { data: profiles } = await service
      .from('profiles')
      .select('id, name')
      .in('id', creatorIds)
    for (const p of profiles ?? []) {
      if ((p as any).name) creatorNames.set((p as any).id, (p as any).name)
    }
  }

  return NextResponse.json({
    item: {
      id: (item as any).id,
      item_code: (item as any).item_code,
      item_name: (item as any).item_name,
      current_stock: (item as any).current_stock,
      stock_display: computeStockDisplay(item as any),
      uom_abbr: (item as any).inventory_uoms?.abbreviation ?? (item as any).inventory_uoms?.name ?? null,
    },
    incomplete: incompleteMessage,
    transactions: allTransactions.map((t: any) => ({
      ...t,
      store_location_name: t.inventory_store_locations?.name ?? null,
      recorded_by_name: t.recorded_by_name ?? (t.created_by ? (creatorNames.get(t.created_by) ?? null) : null),
    })),
  })
}
