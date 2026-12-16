import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { normCode } from '@/lib/grn-receipts'
import { loadStageData } from '@/lib/inventory/receipt-stages'
import { loadOrderOrigins } from '@/lib/inventory/order-origin'

const STAGES = ['on_order', 'pending_qc', 'ready_for_stores'] as const

// GET /api/inventory/items/[id]/stage-records?stage=on_order|pending_qc|ready_for_stores
// Read-only supporting records for one Item and one receipt stage. Uses the same calculation
// as the Inventory list, so the records always add up to the list quantity.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const stage = request.nextUrl.searchParams.get('stage') ?? ''
  if (!(STAGES as readonly string[]).includes(stage)) {
    return NextResponse.json({ error: 'Invalid stage' }, { status: 400 })
  }

  const { id: slug } = await params
  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data: rows, error } = await service
    .from('inventory_items')
    .select('id, item_code, item_name, inventory_uoms ( abbreviation, name )')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const item =
    (rows ?? []).find((r: any) => r.id === slug) ??
    (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  let data
  try {
    data = await loadStageData(service)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Could not load stage records' }, { status: 500 })
  }

  if (data.joError && stage !== 'on_order') {
    return NextResponse.json(
      { error: `Job Order returns could not be read, so this list would be incomplete: ${data.joError}` },
      { status: 500 },
    )
  }

  const key = normCode((item as any).item_code)
  const map =
    stage === 'on_order' ? data.onOrder : stage === 'pending_qc' ? data.pendingQc : data.readyForStores
  const baseRecords = map.get(key) ?? []
  // Resolve saved order purposes using the exact GRN line claim (not just matching Item codes).
  const origins = await loadOrderOrigins(service,
    baseRecords.map((r:any)=>r.po_id),baseRecords.map((r:any)=>r.wo_id))
  const claimLineIds = [...new Set(baseRecords.map((r:any)=>r.grn_line_item_id).filter(Boolean))]
  const claimByLine = new Map<string,string|null>()
  for (let i=0;i<claimLineIds.length;i+=100) {
    const {data:claims,error:claimError}=await service.from('grn_line_items')
      .select('id,po_source_claim_id').in('id',claimLineIds.slice(i,i+100))
    if(claimError)return NextResponse.json({error:claimError.message},{status:500})
    for(const c of claims??[])claimByLine.set(c.id,c.po_source_claim_id)
  }
  // If one PO buys the same Item for multiple saved needs, split only with exact
  // claim reconciliation. Never invent a purpose by Item Code.
  const exactRows:any[]=[]
  const multiClaimIds=[...new Set(baseRecords.filter((r:any)=>stage==='on_order'&&origins.poClaimCount(r.po_id,(item as any).id)>1)
    .flatMap((r:any)=>origins.claimsForPoItem(r.po_id,(item as any).id).map(c=>c.id)))]
  const receivedByClaim=new Map<string,number>()
  for(let i=0;i<multiClaimIds.length;i+=100){
    const {data:claimReceipts,error:claimReceiptError}=await service.from('po_source_receipt_reconciliation')
      .select('claim_id,received_quantity').in('claim_id',multiClaimIds.slice(i,i+100))
    if(claimReceiptError)return NextResponse.json({error:claimReceiptError.message},{status:500})
    for(const r of claimReceipts??[])receivedByClaim.set(r.claim_id,Number(r.received_quantity??0))
  }
  for(const r of baseRecords as any[]){
    if(stage!=='on_order'||origins.poClaimCount(r.po_id,(item as any).id)<=1){exactRows.push(r);continue}
    const claims=origins.claimsForPoItem(r.po_id,(item as any).id)
    const assigned=claims.map(c=>({...r,po_source_claim_id:c.id,origin:c.source,
      ordered_qty:c.quantity,received_qty:receivedByClaim.get(c.id)??0,
      remaining_qty:Math.max(0,Math.round((c.quantity-(receivedByClaim.get(c.id)??0))*1000)/1000)}))
    const sum=(field:'ordered_qty'|'received_qty'|'remaining_qty')=>Math.round(assigned.reduce((n,x)=>n+x[field],0)*1000)/1000
    if(Math.abs(sum('ordered_qty')-Number(r.ordered_qty))<0.0005&&
       Math.abs(sum('received_qty')-Number(r.received_qty))<0.0005&&
       Math.abs(sum('remaining_qty')-Number(r.remaining_qty))<0.0005){
      exactRows.push(...assigned.filter(x=>x.remaining_qty>0))
    }else exactRows.push({...r,origin:null}) // preserve original quantity, no inferred attribution
  }
  const records = exactRows.map((r:any)=>({
    ...r,
    origin: r.origin ? r.origin : r.wo_id ? origins.forWo(r.wo_id)
      : r.grn_line_item_id && r.po_id ? origins.forPo(r.po_id,claimByLine.get(r.grn_line_item_id))
      : r.po_id ? origins.forPoItem(r.po_id,(item as any).id) : null,
  }))
  const total = Math.round(
    records.reduce((s: number, r: any) => s + Number(stage === 'on_order' ? r.remaining_qty : r.stage_qty) || 0, 0) * 1000,
  ) / 1000

  // Route-blocked JO returns are listed separately (needs resolution) and never added to the total.
  const blockedRecords = stage === 'ready_for_stores' ? data.blockedReadyForStores.get(key) ?? [] : []

  return NextResponse.json({
    blocked_records: blockedRecords,
    item: {
      id: (item as any).id,
      item_code: (item as any).item_code,
      item_name: (item as any).item_name,
      uom: (item as any).inventory_uoms?.abbreviation ?? (item as any).inventory_uoms?.name ?? null,
    },
    stage,
    total,
    records,
  })
}
