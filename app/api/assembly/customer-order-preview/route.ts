import { createClient } from '@/lib/supabase/server'
import { createClient as serviceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getAssemblyPreview } from '@/lib/assembly-order-preview'

export async function GET(req:NextRequest) {
 const supabase=await createClient()
 const {data:{user}}=await supabase.auth.getUser()
 if(!user) return NextResponse.json({error:'Unauthorized'},{status:401})
 const orderId=req.nextUrl.searchParams.get('order_id')
 if(!orderId) return NextResponse.json({error:'Select a Customer Order.'},{status:400})
 try {
   const service=serviceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
   return NextResponse.json(await getAssemblyPreview(service,orderId,req.nextUrl.searchParams.get('bom_id')??undefined), { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
 } catch(e:any){return NextResponse.json({error:e.message??'Unable to load order BOM.'},{status:400})}
}
