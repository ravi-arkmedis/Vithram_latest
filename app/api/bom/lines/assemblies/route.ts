import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
export async function POST(req:NextRequest){
 const session=await createClient(); const {data:{user}}=await session.auth.getUser()
 if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
 const body=await req.json().catch(()=>({}))
 if(!body.confirmation_id)return NextResponse.json({error:'Confirm BOM revision first.'},{status:400})
 const service=createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const {data,error}=await service.rpc('create_oc_line_unit_assembly_orders',{p_confirmation_id:body.confirmation_id,p_user_id:user.id})
 if(error)return NextResponse.json({error:error.message,migration:error.code==='PGRST202'?'206':undefined},{status:400})
 return NextResponse.json({units:data})
}
