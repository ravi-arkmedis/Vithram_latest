/** Read-only, order-frozen BOM preview for customer-order-driven assembly. */
import { createClient as createServiceClient } from '@supabase/supabase-js'

type Service = ReturnType<typeof createServiceClient>
export async function getAssemblyPreview(service: Service, orderId: string, bomId?: string) {
  const { data: order, error: orderErr } = await service.from('orders').select('id,order_number,customer_name,required_delivery_date').eq('id', orderId).maybeSingle()
  if (orderErr || !order) throw new Error('Customer Order not found.')
  const { data: boms, error: bomErr } = await service.from('order_bom').select('id,product_id,product_code,product_name,order_qty,uom,bom_master_id').eq('order_id',orderId).order('created_at',{ascending:true})
  if (bomErr) throw new Error(bomErr.message)
  const products = boms ?? []
  if (!bomId) return {order,products}
  const bom = products.find(b=>b.id===bomId)
  if (!bom) throw new Error('Selected product is not part of the Customer Order.')
  const qty = Number(bom.order_qty)
  if (!(qty>0 && Number.isFinite(qty))) throw new Error('Customer Order product quantity is invalid.')
  const { data: rows, error: rowErr } = await service.from('order_bom_items').select('inventory_item_id,item_code,item_name,uom_abbr,required_qty').eq('order_bom_id',bomId).order('created_at',{ascending:true})
  if (rowErr) throw new Error(rowErr.message)
  if (!rows?.length) throw new Error('This Customer Order has no frozen BOM components. Resolve the BOM before assembly.')
  const itemIds = [...new Set(rows.map(r=>r.inventory_item_id).filter(Boolean))]
  const {data:inventory,error:invErr} = itemIds.length ? await service.from('inventory_items').select('id,current_stock,reserved_stock').in('id',itemIds) : {data:[],error:null}
  if (invErr) throw new Error(invErr.message)
  const stock = new Map((inventory??[]).map(v=>[v.id,v]))
  const components = rows.map(r=>{
    const s = stock.get(r.inventory_item_id)
    if(!s) throw new Error(`Inventory item for ${r.item_code} is missing.`)
    const required = Number(r.required_qty)
    // Derive availability from the authoritative stock balances. The stored
    // available_stock column can lag behind GRN receipt postings; using it
    // here incorrectly blocks Assembly after finished-component receipt.
    const current = Number(s.current_stock ?? 0)
    const reserved = Number(s.reserved_stock ?? 0)
    if (!Number.isFinite(current) || !Number.isFinite(reserved) || current < 0 || reserved < 0) {
      throw new Error(`Invalid stock balance for ${r.item_code}.`)
    }
    const available = Math.max(0, current - reserved)
    if(!Number.isFinite(required)||required<=0) throw new Error(`Invalid frozen BOM quantity for ${r.item_code}.`)
    return {component_code:r.item_code,component_name:r.item_name,uom:r.uom_abbr??'Nos',qty_per_product:required/qty,required_qty:required,available_qty:available,shortage_qty:Math.max(0,required-available)}
  })
  const {data:existing,error:exErr} = await service.from('assembly_orders').select('id,asm_number,status,assembly_qty').eq('order_id',orderId).eq('component_code',bom.product_code)
  if(exErr) throw new Error(exErr.message)
  const allocated = (existing??[]).filter(a=>a.status!=='Cancelled').reduce((s,a)=>s+Number(a.assembly_qty??0),0)
  return {order,products,bom,components,already_planned_qty:allocated,remaining_qty:Math.max(0,qty-allocated),all_available:components.every(c=>c.shortage_qty===0)}
}
