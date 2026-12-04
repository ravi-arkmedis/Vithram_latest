import { NextRequest,NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as serviceClient } from '@supabase/supabase-js'
export async function POST(request:NextRequest){
  const session=await createClient()
  const {data:{user}}=await session.auth.getUser()
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
  const {assembly_order_id}=await request.json()
  const svc=serviceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const [{data:profile,error:pe},{data:access,error:ae}]=await Promise.all([
    svc.from('profiles').select('role,department').eq('id',user.id).maybeSingle(),
    svc.from('user_screen_access').select('screen_key').eq('user_id',user.id).eq('screen_key','/dashboard/assembly/assembly-orders').limit(1)
  ])
  if(pe||ae||!profile)return NextResponse.json({error:'Could not verify Assembly access'},{status:503})
  if(!['owner','production','assembly'].includes(String(profile.role||'').toLowerCase()) &&
    !['production','assembly'].includes(String(profile.department||'').toLowerCase()) && !access?.length)
    return NextResponse.json({error:'Permission required to Complete Assembly'},{status:403})
  if(!assembly_order_id)return NextResponse.json({error:'Assembly Order is required.'},{status:400})
  const {data,error}=await svc.rpc('complete_confirmed_unit_assembly',{p_assembly_order_id:assembly_order_id,p_user_id:user.id})
  if(error)return NextResponse.json({error:error.message},{status:409})
  return NextResponse.json({result:data})
}
