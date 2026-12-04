import {NextResponse} from 'next/server'
import {flashSession} from '@/lib/flash-reports/server'
export async function GET(){
 const {user,service,error}=await flashSession();if(error||!user||!service)return error!
 const {data,error:ne}=await service.from('flash_report_notifications').select('id,report_id,action_id,message,read_at,created_at,event_type').eq('recipient_id',user.id).order('created_at',{ascending:false}).limit(50)
 return ne?NextResponse.json({error:ne.message},{status:500}):NextResponse.json({notifications:data||[]})
}
export async function PATCH(request:Request){
 const {user,service,error}=await flashSession();if(error||!user||!service)return error!
 let body:any;try{body=await request.json()}catch{return NextResponse.json({error:'Invalid JSON'},{status:400})}
 if(!body.id)return NextResponse.json({error:'Notification id required'},{status:400})
 const {error:ne}=await service.from('flash_report_notifications').update({read_at:new Date().toISOString()}).eq('id',body.id).eq('recipient_id',user.id)
 return ne?NextResponse.json({error:ne.message},{status:500}):NextResponse.json({ok:true})
}
