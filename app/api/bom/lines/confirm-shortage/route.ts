import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

/** Explicit, saved Planning decision. Never confirms a preview or moves stock. */
export async function POST(req: NextRequest) {
  const session = await createClient()
  const { data: { user } } = await session.auth.getUser()
  if (!user) return NextResponse.json({error:'Unauthorized'}, {status:401})
  const body = await req.json().catch(()=>({}))
  const confirmationId = String(body.confirmation_id||'')
  const lineNo = String(body.bom_line_no||'').trim()
  if (!/^[0-9a-f-]{36}$/i.test(confirmationId)||!lineNo)
    return NextResponse.json({error:'Select a confirmed OC BOM component.'},{status:400})
  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
  // Only Planning (or an explicitly authorized BOM Explosion user) may
  // confirm a purchasing/production instruction. A login alone is insufficient.
  const [{data:profile,error:profileError},{data:access,error:accessError}] = await Promise.all([
    service.from('profiles').select('role,department').eq('id',user.id).maybeSingle(),
    service.from('user_screen_access').select('screen_key').eq('user_id',user.id).eq('screen_key','/dashboard/bom-explosion').limit(1)
  ])
  if(profileError||accessError||!profile)
    return NextResponse.json({error:'Unable to verify Planning access.'},{status:503})
  const authorized = String(profile.role||'').toLowerCase()==='owner' ||
    String(profile.role||'').toLowerCase()==='planning' ||
    String(profile.department||'').trim().toLowerCase()==='planning' ||
    Boolean(access?.length)
  if(!authorized) return NextResponse.json({error:'Planning access required to confirm Customer Shortage.'},{status:403})
  const {data,error} = await service.rpc('confirm_oc_component_customer_shortage',{
    p_confirmation_id:confirmationId,p_bom_line_no:lineNo,p_user_id:user.id
  })
  if(error) return NextResponse.json({error:error.message},{status:409})
  return NextResponse.json({need:data})
}
