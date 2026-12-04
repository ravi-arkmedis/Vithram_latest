import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

/** Never trust actor IDs or stock values supplied by the browser. */
export async function POST(request:NextRequest) {
  const client=await createClient()
  const {data:{user}}=await client.auth.getUser()
  if (!user) return NextResponse.json({error:'Unauthorized'},{status:401})
  const service=createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const {data:profile,error:profileError}=await service.from('profiles').select('role,department').eq('id',user.id).maybeSingle()
  const {data:access,error:accessError}=await service.from('user_screen_access').select('screen_key').eq('user_id',user.id).eq('screen_key','/dashboard/bom-explosion').limit(1)
  if(profileError||accessError||!profile)return NextResponse.json({error:'Unable to verify stock operation access'},{status:503})
  const role=String(profile.role||'').toLowerCase(),department=String(profile.department||'').toLowerCase()
  if(!['owner','stores','planning'].includes(role) && !['stores','planning'].includes(department) && !access?.length)
    return NextResponse.json({error:'Permission required to manage OC component stock'},{status:403})
  const body=await request.json().catch(()=>({}))
  const op=String(body.operation||'')
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if(op==='reserve'){
    if(!uuid.test(body.confirmation_id||'')||!uuid.test(body.stock_source_id||'')||!String(body.bom_line_no||'').trim()||!Number.isFinite(Number(body.qty))||Number(body.qty)<=0)
      return NextResponse.json({error:'Select a confirmed BOM line, stock source and positive quantity.'},{status:400})
    const {data,error}=await service.rpc('reserve_oc_component_source',{
      p_confirmation_id:body.confirmation_id,p_bom_line_no:String(body.bom_line_no),p_stock_source_id:body.stock_source_id,p_qty:Number(body.qty),p_actor:user.id})
    return error?NextResponse.json({error:error.message},{status:409}):NextResponse.json({result:data})
  }
  if(op==='reserve-batch'){
    const allocations=body.allocations
    if(!uuid.test(body.confirmation_id||'')||!String(body.bom_line_no||'').trim()||!Array.isArray(allocations)||!allocations.length||
       allocations.some((a:any)=>!uuid.test(a.stock_source_id||'')||!Number.isFinite(Number(a.qty))||Number(a.qty)<=0))
      return NextResponse.json({error:'Choose valid posted sources and positive quantities.'},{status:400})
    const {data,error}=await service.rpc('reserve_oc_component_sources_batch',{
      p_confirmation_id:body.confirmation_id,p_bom_line_no:String(body.bom_line_no),
      p_allocations:allocations,p_actor:user.id})
    return error?NextResponse.json({error:error.message},{status:409}):NextResponse.json({result:data})
  }
  if(op==='issue'){
    if(!uuid.test(body.assembly_order_id||'')||!uuid.test(body.request_key||'')||!String(body.bom_line_no||'').trim()||!Array.isArray(body.allocations))
      return NextResponse.json({error:'Select the exact saved Assembly Order, BOM line and reserved sources.'},{status:400})
    if(!body.allocations.length||body.allocations.some((a:any)=>!uuid.test(a.reservation_id||'')||!Number.isFinite(Number(a.qty))||Number(a.qty)<=0))
      return NextResponse.json({error:'Enter positive issue quantities against eligible saved reservations.'},{status:400})
    const {data,error}=await service.rpc('issue_oc_component_to_unit',{
      p_assembly_order_id:body.assembly_order_id,p_bom_line_no:String(body.bom_line_no),p_allocations:body.allocations,p_request_key:body.request_key,p_actor:user.id})
    return error?NextResponse.json({error:error.message},{status:409}):NextResponse.json({result:data})
  }
  if(op==='correct'){
    const qtySources=body.sources
    if(!uuid.test(body.source_issue_id||'')||!uuid.test(body.request_key||'')||
      !Number.isInteger(body.expected_version)||!String(body.reason||'').trim()||!Array.isArray(qtySources) ||
      qtySources.some((a:any)=>!uuid.test(a.reservation_id||'')||!Number.isFinite(Number(a.qty))||Number(a.qty)<0))
      return NextResponse.json({error:'Select an original saved source issue, valid actual sources, expected version and a correction reason.'},{status:400})
    const {data,error}=await service.rpc('correct_oc_assembly_source_issue',{
      p_source_issue_id:body.source_issue_id,p_sources:qtySources,p_reason:String(body.reason).trim(),
      p_request_key:body.request_key,p_actor:user.id,p_expected_version:body.expected_version})
    return error?NextResponse.json({error:error.message},{status:409}):NextResponse.json({result:data})
  }
  return NextResponse.json({error:'Unknown stock transaction'},{status:400})
}
