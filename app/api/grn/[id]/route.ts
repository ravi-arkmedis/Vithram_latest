import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { lineReadyQty, type GrnLineQtyFields } from '@/lib/grn-stock'
import { getPoReview } from '@/lib/grn-po-sync'
import { loadPoReceiptContext } from '@/lib/grn-receipts'
import { loadJoSourceForGrn } from '@/lib/grn-jo-receipts'
import { loadJoProgress, type JoProgress } from '@/lib/grn-jo-progress'
import { isRawMaterialTypeName } from '@/lib/qc/raw-material-testing-server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/grn/[id] — fetch a single GRN with its line items
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  const [{ data: grn, error }, { data: lines }] = await Promise.all([
    service.from('grn').select('*').eq('id', id).single(),
    service.from('grn_line_items').select('*').eq('grn_id', id).order('created_at'),
  ])

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Amendment history (empty until scripts/120_grn_item_lines_and_amendments.sql has been run).
  const { data: amendments } = await service
    .from('grn_amendments')
    .select('*')
    .eq('grn_id', id)
    .order('amendment_no', { ascending: true })

  // Item / Received Qty changes are blocked once QC results or stock posting exist.
  const lineHasQc = (lines ?? []).some(
    (l: Record<string, unknown>) =>
      (Number(l.accepted_qty) || 0) > 0 ||
      (Number(l.rejected_qty) || 0) > 0 ||
      (l.inspection_status && l.inspection_status !== 'Pending'),
  )
  const { data: stockTx } = await service
    .from('stores_transactions')
    .select('id')
    .eq('source_type', 'GRN')
    .eq('source_id', id)
    .limit(1)
  let downstreamLocked =
    grn.status !== 'Draft' &&
    (grn.status !== 'Created' ||
      (Number(grn.accepted_qty) || 0) > 0 ||
      (Number(grn.rejected_qty) || 0) > 0 ||
      !!grn.inspection_date ||
      lineHasQc ||
      (stockTx ?? []).length > 0)

  // A GRN already posted to inventory by the earlier whole-GRN QC approval is never offered for stock receipt again.
  const { data: legacyPosting } = await service
    .from('stores_transactions')
    .select('id')
    .eq('source_type', 'GRN')
    .eq('source_id', id)
    .eq('transaction_type', 'GRN_ACCEPTED')
    .limit(1)
  const stockReceiptEnabled = grn.status !== 'Draft' && (legacyPosting ?? []).length === 0

  // "Received into Stock Qty" is the quantity posted from each GRN Item line, kept in the line's
  // stock_received_qty by the receive function. Only stock added under the earlier whole-GRN
  // acceptance never updated that column, so it is read from the transactions, and only when
  // the item sits on a single line (it cannot be split between lines otherwise).
  const { data: legacyPostings } = await service
    .from('stores_transactions')
    .select('item_code, qty_change')
    .eq('source_type', 'GRN')
    .eq('source_id', id)
    .eq('transaction_type', 'GRN_ACCEPTED')
  const postedByItem = new Map<string, number>()
  for (const t of legacyPostings ?? []) {
    const key = String(t.item_code ?? '').trim().toLowerCase()
    postedByItem.set(key, (postedByItem.get(key) ?? 0) + (Number(t.qty_change) || 0))
  }
  const lineCountByItem = new Map<string, number>()
  for (const l of lines ?? []) {
    const key = String((l as Record<string, any>).item_code ?? '').trim().toLowerCase()
    lineCountByItem.set(key, (lineCountByItem.get(key) ?? 0) + 1)
  }

  // Current on-hand stock for each item, straight from the inventory master.
  const lineCodes = Array.from(
    new Set((lines ?? []).map((l: Record<string, any>) => String(l.item_code ?? '').trim()).filter(Boolean)),
  )
  const currentStockByItem = new Map<string, number>()
  if (lineCodes.length > 0) {
    const { data: invRows } = await service
      .from('inventory_items')
      .select('item_code, current_stock')
      .in('item_code', lineCodes)
    for (const r of invRows ?? []) {
      currentStockByItem.set(String(r.item_code ?? '').trim().toLowerCase(), Number(r.current_stock) || 0)
    }
  }

  // Job Order returns reach Stores only from the final process of the Work Order routing. For an
  // intermediate or unresolved process nothing is offered for stock. If the database function is not
  // installed yet, behaviour is unchanged.
  let joNotToStores = false
  let joDest: { destination?: string | null; reason?: string | null } | null = null
  let joUse: { qc?: boolean; stock?: boolean; rework?: boolean; next_op?: boolean; used?: boolean } | null = null
  if ((grn as Record<string, any>).source_type === 'JO') {
    const { data: dest, error: destErr } = await service.rpc('grn_jo_destination', { p_grn_id: id })
    // Fail closed if the destination RPC is missing, unavailable or unresolved.
    // Never show a receipt-ready quantity just because destination lookup failed.
    if (destErr || !dest || dest.destination !== 'STORES') joNotToStores = true
    if (!destErr && dest) joDest = dest

    // Next-operation / rework sendings also lock Received Qty and GRN Date. If scripts/187 is not installed yet,
    // only the QC / stock lock above applies.
    const { data: use, error: useErr } = await service.rpc('grn_jo_receipt_use', { p_grn_id: id })
    if (!useErr && use && use.used === true && (grn as Record<string, any>).status !== 'Draft') {
      downstreamLocked = true
      joUse = use
    }
  }

  // Raw material lines with heat rows are received heat by heat from Stores > Raw Material Receiving only.
  // The GRN shows the linked receipt result but offers no second posting route. If the heat table is not
  // installed yet, nothing here changes.
  const heatsByLine = new Map<string, Record<string, any>[]>()
  const lineIdList = (lines ?? []).map((l: Record<string, any>) => l.id as string).filter(Boolean)
  if (lineIdList.length > 0) {
    const { data: heatRows, error: heatErr } = await service
      .from('grn_line_heat_sources')
      .select('*')
      .in('grn_line_item_id', lineIdList)
      .order('created_at', { ascending: true })
    if (!heatErr) {
      const heatIds = (heatRows ?? []).map((h: Record<string, any>) => h.id as string)
      const receiptByHeat = new Map<string, Record<string, any>>()
      if (heatIds.length > 0) {
        const { data: srcRows } = await service.from('inventory_stock_sources').select('*').in('heat_source_id', heatIds)
        for (const s of srcRows ?? []) receiptByHeat.set((s as Record<string, any>).heat_source_id, s as Record<string, any>)
      }
      for (const h of (heatRows ?? []) as Record<string, any>[]) {
        const src = receiptByHeat.get(h.id)
        const entry = {
          heat_no: h.heat_no as string,
          material_qty: Number(h.material_qty) || 0,
          uom: (h.uom as string | null) ?? null,
          qc_status: h.qc_status as string,
          received: !!src || (Number(h.stock_received_qty) || 0) > 0,
          received_qty: Number(src?.posted_qty ?? h.stock_received_qty) || 0,
          stock_receipt_date: (src?.stock_receipt_date as string | null) ?? null,
          recorded_at: (src?.posted_at as string | null) ?? null,
          recorded_by: (src?.posted_by_name as string | null) ?? null,
        }
        const list = heatsByLine.get(h.grn_line_item_id) ?? []
        list.push(entry)
        heatsByLine.set(h.grn_line_item_id, list)
      }
    }
  }

  // A saved PO receipt line follows Raw Material Testing when its Item is a Raw Material that requires QC.
  // Ordinary QC results and the ordinary Receive into Stock action never apply to it (display only).
  const rawMaterialCodes = new Set<string>()
  if ((grn as Record<string, any>).source_type === 'PO' && grn.status !== 'Draft' && grn.status !== 'Cancelled' && lineCodes.length > 0) {
    const { data: typeRows } = await service
      .from('inventory_items')
      .select('item_code, inventory_item_types ( name )')
      .in('item_code', lineCodes)
    for (const r of (typeRows ?? []) as Record<string, any>[]) {
      const t = Array.isArray(r.inventory_item_types) ? r.inventory_item_types[0] : r.inventory_item_types
      if (isRawMaterialTypeName(t?.name)) rawMaterialCodes.add(String(r.item_code ?? '').trim().toLowerCase())
    }
  }

  const lineItems = (lines ?? []).map((l: Record<string, any>) => {
    const itemKey = String(l.item_code ?? '').trim().toLowerCase()
    const posted = lineCountByItem.get(itemKey) === 1 ? (postedByItem.get(itemKey) ?? 0) : 0
    const heatReceipts = heatsByLine.get(l.id) ?? []
    const rawMaterialTesting = l.qc_required === true && rawMaterialCodes.has(itemKey)
    if (rawMaterialTesting) {
      // Only what Stores actually posted for this line's linked heats; never the received qty or a QC approval.
      const postedFromHeats = heatReceipts.reduce((s, h) => s + (Number(h.received_qty) || 0), 0)
      return {
        ...l,
        current_stock: currentStockByItem.get(itemKey) ?? 0,
        stock_received_qty: Math.round(postedFromHeats * 1000) / 1000,
        ready_qty: 0,
        heat_receipts: heatReceipts,
        raw_material_testing: true,
      }
    }
    return {
      ...l,
      current_stock: currentStockByItem.get(String(l.item_code ?? '').trim().toLowerCase()) ?? 0,
      stock_received_qty: Math.max(Number(l.stock_received_qty) || 0, posted),
      ready_qty:
        stockReceiptEnabled && !joNotToStores && heatReceipts.length === 0 ? lineReadyQty(l as GrnLineQtyFields) : 0,
      heat_receipts: heatReceipts,
    }
  })

  // Saved PO GRN: current PO remaining balance and received quantity from earlier CREATED receipts only.
  // Source-claim ID distinguishes two needs purchasing the same Item on the same PO.
  if (grn.source_type==='PO' && grn.source_id && lineItems.length){
    const ctx=await loadPoReceiptContext(service,grn.source_id)
    const {data:heads,error:headsError}=await service.from('grn')
      .select('id,status,created_at,receipt_seq').eq('source_type','PO').eq('source_id',grn.source_id)
    if(headsError)return NextResponse.json({error:headsError.message},{status:500})
    const created=(heads??[]).filter(h=>!['Draft','Cancelled'].includes(h.status))
    const ids=created.map(h=>h.id)
    const {data:allLines,error:allLinesError}=ids.length
      ?await service.from('grn_line_items').select('grn_id,item_code,po_source_claim_id,received_qty').in('grn_id',ids)
      :{data:[],error:null}
    if(allLinesError)return NextResponse.json({error:allLinesError.message},{status:500})
    const byId=new Map(created.map(h=>[h.id,h]))
    const currentSeq=grn.receipt_seq!=null?Number(grn.receipt_seq):null
    const currentTime=String(grn.created_at??'')
    for(const row of lineItems){
      const claimId=String(row.po_source_claim_id??'')
      const key=String(row.item_code??'').trim().toLowerCase()
      const matched=ctx?.items.find(i=>claimId ? i.po_source_claim_id===claimId : !i.po_source_claim_id && i.item_code.toLowerCase()===key)
      if(!matched)continue
      const before=(allLines??[]).filter(li=>{
        if(claimId ? li.po_source_claim_id!==claimId : (li.po_source_claim_id || String(li.item_code??'').trim().toLowerCase()!==key))return false
        const other=byId.get(li.grn_id)
        if(!other)return false
        if(currentSeq!=null && other.receipt_seq!=null)return Number(other.receipt_seq)<currentSeq
        const t=String(other.created_at??'')
        return t<currentTime || (t===currentTime && li.grn_id<grn.id)
      }).reduce((n,li)=>n+Number(li.received_qty||0),0)
      row.previously_received=Math.round(before*1000)/1000
      row.remaining_to_receive=matched.remaining
    }
  }

  // A saved draft is shown against the latest released PO; changes since it was saved need review.
  const poReview = await getPoReview(service, id)
  const grnView = poReview
    ? {
        ...grn,
        supplier_code: poReview.po.supplier_code ?? grn.supplier_code,
        supplier_name: poReview.po.supplier_name ?? grn.supplier_name,
        source_reference_no: poReview.po.po_number ?? grn.source_reference_no,
      }
    : grn

  // Job Order receipts show their source sending read-only (display only; never changes the receipt).
  let joSource = null
  if ((grn as Record<string, any>).source_type === 'JO') {
    try {
      joSource = (await loadJoSourceForGrn(service, grn as Record<string, any>))?.context ?? null
    } catch {
      joSource = null
    }
  }

  // Read-only QC / readiness progress of a Job Order receipt. Computed fresh on every request; nothing is written.
  let joProgress: JoProgress | null = null
  if ((grn as Record<string, any>).source_type === 'JO') {
    try {
      joProgress = await loadJoProgress(service, grn as Record<string, any>, lines ?? [], joDest)
    } catch (e) {
      joProgress = {
        resolved: false,
        reasons: [`The source of this receipt could not be loaded (${e instanceof Error ? e.message : 'unknown error'}).`],
        output_mode: null,
        operation: null,
        next_operation: null,
        lines: [],
        rework_sendings: [],
        rework_sent_unlinked_qty: 0,
      }
    }
  }

  // Job Order returns: Ready to Add comes from the same database rule Receive into Stock uses, and is 0 while the
  // source is unresolved or the operation is intermediate. Without the database function the value above stays.
  let lineItemsOut: Record<string, any>[] = lineItems
  if ((grn as Record<string, any>).source_type === 'JO') {
    const blocked = !joProgress || !joProgress.resolved || joProgress.output_mode === 'NEXT_PROCESS'
    lineItemsOut = await Promise.all(
      lineItems.map(async (l: Record<string, any>) => {
        if (blocked) return { ...l, ready_qty: 0 }
        if (!stockReceiptEnabled || !l.id || (l.heat_receipts ?? []).length > 0) return l
        const { data: q, error: qErr } = await service.rpc('grn_line_stores_ready_qty', { p_line_id: l.id })
        if (qErr || q === null || q === undefined) return l
        return { ...l, ready_qty: Number(q) || 0 }
      }),
    )
  }

  return NextResponse.json({
    joSource,
    joProgress,
    joUse,
    grn: grnView,
    poReview: poReview ? { required: poReview.required, changes: poReview.changes } : null,
    lineItems: lineItemsOut,
    amendments: amendments ?? [],
    downstreamLocked,
    stockReceiptEnabled,
  })
}
