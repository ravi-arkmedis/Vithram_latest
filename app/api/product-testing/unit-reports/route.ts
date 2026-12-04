import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as serviceClient } from '@supabase/supabase-js'

function db() { return serviceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!) }
export async function GET(req: NextRequest) {
  const auth=await createClient()
  const {data:{user}}=await auth.auth.getUser()
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
  const unitId=req.nextUrl.searchParams.get('assemblyOrderId')
  if(!unitId)return NextResponse.json({error:'Assembly Order is required.'},{status:400})
  // A saved unit link is mandatory; do not expose records by guessed pump serials.
  const {data:unit,error:uErr}=await db().from('oc_bom_unit_assemblies').select('assembly_order_id').eq('assembly_order_id',unitId).maybeSingle()
  if(uErr)return NextResponse.json({error:uErr.message},{status:500})
  if(!unit)return NextResponse.json({error:'Unknown OC-linked unit.'},{status:404})
  const {data,error}=await db().from('product_unit_test_reports').select('*').eq('assembly_order_id',unitId).order('created_at',{ascending:true})
  if(error)return NextResponse.json({error:error.message},{status:500})
  const reports=data||[]
  const eligible=['flow','hydro'].every(kind=>reports.some(r=>r.test_kind===kind && r.result==='Passed' && !!r.completed_at))
  return NextResponse.json({reports,eligibleForNextProcess:eligible})
}
export async function POST(req: NextRequest) {
  const auth=await createClient()
  const {data:{user}}=await auth.auth.getUser()
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
  try {
    const body=await req.json()
    if(!body.assemblyOrderId || !['flow','hydro'].includes(body.testKind))return NextResponse.json({error:'Select a completed unit and test type.'},{status:400})
    const fields=body.fields
    const readings=body.readings
    if(!fields || typeof fields!=='object' || Array.isArray(fields) || !Array.isArray(readings) || readings.length>500 || readings.some((r:unknown)=>!r||typeof r!=='object'||Array.isArray(r)))return NextResponse.json({error:'Invalid test report values.'},{status:400})
    const {data,error}=await db().rpc('save_product_unit_test',{p_unit_id:body.assemblyOrderId,p_kind:body.testKind,p_fields:fields,p_readings:readings,p_user_id:user.id})
    if(error)return NextResponse.json({error:error.message},{status:400})
    return NextResponse.json({report:data},{status:201})
  } catch{return NextResponse.json({error:'Invalid request.'},{status:400})}
}
