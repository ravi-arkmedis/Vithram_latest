import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as serviceClient } from '@supabase/supabase-js'
export async function POST(req: Request) {
  const auth=await createClient()
  const {data:{user}}=await auth.auth.getUser()
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
  try {
    const body=await req.json()
    if(!body.reportId||!['Passed','Failed'].includes(body.result))return NextResponse.json({error:'Select a saved report and Passed or Failed.'},{status:400})
    const db=serviceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const {data,error}=await db.rpc('complete_product_unit_test',{p_report_id:body.reportId,p_result:body.result,p_user_id:user.id})
    if(error)return NextResponse.json({error:error.message},{status:400})
    return NextResponse.json({report:data})
  }catch{return NextResponse.json({error:'Invalid request.'},{status:400})}
}
