import { createClient as createServiceClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
export const FLASH_SCREEN='/dashboard/flash-reports'
export const FLASH_APPROVAL='/dashboard/flash-reports/approve'
const DEFAULT_FLASH_ROLES=new Set(['owner','incoming_qc','final_qc','assembly','production'])
export function flashService(){return createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{autoRefreshToken:false,persistSession:false}})}
export type FlashService=ReturnType<typeof flashService>
export async function flashSession(){
 const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser()
 if(!user)return {user:null,service:null,profile:null,error:NextResponse.json({error:'Unauthorized'},{status:401})}
 const service=flashService()
 const [{data:grants,error:ge},{data:profile,error:pe}]=await Promise.all([
  service.from('user_screen_access').select('screen_key').eq('user_id',user.id),
  service.from('profiles').select('id,name,email,department,role').eq('id',user.id).maybeSingle(),
 ])
 if(ge||pe||!profile)return {user:null,service:null,profile:null,error:NextResponse.json({error:'Could not verify Flash access'},{status:503})}
 const keys=(grants??[]).map(x=>x.screen_key)
 if(profile.role!=='owner'&&((keys.length>0&&!keys.includes(FLASH_SCREEN))||(keys.length===0&&!DEFAULT_FLASH_ROLES.has(profile.role))))return {user:null,service:null,profile:null,error:NextResponse.json({error:'Flash access required'},{status:403})}
 return {user,service,profile,error:null}
}
export async function flashEligibleUsers(service:FlashService){
 const [{data:users,error:ue},{data:grants,error:ge}]=await Promise.all([
  service.from('profiles').select('id,name,email,department,role'),
  service.from('user_screen_access').select('user_id,screen_key'),
 ])
 if(ue||ge)throw Error('Could not verify eligible Flash users')
 const keys=new Map<string,string[]>();for(const g of grants??[])keys.set(g.user_id,[...(keys.get(g.user_id)||[]),g.screen_key])
 return (users??[]).filter(u=>u.role==='owner'||(keys.get(u.id)?.length?keys.get(u.id)?.includes(FLASH_SCREEN):DEFAULT_FLASH_ROLES.has(u.role)))
}
export async function approvedUser(service:FlashService,id:string){
 const {data,error}=await service.from('user_screen_access').select('user_id').eq('user_id',id).eq('screen_key',FLASH_APPROVAL).limit(1)
 return !error&&!!data?.length
}
