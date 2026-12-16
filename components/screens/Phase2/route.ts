import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { computeStockDisplay } from '@/lib/inventory/stock-display'
import { classifyMinMax } from '@/lib/min-max/alerts'
import { getReceivedByPo } from '@/lib/po-delivery'
import { loadWoExecutions, ACTIVE_WO_STATUSES } from '@/lib/wo-execution'

// All decisions are made against the authenticated user's session. The SQL RPC
// serializes concurrent decisions and validates the actual Inventory Item.
export async function GET() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({error:'Unauthorized'}, {status:401})
  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const [{data: needs, error}, {data: items, error: itemError}, {data: events, error: eventError}] = await Promise.all([
    client.from('min_max_stock_needs').select('*').order('created_at', {ascending:false}),
    service.from('inventory_items').select('id,current_stock,reserved_stock,available_stock,min_level,reorder_level,max_level,status'),
    client.from('min_max_stock_need_events').select('*').order('created_at', {ascending:false}).limit(300),
  ])
  if (error) return NextResponse.json({error:error.message}, {status:500})
  if (itemError) return NextResponse.json({error:itemError.message}, {status:500})
  if(eventError) return NextResponse.json({error:eventError.message}, {status:500})
  // Event actor_id is stored at the time of the decision. Resolve the exact
  // recorded actor; never attribute an old decision to the current viewer.
  const actorIds=[...new Set((events||[]).map((e:any)=>e.actor_id).filter(Boolean))]
  const {data:actors,error:actorError}=actorIds.length
    ?await service.from('profiles').select('id,name,email').in('id',actorIds)
    :{data:[],error:null}
  if(actorError)return NextResponse.json({error:'Planning decision users unavailable: '+actorError.message},{status:503})
  const actorNames=new Map((actors||[]).map((p:any)=>[p.id,String(p.name||p.email||'').trim()]))
  const attributedEvents=(events||[]).map((e:any)=>({...e,actor_name:actorNames.get(e.actor_id)||null}))
  // Released POs are linked only through their exact saved Stock Need claim, not by Item Code.
  const {data:claims,error:claimsError}=await service.from('purchase_order_source_claims')
   .select('po_id,stock_need_id,inventory_item_id,quantity,status,created_at').not('stock_need_id','is',null)
  if(claimsError)return NextResponse.json({error:'PO source claims could not be loaded: '+claimsError.message},{status:503})
  const poIds=[...new Set((claims||[]).map((c:any)=>c.po_id))]
  const {data:pos,error:poError}=poIds.length?await service.from('purchase_orders')
   .select('id,po_number,status,line_items').in('id',poIds):{data:[],error:null}
  if(poError)return NextResponse.json({error:poError.message},{status:503})
  let received=new Map<string,Record<string,number>>()
  try{received=await getReceivedByPo(service,poIds)}
  catch(e:any){return NextResponse.json({error:'PO/GRN progress unavailable: '+e.message},{status:503})}
  const byPo=new Map((pos||[]).map((x:any)=>[x.id,x]))
  const linkedOrders=(claims||[]).flatMap((c:any)=>{
    const po:any=byPo.get(c.po_id)
    if(!po)return []
    const line=(Array.isArray(po.line_items)?po.line_items:[]).find((l:any)=>l.stock_need_id===c.stock_need_id)
    if(!line)return []
    const accepted=Number(received.get(c.po_id)?.[String(line.item_code||'').trim().toLowerCase()]||0)
    const poQty=Number(line.po_qty||c.quantity)
    return [{stock_need_id:c.stock_need_id,po_id:c.po_id,po_number:po.po_number,
      po_status:po.status,claim_status:c.status,po_qty:poQty,total_received:accepted,
      remaining:Math.max(0,poQty-accepted),delivery_status:accepted<=0?'Not Received':accepted>=poQty?'Fully Received':'Partially Received'}]
  })
  const {data:woClaims,error:woClaimsErr}=await service.from('work_order_source_claims')
    .select('wo_id,stock_need_id,status').not('stock_need_id','is',null)
  if(woClaimsErr)return NextResponse.json({error:'WO Stock Need claims unavailable: '+woClaimsErr.message},{status:503})
  const woIds=[...new Set((woClaims||[]).map((x:any)=>x.wo_id))]
  const {data:wos,error:woErr}=woIds.length?await service.from('work_orders')
    .select('id,wo_number,work_order_qty,completed_qty,status,short_closed,closed_short_qty').in('id',woIds):{data:[],error:null}
  if(woErr)return NextResponse.json({error:'WO progress unavailable: '+woErr.message},{status:503})
  // Match the Work Orders list's JO/GRN/QC-derived execution status. The
  // list calls syncWoDerived (which can write to the WO); Min Max is strictly
  // read-only, so derive the same display value without calling that writer.
  let woExecutions: Awaited<ReturnType<typeof loadWoExecutions>>
  try {
    const candidates=(wos||[]).filter((w:any)=>!['draft','cancelled'].includes(String(w.status||'').trim().toLowerCase()))
    woExecutions=await loadWoExecutions(service,candidates)
  } catch (e:any) {
    return NextResponse.json({error:'Linked WO execution status unavailable: '+String(e?.message||e)},{status:503})
  }
  const woById=new Map((wos||[]).map((x:any)=>[x.id,x]))
  const linkedWorkOrders=(woClaims||[]).flatMap((c:any)=>{
    const wo:any=woById.get(c.wo_id)
    if(!wo)return []
    const ex=woExecutions.get(wo.id)
    const stored=String(wo.status||'')
    const statusKey=stored.trim().toLowerCase()
    let currentStatus=stored
    // Identical decision criteria to syncWoDerived, but no database update.
    if(ex?.applicable && !ex.short_closed && ACTIVE_WO_STATUSES.includes(statusKey)) {
      if(ex.complete)currentStatus='Completed'
      else if(statusKey==='released')currentStatus='In Process'
    }
    // Match the user-facing status label from Work Orders list.
    const displayStatus=['in process','qc inspection','work in progress'].includes(currentStatus.trim().toLowerCase())
      ?'Work in Progress':currentStatus
    const completed=ex?.applicable ? ex.completed_qty : Number(wo.completed_qty||0)
    const quantity=Number(wo.work_order_qty||0)
    return [{stock_need_id:c.stock_need_id,wo_id:c.wo_id,wo_number:wo.wo_number,claim_status:c.status,
      wo_status:displayStatus,wo_qty:quantity,completed,
      balance:Math.max(0,Number((quantity-completed).toFixed(3)))}]
  })
  const activeItems=(items ?? []).filter(x => String(x.status).toLowerCase()==='active')
  const activeCount=activeItems.filter(x => {
    const available=computeStockDisplay(x).available
    return available!==null && classifyMinMax({...x,available_stock:available})!=='no_alert'
  }).length
  return NextResponse.json({needs:needs ?? [],events:attributedEvents,activeCount,linkedOrders,linkedWorkOrders})
}
export async function POST(req: NextRequest) {
  const client=await createClient()
  const {data:{user}}=await client.auth.getUser()
  if (!user) return NextResponse.json({error:'Unauthorized'}, {status:401})
  const body=await req.json().catch(()=>null)
  if (!body || !['confirm','no_additional','correct'].includes(body.action) || typeof body.itemId!=='string')
    return NextResponse.json({error:'Invalid request'}, {status:400})
  const {data,error}=await client.rpc('min_max_save_planning_decision',{
    p_item_id:body.itemId,
    p_action:body.action,
    p_quantity:body.quantity ?? null,
    p_reason:body.reason ?? null,
  })
  if(error) return NextResponse.json({error:error.message},{status:400})
  return NextResponse.json({result:data})
}
