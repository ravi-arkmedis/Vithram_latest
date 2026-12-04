import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { computeStockDisplay } from '@/lib/inventory/stock-display'
import { roundStock } from '@/lib/inventory/stock-rules'

const SCOPES = ['available', 'reserved', 'current'] as const
type Scope = (typeof SCOPES)[number]

const PENDING_HINT =
  'Inventory database update is pending: run scripts/158_inventory_stock_sources_and_wo_handover.sql in Supabase first.'

function failure(message: string) {
  const pending = /inventory_stock_source|inventory_material|does not exist|schema cache/i.test(message)
  return NextResponse.json({ error: pending ? PENDING_HINT : message }, { status: 500 })
}

// GET /api/inventory/items/[id]/stock-detail?scope=available|reserved|current
// Read-only breakdown behind one clicked stock value. The total comes from the same shared calculation
// as the Inventory list and Item Detail, and the rows are reconciled against it. Nothing is posted.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const scope = (request.nextUrl.searchParams.get('scope') ?? '') as Scope
  if (!SCOPES.includes(scope)) return NextResponse.json({ error: 'Invalid scope' }, { status: 400 })

  const { id: slug } = await params
  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data: rows, error: itemError } = await service
    .from('inventory_items')
    .select('id, item_code, item_name, current_stock, reserved_stock, inventory_uoms ( abbreviation, name )')
  if (itemError) return NextResponse.json({ error: itemError.message }, { status: 500 })

  const item: any =
    (rows ?? []).find((r: any) => r.id === slug) ??
    (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  const display = computeStockDisplay(item)
  const total = display[scope]
  if (total === null) {
    return NextResponse.json(
      { error: 'This stock value is unavailable for the Item, so its breakdown cannot be shown.' },
      { status: 422 },
    )
  }

  const itemInfo = {
    id: item.id,
    item_code: item.item_code,
    item_name: item.item_name,
    uom: item.inventory_uoms?.abbreviation ?? item.inventory_uoms?.name ?? null,
  }

  // Sources whose effective Current no longer covers what was handed to Production (after a correction).
  // Read once so every scope can warn about it; never changes any stock.
  const shortfallRes = await service
    .from('inventory_stock_source_balances')
    .select('grn_number, heat_no, reservation_shortfall')
    .eq('inventory_item_id', item.id)
  const shortfalls = (shortfallRes.data ?? [])
    .filter((s: any) => roundStock(Number(s.reservation_shortfall ?? 0)) > 0)
    .map((s: any) => ({
      grn_number: s.grn_number ?? null,
      heat_no: s.heat_no ?? null,
      qty: roundStock(Number(s.reservation_shortfall)),
    }))

  if (scope === 'reserved') {
    const [issuesRes, returnsRes, sendsRes, srcRes, ocRes] = await Promise.all([
      service
        .from('inventory_material_issues')
        .select('id, work_order_id, quantity, stock_source_id')
        .eq('inventory_item_id', item.id),
      service
        .from('inventory_material_returns')
        .select('issue_id, quantity')
        .eq('inventory_item_id', item.id)
        .eq('status', 'Accepted'),
      // Material already sent to a vendor on a Released & Sent Job Order no longer counts as Reserved (script 182).
      service
        .from('job_order_send_postings')
        .select('material_issue_id, qty')
        .eq('inventory_item_id', item.id)
        .eq('status', 'Posted'),
      service
        .from('inventory_stock_sources')
        .select('id, grn_id, grn_number, heat_no, opening_stock_txn_id')
        .eq('inventory_item_id', item.id),
      service.from('oc_component_source_reservations')
        .select('id,confirmation_id,bom_line_no,stock_source_id,reserved_qty,issued_qty')
        .eq('inventory_item_id',item.id),
    ])
    if (ocRes.error) return failure(ocRes.error.message)
    if (issuesRes.error) return failure(issuesRes.error.message)
    if (returnsRes.error) return failure(returnsRes.error.message)
    if (sendsRes.error) return failure(sendsRes.error.message)
    if (srcRes.error) return failure(srcRes.error.message)

    const returnedByIssue = new Map<string, number>()
    for (const r of returnsRes.data ?? []) {
      returnedByIssue.set(r.issue_id, (returnedByIssue.get(r.issue_id) ?? 0) + Number(r.quantity))
    }
    const sentByIssue = new Map<string, number>()
    for (const s of sendsRes.data ?? []) {
      sentByIssue.set(s.material_issue_id, (sentByIssue.get(s.material_issue_id) ?? 0) + Number(s.qty))
    }
    const sourceMap = new Map<string, any>((srcRes.data ?? []).map((s: any) => [s.id, s]))

    const grouped = new Map<string, { work_order_id: string; stock_source_id: string | null; qty: number }>()
    for (const i of issuesRes.data ?? []) {
      const remaining = roundStock(
        Number(i.quantity) - (returnedByIssue.get(i.id) ?? 0) - (sentByIssue.get(i.id) ?? 0),
      )
      if (remaining <= 0) continue
      const key = `${i.work_order_id}:${i.stock_source_id ?? ''}`
      const g = grouped.get(key) ?? { work_order_id: i.work_order_id, stock_source_id: i.stock_source_id ?? null, qty: 0 }
      g.qty = roundStock(g.qty + remaining)
      grouped.set(key, g)
    }

    const woIds = Array.from(new Set(Array.from(grouped.values()).map(g => g.work_order_id)))
    const woMap = new Map<string, any>()
    if (woIds.length > 0) {
      const { data: wos, error: woError } = await service
        .from('work_orders')
        .select('id, wo_number, status, component_code, component_name')
        .in('id', woIds)
      if (woError) return failure(woError.message)
      for (const w of wos ?? []) woMap.set(w.id, w)
    }

    const records = Array.from(grouped.entries())
      .map(([key, g]) => {
        const w = woMap.get(g.work_order_id)
        const src = g.stock_source_id ? sourceMap.get(g.stock_source_id) : null
        return {
          key,
          work_order_id: g.work_order_id,
          wo_number: w?.wo_number ?? null,
          component_code: w?.component_code ?? null,
          component_name: w?.component_name ?? null,
          status: w?.status ?? null,
          grn_id: src?.grn_id ?? null,
          grn_number: src?.grn_number ?? null,
          heat_no: src?.heat_no ?? null,
          reserved_qty: g.qty,
        }
      })
      .sort((a, b) => String(a.wo_number ?? '').localeCompare(String(b.wo_number ?? '')))

    const ocRows=(ocRes.data??[]).filter(r=>roundStock(Number(r.reserved_qty)-Number(r.issued_qty))>0)
    const confirmationIds=[...new Set(ocRows.map(r=>r.confirmation_id))]
    const {data:confirmations,error:confirmErr}=confirmationIds.length
      ?await service.from('oc_bom_line_confirmations').select('id,order_id,line_index,component_snapshot').in('id',confirmationIds)
      :{data:[],error:null}
    if(confirmErr)return failure(confirmErr.message)
    const orderIds=[...new Set((confirmations??[]).map(c=>c.order_id))]
    const {data:orders,error:orderErr}=orderIds.length
      ?await service.from('orders').select('id,order_number').in('id',orderIds)
      :{data:[],error:null}
    if(orderErr)return failure(orderErr.message)
    const cm=new Map((confirmations??[]).map(c=>[c.id,c]))
    const om=new Map((orders??[]).map(o=>[o.id,o.order_number]))
    for(const r of ocRows){
      const c=cm.get(r.confirmation_id)
      const src=sourceMap.get(r.stock_source_id)
      const bom=(Array.isArray(c?.component_snapshot)?c.component_snapshot:[]).find((b:any)=>String(b.pos_no??b.line_no??b.bom_line_no??'')===String(r.bom_line_no))
      records.push({key:`oc-${r.id}`,kind:'OC',work_order_id:null,wo_number:null,
        component_code:item.item_code,component_name:item.item_name,
        confirmation_id:r.confirmation_id,order_id:c?.order_id??null,order_number:c?om.get(c.order_id)??null:null,
        product_line:c?.line_index!=null?Number(c.line_index)+1:null,bom_line_no:r.bom_line_no,
        bom_component_name:bom?.item_name??item.item_name,
        source_reference:src?.grn_number??(src?.opening_stock_txn_id?'Opening Stock':null),
        grn_id:src?.grn_id??null,grn_number:src?.grn_number??null,heat_no:src?.heat_no??null,
        reserved_qty:roundStock(Number(r.reserved_qty)-Number(r.issued_qty)),status:'Customer Order reservation'})
    }
    const rowTotal = roundStock(records.reduce((s, r) => s + r.reserved_qty, 0))
    return NextResponse.json({
      item: itemInfo,
      scope,
      total,
      row_total: rowTotal,
      reconciled: Math.abs(rowTotal - total) < 0.0005,
      records,
      shortfalls,
      // Reservations held by Customer Orders / BOM lines need BOM Explosion, which does not exist yet.
      // This is "not available", not a zero.
      oc_reservations_available: true,
    })
  }

  // Available / Current: one row per receipt source with a positive remaining balance.
  const [sourcesRes, txnRes] = await Promise.all([
    service.from('inventory_stock_source_balances').select('*').eq('inventory_item_id', item.id),
    service
      .from('inventory_stock_transactions')
      .select('transaction_type, transaction_date, import_reference')
      .eq('item_id', item.id)
      .order('transaction_date', { ascending: true }),
  ])
  if (sourcesRes.error) return failure(sourcesRes.error.message)
  if (txnRes.error) return failure(txnRes.error.message)

  const sources = sourcesRes.data ?? []
  // Effective balances (script 200) subtract Job Order sends and corrections linked to a source. If that script
  // has not been run yet, the original columns are used unchanged.
  const effective = sources.length > 0 && sources[0].eff_current_qty !== undefined
  const qtyKey = effective
    ? scope === 'available' ? 'eff_available_qty' : 'eff_current_qty'
    : scope === 'available' ? 'available_qty' : 'current_qty'
  const currentKey = effective ? 'eff_current_qty' : 'current_qty'

  const {data:ocAlloc,error:ocAllocError}=await service.from('oc_component_source_reservations')
    .select('stock_source_id,reserved_qty,issued_qty').eq('inventory_item_id',item.id)
  if(ocAllocError)return failure(ocAllocError.message)
  const ocTotalBySource=new Map<string,number>()
  const ocIssuedBySource=new Map<string,number>()
  for(const r of ocAlloc??[]){
    ocTotalBySource.set(r.stock_source_id,(ocTotalBySource.get(r.stock_source_id)??0)+Number(r.reserved_qty||0))
    ocIssuedBySource.set(r.stock_source_id,(ocIssuedBySource.get(r.stock_source_id)??0)+Number(r.issued_qty||0))
  }
  const effectiveQty=(s:any)=>roundStock(Number(s[qtyKey]||0)-(scope==='available'?(ocTotalBySource.get(s.id)??0):(ocIssuedBySource.get(s.id)??0)))
  const records: any[] = sources
    .filter((s: any) => effectiveQty(s) > 0)
    .sort((a: any, b: any) => String(a.receipt_date ?? '').localeCompare(String(b.receipt_date ?? '')))
    .map((s: any) => ({
      key: s.id,
      grn_id: s.grn_id,
      grn_number: s.grn_number,
      reference: s.opening_stock_txn_id ? `Opening Stock • ${String(s.opening_stock_txn_id).slice(0,8)}` : null,
      receipt_date: s.receipt_date,
      supplier_name: s.supplier_name,
      heat_no: s.heat_no,
      qty: effectiveQty(s),
    }))

  // Stock that has no receipt source (opening stock, corrections, or stock from before receipt
  // tracking) is shown with its real source reference, never as a GRN.
  const sourceCurrent = roundStock(sources.reduce((sum: number, r: any) => sum + Number(r[currentKey]||0)-(ocIssuedBySource.get(r.id)??0), 0))
  const residual = roundStock((display.current ?? 0) - sourceCurrent)
  const visibleSources=roundStock(records.reduce((n,r)=>n+r.qty,0))
  const untrackedFree=Math.max(0,roundStock(total-visibleSources))
  if ((scope==='current' ? residual : untrackedFree) > 0.0005) {
    const types = Array.from(new Set((txnRes.data ?? []).map((t: any) => t.transaction_type)))
    const hasOpening = types.includes('opening_stock')
    const hasCorrection = types.includes('stock_correction')
    const reference =
      hasOpening && hasCorrection
        ? 'Opening Stock / Stock Correction'
        : hasOpening
          ? 'Opening Stock'
          : hasCorrection
            ? 'Stock Correction'
            : 'Balance without a receipt record'
    records.push({
      key: 'non-grn-balance',
      grn_id: null,
      grn_number: null,
      reference,
      receipt_date: (txnRes.data ?? [])[0]?.transaction_date ?? null,
      supplier_name: null,
      heat_no: null,
      qty: scope==='current'?residual:untrackedFree,
    })
  }

  const rowTotal = roundStock(records.reduce((s, r) => s + r.qty, 0))
  return NextResponse.json({
    item: itemInfo,
    scope,
    total,
    row_total: rowTotal,
    reconciled: Math.abs(rowTotal - total) < 0.0005,
    records,
    shortfalls,
  })
}
