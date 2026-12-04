import {NextResponse} from 'next/server'
import {flashSession,flashEligibleUsers,FLASH_APPROVAL} from '@/lib/flash-reports/server'
export async function GET(){
 const {user,service,error}=await flashSession();if(error||!user||!service)return error!
 try{
  const users=await flashEligibleUsers(service)
  const [{data:grants,error:ge},{data:jobs,error:je}]=await Promise.all([
   service.from('user_screen_access').select('user_id').eq('screen_key',FLASH_APPROVAL),
   service.from('job_orders').select('id,jo_number,component_name,operation_name,vendor_name,work_order_id,work_orders(wo_number)').order('created_at',{ascending:false}).limit(1000),
  ])
  if(ge||je)return NextResponse.json({error:ge?.message||je?.message},{status:500})
  const approved=new Set((grants??[]).map(g=>g.user_id))
  return NextResponse.json({users:users.map(u=>({...u,canApprove:approved.has(u.id)})),jobs:jobs||[],me:user.id})
 }catch{return NextResponse.json({error:'Unable to load options'},{status:503})}
}
