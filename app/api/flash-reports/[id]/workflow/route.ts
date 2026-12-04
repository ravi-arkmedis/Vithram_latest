import {NextResponse} from 'next/server'
import {flashSession,approvedUser,flashEligibleUsers} from '@/lib/flash-reports/server'
const actions=new Set(['add_action','report_done','confirm_action','request_approval','send_back','approve_close'])
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
 const {user,service,error}=await flashSession();if(error||!user||!service)return error!
 let b:any;try{b=await request.json()}catch{return NextResponse.json({error:'Invalid JSON'},{status:400})}
 if(!actions.has(b.action))return NextResponse.json({error:'Unknown workflow action'},{status:400})
 const id=(await params).id
 const {data:report,error:re}=await service.from('flash_reports').select('id,created_by,coordinator_id,status').eq('id',id).maybeSingle()
 if(re||!report)return NextResponse.json({error:'Flash not found'},{status:404})
 // Membership is enforced again inside the transactional database function.
 if(['approve_close','send_back'].includes(b.action)&&!(await approvedUser(service,user.id)))return NextResponse.json({error:'Flash approval access required'},{status:403})
 if(b.action==='request_approval'&&(!b.user_id||!(await approvedUser(service,b.user_id))))return NextResponse.json({error:'Select an account with explicit Flash approval access'},{status:400})
 if(b.action==='add_action'){
  try{if(!(await flashEligibleUsers(service)).some(p=>p.id===b.user_id))return NextResponse.json({error:'Assignee requires Flash access'},{status:400})}
  catch{return NextResponse.json({error:'Could not verify assignee'},{status:503})}
 }
 const {data,error:we}=await service.rpc('flash_workflow_change',{
  p_report:id,p_actor:user.id,p_action:b.action,p_action_id:b.action_id||null,p_user:b.user_id||null,p_department:b.department||null,p_detail:b.detail||null,
 })
 if(we)return NextResponse.json({error:we.message},{status:400})
 return NextResponse.json({result:data})
}
