// import { NextRequest, NextResponse } from 'next/server'
// import { createClient } from '@/lib/supabase/server'
// import { createClient as serviceClient } from '@supabase/supabase-js'

// export async function GET(request: NextRequest) {
//   const session = await createClient()
//   const { data: { user } } = await session.auth.getUser()
//   if (!user) return NextResponse.json({error:'Unauthorized'}, {status:401})
//   const service=serviceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
//   const id=new URL(request.url).searchParams.get('id')
//   const {data: units,error}=await service.from('oc_bom_unit_assemblies')
//     .select('id,confirmation_id,unit_number,assembly_order_id,assembly_orders(id,asm_number,status,component_name,component_code,created_at,oc_unit_completed_by,oc_unit_completed_at),oc_bom_line_confirmations(id,order_id,line_index,finished_item_id,bom_master_id,bom_rev_no,component_snapshot,orders(order_number,line_items))')
//     .order('created_at',{ascending:false})
//   if(error)return NextResponse.json({error:error.message},{status:500})
//   const mapped=[]
//   for(const x of units||[]){
//     const a:any=Array.isArray(x.assembly_orders)?x.assembly_orders[0]:x.assembly_orders
//     const c:any=Array.isArray(x.oc_bom_line_confirmations)?x.oc_bom_line_confirmations[0]:x.oc_bom_line_confirmations
//     const o:any=Array.isArray(c?.orders)?c.orders[0]:c?.orders
//     const l=o?.line_items?.[c?.line_index]||{}
//     mapped.push({id:x.assembly_order_id,asm_number:a?.asm_number||'',order_id:c?.order_id,oc_number:o?.order_number||'',line_no:Number(c?.line_index||0)+1,
//       product_code:c?.finished_item_id||'',product_name:l.productDescription||l.description||a?.component_name||c?.finished_item_id||'',
//       unit_number:x.unit_number,completed:a?.status==='Completed',bom_id:c?.bom_master_id,bom_rev:c?.bom_rev_no,
//       confirmation_id:c?.id,component_snapshot:c?.component_snapshot||[],status:a?.status,completed_by:a?.oc_unit_completed_by,completed_at:a?.oc_unit_completed_at})
//   }
//   if(!id)return NextResponse.json({units:mapped})
//   const unit=mapped.find(x=>x.id===id)
//   if(!unit)return NextResponse.json({error:'Saved OC-linked one-unit Assembly Order not found.'},{status:404})
//   const {data:issues, error:issueError}=await service.from('assembly_material_issues').select('*').eq('assembly_order_id',id).order('created_at',{ascending:true})
//   if(issueError)return NextResponse.json({error:issueError.message},{status:500})
//   const {data:sourceIssues,error:sourceError}=await service.from('oc_assembly_source_issues')
//     .select('id,issue_record_id,inventory_item_id,quantity,correction_version,stock_source_id,actor_id,created_at')
//     .eq('assembly_order_id',id)
//   if(sourceError)return NextResponse.json({error:sourceError.message},{status:503})
//   const sourceIds=(sourceIssues||[]).map((s:any)=>s.id)
//   const [{data:effectiveSources,error:effectiveError},{data:corrections,error:correctionError}]=await Promise.all([
//     sourceIds.length?service.from('oc_assembly_effective_sources').select('source_issue_id,reservation_id,quantity').in('source_issue_id',sourceIds):Promise.resolve({data:[],error:null}),
//     sourceIds.length?service.from('oc_assembly_issue_corrections').select('id,source_issue_id,old_sources,new_sources,reason,actor_id,created_at').in('source_issue_id',sourceIds).order('created_at',{ascending:true}):Promise.resolve({data:[],error:null})
//   ])
//   if(effectiveError||correctionError)return NextResponse.json({error:'Source correction records could not be verified.'},{status:503})
//   // Resolve the immutable stock source behind every saved issue. Never infer from store location or lot.
//   const correctionReservationIds=[...new Set((corrections||[]).flatMap((c:any)=>[...(c.old_sources||[]),...(c.new_sources||[])].map((e:any)=>e.reservation_id)).filter(Boolean))]
//   const {data:correctionReservations,error:correctionReservationError}=correctionReservationIds.length
//     ?await service.from('oc_component_source_reservations').select('id,stock_source_id').in('id',correctionReservationIds)
//     :{data:[],error:null}
//   if(correctionReservationError)return NextResponse.json({error:'Saved correction stock sources could not be verified.'},{status:503})
//   const correctionReservationSource=new Map((correctionReservations||[]).map((r:any)=>[r.id,r.stock_source_id]))
//   const stockIds=[...new Set([...(sourceIssues||[]).map((s:any)=>s.stock_source_id),...(correctionReservations||[]).map((r:any)=>r.stock_source_id)].filter(Boolean))]
//   const {data:stockSources,error:stockError}=stockIds.length
//     ?await service.from('inventory_stock_sources').select('id,grn_number,opening_stock_txn_id').in('id',stockIds)
//     :{data:[],error:null}
//   if(stockError)return NextResponse.json({error:'Saved stock sources could not be verified.'},{status:503})
//   const stockById=new Map((stockSources||[]).map((s:any)=>[s.id,s]))
//   const actorIds=[...new Set([unit.completed_by,...(issues||[]).map((i:any)=>i.issued_by),...(sourceIssues||[]).map((i:any)=>i.actor_id),...(corrections||[]).map((i:any)=>i.actor_id)].filter(Boolean))]
//   const {data:people,error:peopleError}=actorIds.length
//     ?await service.from('profiles').select('id,name').in('id',actorIds)
//     :{data:[],error:null}
//   if(peopleError)return NextResponse.json({error:'Saved user display names could not be read.'},{status:503})
//   const personName=new Map((people||[]).map((x:any)=>[x.id,x.name]))
//   (unit as any).completed_by_name=personName.get(unit.completed_by)||null
//   const sourceByRecord=new Map((sourceIssues||[]).map((s:any)=>[s.issue_record_id,s]))
//   const effectiveById=new Map<string,number>()
//   for(const e of effectiveSources||[]){effectiveById.set(e.source_issue_id,(effectiveById.get(e.source_issue_id)||0)+Number(e.quantity||0))}
//   const issueHistory=(issues||[]).map((x:any)=>{
//     const source:any=sourceByRecord.get(x.id)
//     return source?{...x,source_issue_id:source.id,correction_version:source.correction_version,
//       effective_qty:effectiveById.get(source.id)||0,source_verified:true,
//       stock_source_reference:stockById.get(source.stock_source_id)?.opening_stock_txn_id
//         ?'Opening Stock':stockById.get(source.stock_source_id)?.grn_number||null,
//       actor_name:personName.get(source.actor_id)||personName.get(x.issued_by)||null}:x
//   })
//   const rows=Array.isArray(unit.component_snapshot)?unit.component_snapshot:[]
//   const ids=rows.map((r:any)=>r.item_id).filter(Boolean)
//   const {data:items,error:itemError}=ids.length?await service.from('inventory_items').select('id,item_code,item_name,inventory_item_types(name),inventory_uoms(abbreviation)').in('id',ids):{data:[],error:null}
//   if(itemError)return NextResponse.json({error:itemError.message},{status:500})
//   const byId=new Map((items||[]).map((i:any)=>[i.id,i]))
//   const components=rows.flatMap((r:any,index:number)=>{
//     const item:any=byId.get(r.item_id)
//     const type:any=Array.isArray(item?.inventory_item_types)?item.inventory_item_types[0]:item?.inventory_item_types
//     if(String(type?.name||'').toLowerCase()==='packing material')return []
//     const uom:any=Array.isArray(item?.inventory_uoms)?item.inventory_uoms[0]:item?.inventory_uoms
//     const code=String(item?.item_code||r.item_code||'')
//     const required=Number(r.qty||0)
//     const issued=issueHistory.filter((i:any)=>i.component_code?.toUpperCase()===code.toUpperCase())
//       .reduce((s:number,i:any)=>s+(i.source_verified?Number(i.effective_qty||0):0),0)
//     return [{line_no:r.pos_no||r.line_no||index+1,code,name:item?.item_name||r.item_name||code,uom:uom?.abbreviation||r.uom||'',required,issued,remaining:Math.max(0,required-issued)}]
//   })
//   return NextResponse.json({unit,components,issues:issueHistory,sourceIssues:sourceIssues||[],effectiveSources:effectiveSources||[],corrections:(corrections||[]).map((c:any)=>{
//     const oldMap=new Map((c.old_sources||[]).map((e:any)=>[e.reservation_id,Number(e.qty||0)]))
//     const newMap=new Map((c.new_sources||[]).map((e:any)=>[e.reservation_id,Number(e.qty||0)]))
//     const sourceLabels=[...new Set([...oldMap.keys(),...newMap.keys()])].map((reservationId:any)=>{
//       const sourceId=correctionReservationSource.get(reservationId)
//       const source:any=stockById.get(sourceId)
//       return {source:source?.opening_stock_txn_id?'Opening Stock':source?.grn_number||'Source not traceable',
//         before:Number(oldMap.get(reservationId)||0),after:Number(newMap.get(reservationId)||0)}
//     })
//     return {...c,actor_name:personName.get(c.actor_id)||null,source_changes:sourceLabels}
//   })})
// }
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as serviceClient } from '@supabase/supabase-js'

export async function GET(request: NextRequest) {
  const session = await createClient()
  const { data: { user } } = await session.auth.getUser()
  if (!user) return NextResponse.json({error:'Unauthorized'}, {status:401})
  const service=serviceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const id=new URL(request.url).searchParams.get('id')
  const {data: units,error}=await service.from('oc_bom_unit_assemblies')
    .select('id,confirmation_id,unit_number,assembly_order_id,assembly_orders(id,asm_number,status,component_name,component_code,created_at,oc_unit_completed_by,oc_unit_completed_at),oc_bom_line_confirmations(id,order_id,line_index,finished_item_id,bom_master_id,bom_rev_no,component_snapshot,orders(order_number,line_items))')
    .order('created_at',{ascending:false})
  if(error)return NextResponse.json({error:error.message},{status:500})
  const mapped=[]
  for(const x of units||[]){
    const a:any=Array.isArray(x.assembly_orders)?x.assembly_orders[0]:x.assembly_orders
    const c:any=Array.isArray(x.oc_bom_line_confirmations)?x.oc_bom_line_confirmations[0]:x.oc_bom_line_confirmations
    const o:any=Array.isArray(c?.orders)?c.orders[0]:c?.orders
    const l=o?.line_items?.[c?.line_index]||{}
    mapped.push({id:x.assembly_order_id,asm_number:a?.asm_number||'',order_id:c?.order_id,oc_number:o?.order_number||'',line_no:Number(c?.line_index||0)+1,
      product_code:c?.finished_item_id||'',product_name:l.productDescription||l.description||a?.component_name||c?.finished_item_id||'',
      unit_number:x.unit_number,completed:a?.status==='Completed',bom_id:c?.bom_master_id,bom_rev:c?.bom_rev_no,
      confirmation_id:c?.id,component_snapshot:c?.component_snapshot||[],status:a?.status,completed_by:a?.oc_unit_completed_by,completed_at:a?.oc_unit_completed_at})
  }
  if(!id)return NextResponse.json({units:mapped})
  const unit=mapped.find(x=>x.id===id)
  if(!unit)return NextResponse.json({error:'Saved OC-linked one-unit Assembly Order not found.'},{status:404})
  const {data:issues, error:issueError}=await service.from('assembly_material_issues').select('*').eq('assembly_order_id',id).order('created_at',{ascending:true})
  if(issueError)return NextResponse.json({error:issueError.message},{status:500})
  const {data:sourceIssues,error:sourceError}=await service.from('oc_assembly_source_issues')
    .select('id,issue_record_id,inventory_item_id,quantity,correction_version,stock_source_id,actor_id,created_at')
    .eq('assembly_order_id',id)
  if(sourceError)return NextResponse.json({error:sourceError.message},{status:503})
  const sourceIds=(sourceIssues||[]).map((s:any)=>s.id)
  const [{data:effectiveSources,error:effectiveError},{data:corrections,error:correctionError}]=await Promise.all([
    sourceIds.length?service.from('oc_assembly_effective_sources').select('source_issue_id,reservation_id,quantity').in('source_issue_id',sourceIds):Promise.resolve({data:[],error:null}),
    sourceIds.length?service.from('oc_assembly_issue_corrections').select('id,source_issue_id,old_sources,new_sources,reason,actor_id,created_at').in('source_issue_id',sourceIds).order('created_at',{ascending:true}):Promise.resolve({data:[],error:null})
  ])
  if(effectiveError||correctionError)return NextResponse.json({error:'Source correction records could not be verified.'},{status:503})
  // Resolve the immutable stock source behind every saved issue. Never infer from store location or lot.
  const correctionReservationIds=[...new Set((corrections||[]).flatMap((c:any)=>[...(c.old_sources||[]),...(c.new_sources||[])].map((e:any)=>e.reservation_id)).filter(Boolean))]
  const {data:correctionReservations,error:correctionReservationError}=correctionReservationIds.length
    ?await service.from('oc_component_source_reservations').select('id,stock_source_id').in('id',correctionReservationIds)
    :{data:[],error:null}
  if(correctionReservationError)return NextResponse.json({error:'Saved correction stock sources could not be verified.'},{status:503})
  const correctionReservationSource=new Map((correctionReservations||[]).map((r:any)=>[r.id,r.stock_source_id]))
  const stockIds=[...new Set([...(sourceIssues||[]).map((s:any)=>s.stock_source_id),...(correctionReservations||[]).map((r:any)=>r.stock_source_id)].filter(Boolean))]
  const {data:stockSources,error:stockError}=stockIds.length
    ?await service.from('inventory_stock_sources').select('id,grn_number,opening_stock_txn_id').in('id',stockIds)
    :{data:[],error:null}
  if(stockError)return NextResponse.json({error:'Saved stock sources could not be verified.'},{status:503})
  const stockById=new Map((stockSources||[]).map((s:any)=>[s.id,s]))
  const actorIds=[...new Set([unit.completed_by,...(issues||[]).map((i:any)=>i.issued_by),...(sourceIssues||[]).map((i:any)=>i.actor_id),...(corrections||[]).map((i:any)=>i.actor_id)].filter(Boolean))]
  const {data:people,error:peopleError}=actorIds.length
    ?await service.from('profiles').select('id,name').in('id',actorIds)
    :{data:[],error:null}
  if(peopleError)return NextResponse.json({error:'Saved user display names could not be read.'},{status:503})
  const personName=new Map((people||[]).map((x:any)=>[x.id,x.name]));
  (unit as any).completed_by_name=personName.get(unit.completed_by)||null
  const sourceByRecord=new Map((sourceIssues||[]).map((s:any)=>[s.issue_record_id,s]))
  const effectiveById=new Map<string,number>()
  for(const e of effectiveSources||[]){effectiveById.set(e.source_issue_id,(effectiveById.get(e.source_issue_id)||0)+Number(e.quantity||0))}
  const issueHistory=(issues||[]).map((x:any)=>{
    const source:any=sourceByRecord.get(x.id)
    return source?{...x,source_issue_id:source.id,correction_version:source.correction_version,
      effective_qty:effectiveById.get(source.id)||0,source_verified:true,
      stock_source_reference:stockById.get(source.stock_source_id)?.opening_stock_txn_id
        ?'Opening Stock':stockById.get(source.stock_source_id)?.grn_number||null,
      actor_name:personName.get(source.actor_id)||personName.get(x.issued_by)||null}:x
  })
  const rows=Array.isArray(unit.component_snapshot)?unit.component_snapshot:[]
  const ids=rows.map((r:any)=>r.item_id).filter(Boolean)
  const {data:items,error:itemError}=ids.length?await service.from('inventory_items').select('id,item_code,item_name,inventory_item_types(name),inventory_uoms(abbreviation)').in('id',ids):{data:[],error:null}
  if(itemError)return NextResponse.json({error:itemError.message},{status:500})
  const byId=new Map((items||[]).map((i:any)=>[i.id,i]))
  const components=rows.flatMap((r:any,index:number)=>{
    const item:any=byId.get(r.item_id)
    const type:any=Array.isArray(item?.inventory_item_types)?item.inventory_item_types[0]:item?.inventory_item_types
    if(String(type?.name||'').toLowerCase()==='packing material')return []
    const uom:any=Array.isArray(item?.inventory_uoms)?item.inventory_uoms[0]:item?.inventory_uoms
    const code=String(item?.item_code||r.item_code||'')
    const required=Number(r.qty||0)
    const issued=issueHistory.filter((i:any)=>i.component_code?.toUpperCase()===code.toUpperCase())
      .reduce((s:number,i:any)=>s+(i.source_verified?Number(i.effective_qty||0):0),0)
    return [{line_no:r.pos_no||r.line_no||index+1,code,name:item?.item_name||r.item_name||code,uom:uom?.abbreviation||r.uom||'',required,issued,remaining:Math.max(0,required-issued)}]
  })
  return NextResponse.json({unit,components,issues:issueHistory,sourceIssues:sourceIssues||[],effectiveSources:effectiveSources||[],corrections:(corrections||[]).map((c:any)=>{
    const oldMap=new Map((c.old_sources||[]).map((e:any)=>[e.reservation_id,Number(e.qty||0)]))
    const newMap=new Map((c.new_sources||[]).map((e:any)=>[e.reservation_id,Number(e.qty||0)]))
    const sourceLabels=[...new Set([...oldMap.keys(),...newMap.keys()])].map((reservationId:any)=>{
      const sourceId=correctionReservationSource.get(reservationId)
      const source:any=stockById.get(sourceId)
      return {source:source?.opening_stock_txn_id?'Opening Stock':source?.grn_number||'Source not traceable',
        before:Number(oldMap.get(reservationId)||0),after:Number(newMap.get(reservationId)||0)}
    })
    return {...c,actor_name:personName.get(c.actor_id)||null,source_changes:sourceLabels}
  })})
}

