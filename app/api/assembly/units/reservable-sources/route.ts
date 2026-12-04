import { NextRequest,NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
export async function GET(req:NextRequest){
 const client=await createClient()
 const {data:{user}}=await client.auth.getUser()
 if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
 const id=req.nextUrl.searchParams.get('confirmation_id'),line=req.nextUrl.searchParams.get('bom_line_no')
 if(!id||!line)return NextResponse.json({error:'Exact OC confirmation and BOM line required'},{status:400})
 const svc=createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const {data:c,error:e}=await svc.from('oc_bom_line_confirmations').select('component_snapshot').eq('id',id).maybeSingle()
 if(e||!c)return NextResponse.json({error:'Confirmed BOM not found'},{status:404})
 const matches=(Array.isArray(c.component_snapshot)?c.component_snapshot:[]).filter((x:any)=>String(x.pos_no??x.line_no??x.bom_line_no??'')===line)
 if(matches.length!==1||!matches[0].item_id)return NextResponse.json({error:'Saved component not unique'},{status:409})
 const itemId=matches[0].item_id
 const [{data:sources,error:se},{data:reservations,error:re}]=await Promise.all([
   svc.from('inventory_stock_source_balances').select('id,inventory_item_id,grn_number,receipt_date,supplier_name,heat_no,store_location,uom,eff_available_qty,link_gap').eq('inventory_item_id',itemId),
   svc.from('oc_component_source_reservations').select('stock_source_id,reserved_qty').eq('inventory_item_id',itemId)
 ])
 if(se||re)return NextResponse.json({error:se?.message||re?.message||'Inventory source balances unavailable'},{status:503})
 const taken=new Map<string,number>()
 for(const r of reservations||[])taken.set(r.stock_source_id,(taken.get(r.stock_source_id)||0)+Number(r.reserved_qty||0))
 const sourceIds=(sources||[]).map((s:any)=>s.id)
 const {data:openingSources,error:openingError}=sourceIds.length
   ?await svc.from('inventory_stock_sources').select('id,opening_stock_txn_id').in('id',sourceIds)
   :{data:[],error:null}
 if(openingError)return NextResponse.json({error:openingError.message},{status:503})
 const openingBySource=new Map((openingSources||[]).map((r:any)=>[r.id,r.opening_stock_txn_id]))
 const eligible=(sources||[]).map((s:any)=>({...s,
   source_kind:openingBySource.get(s.id)?'Opening Stock':'Posted GRN',
   source_reference:openingBySource.get(s.id)?`Opening Stock • ${String(openingBySource.get(s.id)).slice(0,8)}`:s.grn_number,
   remaining_free_qty:Math.max(0,Number(s.eff_available_qty||0)-(taken.get(s.id)||0))})).filter((s:any)=>s.remaining_free_qty>0 && !s.link_gap)
 return NextResponse.json({sources:eligible})
}
