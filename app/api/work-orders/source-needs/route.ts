import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@/lib/supabase/server'
import {createClient as createServiceClient} from '@supabase/supabase-js'
export async function GET(req:NextRequest){
 const client=await createClient();const {data:{user}}=await client.auth.getUser()
 if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
 const db=createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const type=req.nextUrl.searchParams.get('source_type'),oc=req.nextUrl.searchParams.get('order_id')
 if(type!=='Stock Order'&&type!=='Customer Shortage')return NextResponse.json({error:'Select a linked source type.'},{status:400})
 const methods=['Production — In-House','Production — Outsourced']
 const source=type==='Stock Order'
   ? await db.from('min_max_stock_needs').select('id,stock_need_no,item_id,uom,preferred_method,required_quantity,status')
       .eq('status','Awaiting order').in('preferred_method',methods).gt('required_quantity',0).order('created_at',{ascending:false})
   : oc?await db.from('oc_customer_shortage_needs')
       .select('id,order_id,oc_line_index,confirmation_id,bom_line_no,inventory_item_id,item_code,item_name,uom,preferred_method,qty_to_order')
       .eq('order_id',oc).eq('planning_confirmed',true).in('preferred_method',methods).gt('qty_to_order',0)
     :{data:[],error:null}
 if(source.error)return NextResponse.json({error:source.error.message},{status:503})
 const poClaims=await db.from('purchase_order_source_claims').select('shortage_need_id,stock_need_id').eq('status','Released')
 const woClaims=await db.from('work_order_source_claims').select('shortage_need_id,stock_need_id').eq('status','Released')
 if(poClaims.error||woClaims.error)return NextResponse.json({error:'Active source claims unavailable'},{status:503})
 const claimed=new Set([...(poClaims.data||[]),...(woClaims.data||[])].map((x:any)=>type==='Stock Order'?x.stock_need_id:x.shortage_need_id).filter(Boolean))
 const rows=(source.data||[]).filter((x:any)=>!claimed.has(x.id))
 const ids=[...new Set(rows.map((x:any)=>type==='Stock Order'?x.item_id:x.inventory_item_id))]
 const {data:items,error:itemErr}=ids.length?await db.from('inventory_items')
   .select('id,status,item_code,item_name,inventory_item_types(name),inventory_uoms(abbreviation),qc_required,current_stock,reserved_stock')
   .in('id',ids):{data:[],error:null}
 if(itemErr)return NextResponse.json({error:itemErr.message},{status:503})
 const byItem=new Map((items||[]).map((x:any)=>[x.id,x]))
 return NextResponse.json({needs:rows.flatMap((r:any)=>{
  const item:any=byItem.get(type==='Stock Order'?r.item_id:r.inventory_item_id)
  if(!item||String(item.status||'').toLowerCase()!=='active')return []
  const t:any=Array.isArray(item.inventory_item_types)?item.inventory_item_types[0]:item.inventory_item_types
  const u:any=Array.isArray(item.inventory_uoms)?item.inventory_uoms[0]:item.inventory_uoms
  return [{id:r.id,source_type:type,stock_need_no:r.stock_need_no||'',order_id:r.order_id||'',
   line_no:r.oc_line_index===undefined?null:r.oc_line_index+1,bom_line_no:r.bom_line_no||'',
   inventory_item_id:item.id,item_code:item.item_code,item_name:item.item_name,
   category:t?.name||'',uom:r.uom||u?.abbreviation||'',qc_required:item.qc_required,
   current_stock:Number(item.current_stock||0),reserved_stock:Number(item.reserved_stock||0),
   qty_to_order:Number(type==='Stock Order'?r.required_quantity:r.qty_to_order)}]
 })})
}
