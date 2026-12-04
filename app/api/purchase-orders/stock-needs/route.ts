import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getPoServiceClient } from '@/lib/purchase-orders'

export async function GET() {
 const supabase=await createClient()
 const {data:{user}}=await supabase.auth.getUser()
 if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
 const db=getPoServiceClient()
 const {data:needs,error}=await db.from('min_max_stock_needs')
  .select('id,stock_need_no,item_id,uom,preferred_method,required_quantity,status,inventory_items(id,item_code,item_name,status,current_stock,hsn_code,cgst_rate,sgst_rate,igst_rate,inventory_item_types(name))')
  .eq('status','Awaiting order').gt('required_quantity',0).order('created_at',{ascending:false})
 if(error)return NextResponse.json({error:error.message},{status:503})
 const {data:cancelled,error:cancelError}=await db.from('source_linked_order_cancellation_events')
  .select('source_need_id,received_or_completed_quantity').eq('order_kind','PO').eq('source_type','Stock Replenishment')
 if(cancelError)return NextResponse.json({error:cancelError.message},{status:503})
 const receivedByNeed=new Map<string,number>()
 for(const e of cancelled||[])receivedByNeed.set(e.source_need_id,(receivedByNeed.get(e.source_need_id)||0)+Number(e.received_or_completed_quantity||0))
 const eligible=(needs||[]).flatMap((n:any)=>{
  const item:any=Array.isArray(n.inventory_items)?n.inventory_items[0]:n.inventory_items
  if(String(n.preferred_method).trim().toLowerCase()!=='purchase'||String(item?.status).toLowerCase()!=='active')return []
  const remaining=Math.max(0,Number(n.required_quantity)-Number(receivedByNeed.get(n.id)||0))
  if(remaining<=0)return []
  const t:any=Array.isArray(item.inventory_item_types)?item.inventory_item_types[0]:item.inventory_item_types
  return [{id:n.id,stock_need_no:n.stock_need_no,item_id:n.item_id,item_code:item.item_code,item_name:item.item_name,
   item_category:t?.name||'',hsn_code:item.hsn_code||'',uom:n.uom,qty_to_order:remaining,
   current_stock:Number(item.current_stock||0),gst_pct:Number(item.igst_rate??(Number(item.cgst_rate||0)+Number(item.sgst_rate||0)))}]
 })
 return NextResponse.json({needs:eligible})
}
