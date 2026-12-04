import {NextResponse} from 'next/server'
import {flashSession,flashEligibleUsers} from '@/lib/flash-reports/server'
export async function GET(){
 const {user,service,error}=await flashSession();if(error||!user||!service)return error!
 const {data,error:e}=await service.from('flash_reports').select('*').order('created_at',{ascending:false})
 return e?NextResponse.json({error:e.message},{status:500}):NextResponse.json({reports:data})
}
export async function POST(request:Request){
 const {user,service,profile,error}=await flashSession();if(error||!user||!service||!profile)return error!
 let b:any;try{b=await request.json()}catch{return NextResponse.json({error:'Invalid JSON'},{status:400})}
 if(!String(b.part_name||'').trim()&&!String(b.issue_details||'').trim())return NextResponse.json({error:'Part Name or Issue Details required'},{status:400})
 let eligible;try{eligible=await flashEligibleUsers(service)}catch{return NextResponse.json({error:'Unable to verify users'},{status:503})}
 if(!eligible.some(u=>u.id===b.coordinator_id))return NextResponse.json({error:'Select a coordinator with Flash access'},{status:400})
 if(b.related_job_order_id){const {data:jo,error:je}=await service.from('job_orders').select('id').eq('id',b.related_job_order_id).maybeSingle();if(je||!jo)return NextResponse.json({error:'Invalid Job Order'},{status:400})}
 const fields=['part_name','part_no_rev_no','supplier_name','defect_qty_lot_qty','product_group','dc_number_ref_number','issue_details','remarks']
 const payload:Record<string,unknown>={created_by:user.id,request_by:profile.name||profile.email,approved_by:null,coordinator_id:b.coordinator_id,related_job_order_id:b.related_job_order_id||null,status:'Open',review_state:'Draft',report_date:/^\d{4}-\d{2}-\d{2}$/.test(b.report_date)?b.report_date:new Date().toISOString().slice(0,10)}
 for(const key of fields)payload[key]=String(b[key]||'').trim()||null
 // FR number is allocated by a BEFORE INSERT trigger under a transaction lock.
 const {data:report,error:re}=await service.from('flash_reports').insert(payload).select('*').single()
 if(re)return NextResponse.json({error:re.message},{status:500})
 return NextResponse.json({report},{status:201})
}
