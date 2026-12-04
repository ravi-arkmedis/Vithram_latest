import {NextResponse} from 'next/server'
import {flashSession} from '@/lib/flash-reports/server'
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {user,service,error}=await flashSession();if(error||!user||!service)return error!
 const id=(await params).id
 const {data:report,error:re}=await service.from('flash_reports').select('*').eq('id',id).maybeSingle()
 if(re||!report)return NextResponse.json({error:'Flash not found'},{status:404})
 const [{data:actions,error:ae},{data:events,error:ee},{data:reviewPoints,error:rpe},{data:coreMembers,error:cme},{data:approvals,error:ape}]=await Promise.all([
  service.from('flash_report_actions').select('*').eq('report_id',id).order('created_at'),
  service.from('flash_report_events').select('*').eq('report_id',id).order('created_at'),
  service.from('flash_review_points').select('*').eq('report_id',id).order('point_no'),
  service.from('flash_core_team_members').select('seat,user_id').order('seat'),
  service.from('flash_core_approvals').select('*').eq('report_id',id).order('decided_at'),
 ])
 if(ae||ee||rpe||cme||ape)return NextResponse.json({error:ae?.message||ee?.message||rpe?.message||cme?.message||ape?.message},{status:500})
 const ids=Array.from(new Set([report.created_by,report.coordinator_id,report.approver_id,...(actions||[]).flatMap(a=>[a.assigned_to,a.reported_by,a.confirmed_by]),...(events||[]).map(e=>e.actor_id),...(coreMembers||[]).map(m=>m.user_id)].filter(Boolean)))
 const {data:people,error:pe}=ids.length?await service.from('profiles').select('id,name,email').in('id',ids):{data:[],error:null}
 if(pe)return NextResponse.json({error:pe.message},{status:500})
 const names=Object.fromEntries((people||[]).map(p=>[p.id,p.name||p.email]))
 let jobOrder:any=null
 if(report.related_job_order_id){
  const {data:jo,error:je}=await service.from('job_orders').select('id,jo_number,component_name,operation_name,vendor_name,work_order_id,work_orders(wo_number)').eq('id',report.related_job_order_id).maybeSingle()
  if(je)return NextResponse.json({error:je.message},{status:500})
  jobOrder=jo
 }
 return NextResponse.json({report,actions,events,names,jobOrder,reviewPoints,coreMembers,approvals})
}
