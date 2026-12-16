import type { SupabaseClient } from '@supabase/supabase-js'

/** Read-only origin attribution. Never derives a PO/WO purpose from an Item code alone. */
export interface OrderOrigin {
  source_type: string | null
  stock_need_no: string | null
  oc_number: string | null
  product_line: number | null
  bom_line_no: string | null
}
export const NO_ORIGIN: OrderOrigin = {source_type:null,stock_need_no:null,oc_number:null,product_line:null,bom_line_no:null}
const unique = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((v):v is string => !!v))]
const chunks = (ids:string[], count=100) => Array.from({length:Math.ceil(ids.length/count)},(_,i)=>ids.slice(i*count,(i+1)*count))
async function read<T=any>(svc:SupabaseClient,table:string,field:string,ids:string[],columns='*'): Promise<T[]> {
  const out:T[]=[]
  for (const batch of chunks(unique(ids))) {
    const {data,error}=await svc.from(table).select(columns).in(field,batch)
    if(error) throw new Error(`${table}: ${error.message}`)
    out.push(...(data??[]) as T[])
  }
  return out
}
export interface OriginContext {
  forPo:(poId:string|null|undefined, claimId?:string|null)=>OrderOrigin
  forWo:(woId:string|null|undefined)=>OrderOrigin
  /** Only returns an Item-specific PO claim when the claim is unambiguous. */
  forPoItem:(poId:string|null|undefined,itemId:string)=>OrderOrigin
  poClaimCount:(poId:string|null|undefined,itemId:string)=>number
  claimsForPoItem:(poId:string|null|undefined,itemId:string)=>Array<{id:string; quantity:number; source:OrderOrigin}>
}
export async function loadOrderOrigins(svc:SupabaseClient,poIds:string[]=[],woIds:string[]=[]):Promise<OriginContext> {
  const [pos,wos,poClaims,woClaims] = await Promise.all([
    read(svc,'purchase_orders','id',poIds,'id,source_type,stock_need_id,order_id,customer_order_no,bom_line_no'),
    read(svc,'work_orders','id',woIds,'id,source_type,stock_need_id,customer_shortage_need_id,order_id,customer_order_no,bom_line_no'),
    read(svc,'purchase_order_source_claims','po_id',poIds,'id,po_id,source_type,stock_need_id,shortage_need_id,inventory_item_id,quantity'),
    read(svc,'work_order_source_claims','wo_id',woIds,'id,wo_id,source_type,stock_need_id,shortage_need_id'),
  ])
  const needIds=unique([...pos,...wos,...poClaims,...woClaims].map((r:any)=>r.stock_need_id))
  const shortageIds=unique([...poClaims,...woClaims].map((r:any)=>r.shortage_need_id).concat(wos.map((r:any)=>r.customer_shortage_need_id)))
  const [stockNeeds,shortageNeeds]=await Promise.all([
    read(svc,'min_max_stock_needs','id',needIds,'id,stock_need_no'),
    read(svc,'oc_customer_shortage_needs','id',shortageIds,'id,order_id,oc_line_index,bom_line_no'),
  ])
  const shortageById=new Map(shortageNeeds.map((x:any)=>[x.id,x]))
  const orderIds=unique([...shortageNeeds.map((x:any)=>x.order_id),...pos.map((x:any)=>x.order_id),...wos.map((x:any)=>x.order_id)])
  const orders=await read(svc,'orders','id',orderIds,'id,order_number')
  const orderNo=new Map(orders.map((x:any)=>[x.id,x.order_number as string]))
  const needNo=new Map(stockNeeds.map((x:any)=>[x.id,x.stock_need_no as string]))
  const poById=new Map(pos.map((x:any)=>[x.id,x]))
  const woById=new Map(wos.map((x:any)=>[x.id,x]))
  const claimById=new Map(poClaims.map((x:any)=>[x.id,x]))
  const claimsByPoItem=new Map<string,any[]>()
  for(const c of poClaims){const k=`${c.po_id}:${c.inventory_item_id}`;claimsByPoItem.set(k,[...(claimsByPoItem.get(k)??[]),c])}
  const woClaimById=new Map(woClaims.map((x:any)=>[x.wo_id,x]))
  const toOrigin=(source:any, claim?:any):OrderOrigin=>{
    if(!source)return NO_ORIGIN
    const type=String(claim?.source_type??source.source_type??'').trim()||null
    const n=claim?.stock_need_id??source.stock_need_id
    const shortage=shortageById.get(claim?.shortage_need_id??source.customer_shortage_need_id)
    const orderId=shortage?.order_id??source.order_id
    return {
      source_type:type,
      stock_need_no:(type==='Stock Order'||type==='Stock Replenishment')?(needNo.get(n)??null):null,
      oc_number:type==='Customer Shortage'?(orderNo.get(orderId)??source.customer_order_no??null):null,
      product_line:type==='Customer Shortage'&&shortage?.oc_line_index!=null?Number(shortage.oc_line_index)+1:null,
      bom_line_no:type==='Customer Shortage'?String(shortage?.bom_line_no??source.bom_line_no??'').trim()||null:null,
    }
  }
  const getClaims=(poId:string|null|undefined,itemId:string)=>claimsByPoItem.get(`${poId}:${itemId}`)??[]
  return {
    forPo:(poId,claimId)=>{
      const po=poById.get(poId);const claim=claimId?claimById.get(claimId):undefined
      if((!claim || claim.po_id!==poId) && poClaims.some((x:any)=>x.po_id===poId))return { ...NO_ORIGIN, source_type:po?.source_type??null }
      return toOrigin(po,claim&&claim.po_id===poId?claim:undefined)
    },
    forWo:(woId)=>toOrigin(woById.get(woId),woClaimById.get(woId)),
    forPoItem:(poId,itemId)=>{
      const claims=getClaims(poId,itemId)
      if(claims.length===1)return toOrigin(poById.get(poId),claims[0])
      const po=poById.get(poId)
      return claims.length===0 && !poClaims.some((x:any)=>x.po_id===poId)
        ?toOrigin(po):{...NO_ORIGIN,source_type:po?.source_type??null}
    },
    poClaimCount:(poId,itemId)=>getClaims(poId,itemId).length,
    claimsForPoItem:(poId,itemId)=>getClaims(poId,itemId).map((c:any)=>({id:c.id,quantity:Number(c.quantity),source:toOrigin(poById.get(poId),c)})),
  }
}
