import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

/** Read-only eligibility. No stock movement and no inferred reservations. */
export async function GET(request: NextRequest) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({error: 'Unauthorized'}, {status: 401})
  const confirmationId = request.nextUrl.searchParams.get('confirmation_id')
  const lineNo = request.nextUrl.searchParams.get('bom_line_no')
  if (!confirmationId || !lineNo) return NextResponse.json({error:'confirmation_id and bom_line_no required'}, {status:400})
  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const {data:confirmation,error:confirmationError} = await service.from('oc_bom_line_confirmations')
    .select('id,order_id,line_index,bom_master_id,bom_rev_no,component_snapshot')
    .eq('id',confirmationId).maybeSingle()
  if (confirmationError || !confirmation) return NextResponse.json({error:'Confirmed OC BOM line not found'}, {status:404})
  const snapshot = Array.isArray(confirmation.component_snapshot) ? confirmation.component_snapshot : []
  const matching = snapshot.filter((r:any) => String(r.pos_no ?? r.line_no ?? r.bom_line_no ?? '') === lineNo)
  if (matching.length !== 1) return NextResponse.json({error:'BOM line is missing or ambiguous'}, {status:400})
  const itemId = String(matching[0].item_id ?? '')
  const {data:item,error:itemError} = await service.from('inventory_items')
    .select('id,item_code,item_name,inventory_item_types(name)').eq('id',itemId).maybeSingle()
  if (itemError || !item) return NextResponse.json({error:'Saved component is not linked to Inventory'}, {status:409})
  const type:any = Array.isArray(item.inventory_item_types)?item.inventory_item_types[0]:item.inventory_item_types
  if (String(type?.name||'').trim().toLowerCase() === 'packing material')
    return NextResponse.json({eligible:false,reason:'Packing Material cannot be issued to Assembly.',units:[],sources:[]})
  const {data:units,error:unitError} = await service.from('oc_bom_unit_assemblies')
    .select('assembly_order_id,unit_number,assembly_orders(asm_number,status)')
    .eq('confirmation_id',confirmationId)
  if (unitError) return NextResponse.json({error:unitError.message},{status:500})
  const {data:reservations,error:reservationError} = await service.from('oc_component_source_reservations')
    .select('id,inventory_item_id,stock_source_id,reserved_qty,issued_qty,inventory_stock_sources(id,grn_number,receipt_date,supplier_name,heat_no,posted_at)')
    .eq('confirmation_id',confirmationId).eq('bom_line_no',lineNo).eq('inventory_item_id',itemId)
  if (reservationError) return NextResponse.json({eligible:false,reason:'OC source reservations are not installed or available; no issue can be posted.',units:[],sources:[]})
  const sourceIds=(reservations||[]).map((r:any)=>r.stock_source_id)
  const {data:originRows,error:originError}=sourceIds.length
   ?await service.from('inventory_stock_sources').select('id,opening_stock_txn_id').in('id',sourceIds)
   :{data:[],error:null}
  if(originError)return NextResponse.json({error:originError.message},{status:503})
  const originById=new Map((originRows||[]).map((r:any)=>[r.id,r.opening_stock_txn_id]))
  const sources = (reservations||[]).map((r:any)=>({
    source_kind:originById.get(r.stock_source_id)?'Opening Stock':'Posted GRN',
    source_reference:originById.get(r.stock_source_id)?`Opening Stock • ${String(originById.get(r.stock_source_id)).slice(0,8)}`:(r.inventory_stock_sources?.grn_number||''),
    ...r,remaining_reserved_qty:Math.max(0,Number(r.reserved_qty)-Number(r.issued_qty))
  })).filter((r:any)=>r.remaining_reserved_qty>0)
  const unitIds=(units||[]).map((u:any)=>u.assembly_order_id).filter(Boolean)
  const {data:unitIssues,error:unitIssueError}=unitIds.length?await service.from('assembly_material_issues')
    .select('assembly_order_id,component_code,issued_qty,returned_qty,oc_unit_source_verified').in('assembly_order_id',unitIds)
    :{data:[],error:null}
  if(unitIssueError)return NextResponse.json({error:unitIssueError.message},{status:500})
  const {data:verifiedIssues,error:verifiedError}=unitIds.length?await service.from('oc_assembly_source_issues')
   .select('id,assembly_order_id,inventory_item_id').in('assembly_order_id',unitIds).eq('inventory_item_id',itemId)
   :{data:[],error:null}
  if(verifiedError)return NextResponse.json({error:verifiedError.message},{status:503})
  const issueIds=(verifiedIssues||[]).map((r:any)=>r.id)
  const {data:effectiveRows,error:effectiveError}=issueIds.length?await service.from('oc_assembly_effective_sources')
   .select('source_issue_id,quantity').in('source_issue_id',issueIds):{data:[],error:null}
  if(effectiveError)return NextResponse.json({error:effectiveError.message},{status:503})
  const sourceUnit=new Map((verifiedIssues||[]).map((r:any)=>[r.id,r.assembly_order_id]))
  const issuedByUnit=new Map<string,number>()
  for(const r of effectiveRows||[]){const uid=sourceUnit.get(r.source_issue_id);if(uid)issuedByUnit.set(uid,(issuedByUnit.get(uid)||0)+Number(r.quantity||0))}
  const perUnitRequired=Number(matching[0].qty||0)
  const eligibleUnits = (units||[]).flatMap((u:any)=>{
    const a:any=Array.isArray(u.assembly_orders)?u.assembly_orders[0]:u.assembly_orders
    if(!a||['Completed','Cancelled','Canceled','Rejected'].includes(String(a.status||'')))return []
    const issued=issuedByUnit.get(u.assembly_order_id)||0
    const remaining=Math.max(0,perUnitRequired-issued)
    return remaining>0?[{...u,required_qty:perUnitRequired,issued_qty:issued,remaining_qty:remaining}]:[]
  })
  return NextResponse.json({eligible:sources.length>0 && eligibleUnits.length>0,
    component:{item_id:item.id,item_code:item.item_code,item_name:item.item_name,bom_line_no:lineNo,required_qty_per_unit:Number(matching[0].qty)},
    confirmation:{id:confirmation.id,order_id:confirmation.order_id,line_index:confirmation.line_index,bom_master_id:confirmation.bom_master_id,bom_rev_no:confirmation.bom_rev_no},
    units:eligibleUnits,sources})
}
