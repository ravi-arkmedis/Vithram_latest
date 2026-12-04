import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
export async function POST(req:NextRequest){
 const session=await createClient(); const {data:{user}}=await session.auth.getUser()
 if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
 const body=await req.json().catch(()=>({}))
 if(!body.order_id || !Number.isInteger(Number(body.line_index)) || !body.bom_id)
   return NextResponse.json({error:'Select an order line and a BOM revision.'},{status:400})
 const service=createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const {data,error}=await service.rpc('confirm_oc_line_bom_revision',{p_order_id:body.order_id,p_line_index:Number(body.line_index),p_bom_id:body.bom_id,p_user_id:user.id})
 if(error)return NextResponse.json({error:error.message,migration:error.code==='PGRST202'?'206':undefined},{status:400})
 return NextResponse.json({confirmation:data})
}
