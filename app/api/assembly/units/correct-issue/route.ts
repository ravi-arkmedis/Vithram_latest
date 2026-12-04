import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@/lib/supabase/server'
import {createClient as createServiceClient} from '@supabase/supabase-js'
export async function GET(req:NextRequest){
 const client=await createClient()
 const {data:{user}}=await client.auth.getUser()
 if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
 const svc=createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const confirmationId=req.nextUrl.searchParams.get('confirmation_id')
 const bomLineNo=req.nextUrl.searchParams.get('bom_line_no')
 if(confirmationId || bomLineNo){
   if(!confirmationId || !bomLineNo)return NextResponse.json({error:'Both confirmation and BOM line are required.'},{status:400})
   const {data:rows,error:rowsError}=await svc.from('oc_assembly_source_issues')
     .select('id,assembly_order_id,quantity,correction_version,actor_id,created_at')
     .eq('confirmation_id',confirmationId).eq('bom_line_no',bomLineNo)
     .order('created_at',{ascending:false})
   if(rowsError)return NextResponse.json({error:rowsError.message},{status:503})
   const unitIds=[...new Set((rows||[]).map((r:any)=>r.assembly_order_id))]
   const {data:units,error:unitsError}=unitIds.length
     ?await svc.from('assembly_orders').select('id,asm_number,status').in('id',unitIds)
     :{data:[],error:null}
   if(unitsError)return NextResponse.json({error:unitsError.message},{status:503})
   const byId=new Map((units||[]).map((x:any)=>[x.id,x]))
   return NextResponse.json({issues:(rows||[]).filter((r:any)=>{
     const u:any=byId.get(r.assembly_order_id)
     return u && !['Completed','Cancelled','Canceled','Rejected'].includes(u.status)
   }).map((r:any)=>({...r,assembly_number:(byId.get(r.assembly_order_id) as any)?.asm_number}))})
 }
 const id=req.nextUrl.searchParams.get('source_issue_id')
 if(!id)return NextResponse.json({error:'Saved issue ID required'},{status:400})
 const {data:issue,error:issueError}=await svc.from('oc_assembly_source_issues').select('*').eq('id',id).maybeSingle()
 if(issueError||!issue)return NextResponse.json({error:'Saved OC source issue not found.'},{status:404})
 const [{data:unit,error:unitError},{data:allSources,error:sourcesError},{data:effective,error:effectiveError},{data:corrections,error:correctionError}]=await Promise.all([
  svc.from('assembly_orders').select('id,asm_number,status').eq('id',issue.assembly_order_id).maybeSingle(),
  svc.from('oc_component_source_reservations').select('id,stock_source_id,reserved_qty,issued_qty,inventory_stock_sources(grn_number,heat_no,receipt_date,supplier_name,store_location)').eq('confirmation_id',issue.confirmation_id).eq('bom_line_no',issue.bom_line_no),
  svc.from('oc_assembly_effective_sources').select('reservation_id,quantity').eq('source_issue_id',issue.id),
  svc.from('oc_assembly_issue_corrections').select('id,reason,actor_id,created_at,old_sources,new_sources,current_stock_delta').eq('source_issue_id',issue.id).order('created_at',{ascending:true})
 ])
 if(unitError||sourcesError||effectiveError||correctionError)return NextResponse.json({error:'Could not verify source issue and its saved reservations.'},{status:503})
 if(!unit)return NextResponse.json({error:'Assembly unit missing'},{status:404})
 const sourceIds=(allSources||[]).map((s:any)=>s.stock_source_id)
 const {data:sourceKinds,error:sourceKindsError}=sourceIds.length
  ?await svc.from('inventory_stock_sources').select('id,opening_stock_txn_id').in('id',sourceIds)
  :{data:[],error:null}
 if(sourceKindsError)return NextResponse.json({error:sourceKindsError.message},{status:503})
 const openingBySource=new Map((sourceKinds||[]).map((s:any)=>[s.id,s.opening_stock_txn_id]))
 return NextResponse.json({issue,unit,sources:(allSources||[]).filter((s:any)=>(effective||[]).some((e:any)=>e.reservation_id===s.id)).map((s:any)=>({...s,
   source_reference:openingBySource.get(s.stock_source_id)?'Opening Stock':(s.inventory_stock_sources?.grn_number||'Source not traceable'),
   remaining_reserved_qty:Math.max(0,Number(s.reserved_qty)-Number(s.issued_qty))})),effective:effective||[],corrections:corrections||[]})
}
