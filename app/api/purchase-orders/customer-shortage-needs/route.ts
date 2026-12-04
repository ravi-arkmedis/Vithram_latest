import { createClient } from '@/lib/supabase/server'
import { getPoServiceClient } from '@/lib/purchase-orders'
import { NextRequest, NextResponse } from 'next/server'

// Only saved Planning-confirmed needs are eligible. Never synthesize these from a BOM preview.
export async function GET(req: NextRequest) {
  const session = await createClient()
  const { data: { user } } = await session.auth.getUser()
  if (!user) return NextResponse.json({error:'Unauthorized'},{status:401})
  const orderId = new URL(req.url).searchParams.get('order_id')
  if (!orderId) return NextResponse.json({error:'Select a Customer Order.'},{status:400})
  const db = getPoServiceClient()
  const { data, error } = await db.from('oc_customer_shortage_needs')
    .select('id,order_id,confirmation_id,oc_line_index,bom_line_no,inventory_item_id,item_code,item_name,uom,qty_to_order')
    .eq('order_id',orderId).eq('planning_confirmed',true).eq('preferred_method','Purchase').gt('qty_to_order',0)
    .order('oc_line_index').order('bom_line_no')
  if (error) return NextResponse.json({error:error.message},{status:503})
  // Filter out needs already claimed by a released PO. Drafts never claim coverage.
  const {data:released,error:releaseError} = await db.from('purchase_orders')
    .select('selected_shortage_need_ids').in('status',['Released','Partially Received','Received'])
    .eq('source_type','Customer Shortage')
  if (releaseError) return NextResponse.json({error:releaseError.message},{status:503})
  const {data:woClaims,error:woClaimError}=await db.from('work_order_source_claims')
    .select('shortage_need_id').eq('status','Released').not('shortage_need_id','is',null)
  if(woClaimError)return NextResponse.json({error:woClaimError.message},{status:503})
  const claimed = new Set<string>([
    ...(released || []).flatMap((p:any)=>Array.isArray(p.selected_shortage_need_ids)?p.selected_shortage_need_ids:[]),
    ...(woClaims||[]).map((w:any)=>w.shortage_need_id)
  ])
  const {data:cancelled,error:cancelError}=await db.from('source_linked_order_cancellation_events')
    .select('source_need_id,received_or_completed_quantity').eq('order_kind','PO').eq('source_type','Customer Shortage')
  if(cancelError)return NextResponse.json({error:cancelError.message},{status:503})
  const receivedByNeed=new Map<string,number>()
  for(const e of cancelled||[])receivedByNeed.set(e.source_need_id,(receivedByNeed.get(e.source_need_id)||0)+Number(e.received_or_completed_quantity||0))
  const eligible=(data || []).filter(n=>!claimed.has(n.id) && Number(n.qty_to_order)-Number(receivedByNeed.get(n.id)||0)>0)
  const ids=[...new Set(eligible.map(n=>n.inventory_item_id))]
  const {data:items,error:itemError}=ids.length?await db.from('inventory_items').select('id,status,item_code,item_name,current_stock,hsn_code,cgst_rate,sgst_rate,igst_rate,inventory_item_types(name),inventory_uoms(abbreviation)').in('id',ids):{data:[],error:null}
  if(itemError)return NextResponse.json({error:itemError.message},{status:503})
  const byId=new Map((items||[]).map((x:any)=>[x.id,x]))
  return NextResponse.json({needs:eligible.filter(n=>String((byId.get(n.inventory_item_id) as any)?.status||'').toLowerCase()==='active').map(n=>{
    const i:any=byId.get(n.inventory_item_id)||{}
    const t:any=Array.isArray(i.inventory_item_types)?i.inventory_item_types[0]:i.inventory_item_types
    return {...n,qty_to_order:Math.max(0,Number(n.qty_to_order)-Number(receivedByNeed.get(n.id)||0)),item_category:t?.name||'',hsn_code:i.hsn_code||'',current_stock:Number(i.current_stock||0),
     gst_pct:Number(i.igst_rate??(Number(i.cgst_rate||0)+Number(i.sgst_rate||0)))}
  })})
}
