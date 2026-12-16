'use client'

import React, { useMemo, useState } from 'react'
import useSWR from 'swr'
import { Bell, RefreshCw, X, AlertTriangle } from 'lucide-react'
import { computeStockDisplay } from '@/lib/inventory/stock-display'
import { ALERTS, classifyMinMax, needsLevelWarning, type MinMaxAlert } from '@/lib/min-max/alerts'

const fetcher = async (url: string) => {const response = await fetch(url); if (!response.ok) throw new Error('Unable to load source data'); return response.json()}
type Item = {
 id:string; item_code:string; item_name:string; item_type_name:string|null; category_name:string|null;
 uom_abbr:string|null; current_stock:number|null; reserved_stock:number|null; available_stock:number|null;
 stock_display?:{available:number|null;reserved:number|null;current:number|null};
 min_level:number; reorder_level:number; max_level:number; lead_time:number|null; lead_time_unit:string|null;
 fulfillment_name:string|null; item_status:string; status:string; moc_material_grade?:string|null;
 on_order_qty?:number|null; pending_qc_qty?:number|null; wip_qty?:number|null; ready_for_stores_qty?:number|null;
}
type ReviewEvent={id:string;item_id:string;event:string;reason:string|null;old_quantity:number|null;new_quantity:number|null;created_at:string;actor_id:string;actor_name?:string|null;available_at_review?:number|null;min_at_review?:number|null;reorder_at_review?:number|null}
type LinkedWo={stock_need_id:string;wo_id:string;wo_number:string;claim_status:string;wo_status:string;wo_qty:number;completed:number;balance:number}
type LinkedPo={stock_need_id:string;po_id:string;po_number:string;po_status:string;claim_status:string;po_qty:number;total_received:number;remaining:number;delivery_status:string}
type Need={id:string;item_id:string;stock_need_no:string;required_quantity:number;uom:string;preferred_method:string;status:string;created_at:string;created_by:string}
type Lookup={id:string;name:string}
const cardColors=['border-red-500 bg-red-100 text-red-950','border-orange-500 bg-orange-100 text-orange-950','border-amber-500 bg-amber-100 text-amber-950','border-blue-500 bg-blue-100 text-blue-950','border-green-500 bg-green-100 text-green-950']
const legendColors=['bg-red-600','bg-orange-500','bg-amber-500','bg-blue-600','bg-green-600']
const stockDisplay=(v:number|null|undefined,unit?:string|null)=> v==null?'Unavailable':`${Number(v)} ${unit||''}`

export function MinMaxAlertScreen(){
 const {data, error, isLoading, mutate}=useSWR<{items:Item[]}>('/api/inventory/items?status=active&all_pages=1',fetcher)
 const {data: needData, mutate: refreshNeeds}=useSWR<{needs:Need[]; events:ReviewEvent[];activeCount:number;linkedOrders:LinkedPo[];linkedWorkOrders:LinkedWo[]}>('/api/min-max-alerts',fetcher)
 const {data:categories}=useSWR<{items:Lookup[]}>('/api/inventory/lookup/categories',fetcher)
 const {data:types}=useSWR<{items:Lookup[]}>('/api/inventory/lookup/item-types',fetcher)
 const [pending,setPending]=useState({category:'',type:'',method:'',alert:'',search:''})
 const [applied,setApplied]=useState(pending)
 const [page,setPage]=useState(1)
 const [selectedId,setSelectedId]=useState<string|null>(null)
 const [quantity,setQuantity]=useState('')
 const [reason,setReason]=useState('')
 const [mode,setMode]=useState<'confirm'|'no_additional'|'correct'>('confirm')
 const [saving,setSaving]=useState(false)
 const [message,setMessage]=useState('')
 const items=useMemo(()=>Array.from(new Map((data?.items||[]).map(i=>[i.id,i])).values()),[data])
 // Inventory Master (All Locations) displays the shared item-wide stock calculation,
 // not the persisted inventory_items.available_stock field, which may be stale.
 const all=useMemo(()=>items.map(i=>{
   const stock = i.stock_display ?? computeStockDisplay(i)
   const available = stock.available
   return {...i, available_stock:available, reserved_stock:stock.reserved, current_stock:stock.current,
     alert:available===null?null:classifyMinMax({...i,available_stock:available})}
 }),[items])
 // Cards respect every applied filter except Alert Type, so switching one status
 // does not change the other card totals. The table still applies Alert Type.
 const cardItems=useMemo(()=>all.filter(i=>
   (!applied.search.trim() || [i.item_code,i.item_name].some(value=>String(value??'').toLocaleLowerCase().includes(applied.search.trim().toLocaleLowerCase()))) &&
   (!applied.category || i.category_name===categories?.items?.find(x=>x.id===applied.category)?.name) &&
   (!applied.type || i.item_type_name===types?.items?.find(x=>x.id===applied.type)?.name) &&
   (!applied.method || i.fulfillment_name===applied.method)),[all,applied.search,applied.category,applied.type,applied.method,categories,types])
 const filtered=useMemo(()=>cardItems.filter(i=>!applied.alert || i.alert===applied.alert),[cardItems,applied.alert])
 const counts=ALERTS.map(a=>cardItems.filter(i=>i.alert===a.id).length)
 const totalCardCount=counts.reduce((total,count)=>total+count,0)
 function selectAlert(alert:string){setApplied(p=>({...p,alert}));setPending(p=>({...p,alert}));setPage(1)}
 const totalPages=Math.max(1,Math.ceil(filtered.length/10))
 const visible=filtered.slice((Math.min(page,totalPages)-1)*10, Math.min(page,totalPages)*10)
 const selected=all.find(i=>i.id===selectedId)
 const selectedAlert=selected?.alert ?? null
 const activeNeed=needData?.needs?.find(n=>n.item_id===selectedId && ['Awaiting order','Linked'].includes(n.status))
 const itemEvents=(needData?.events||[]).filter(e=>e.item_id===selectedId)
 const linkedPo=needData?.linkedOrders?.find(x=>x.stock_need_id===activeNeed?.id && x.claim_status==='Released')
 const linkedWo=needData?.linkedWorkOrders?.find(x=>x.stock_need_id===activeNeed?.id && x.claim_status==='Released')
 const latestDecline=itemEvents.find(e=>e.event==='No additional order needed')
 const declineStillCurrent=!!selected && !!latestDecline && !activeNeed &&
   Number(latestDecline.min_at_review)===Number(selected.min_level) &&
   Number(latestDecline.reorder_at_review)===Number(selected.reorder_level) &&
   selected.available_stock!==null && latestDecline.available_at_review!=null && Number(selected.available_stock)>=Number(latestDecline.available_at_review)
 const [latestReview,setLatestReview]=useState<string>('')
 async function refresh(){await Promise.all([mutate(),refreshNeeds()])}
 function openItem(id:string){setSelectedId(id);setMode('confirm');setReason('');setQuantity('');setMessage('');setLatestReview('');void refreshNeeds()}
 async function saveDecision(){
  if(!selected) return
  setSaving(true);setMessage('')
  try{
   const response=await fetch('/api/min-max-alerts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:mode,itemId:selected.id,quantity:quantity===''?null:Number(quantity),reason})})
   const result=await response.json()
   if(!response.ok) throw new Error(result.error||'Save failed')
   setMessage('Decision saved successfully');setQuantity('');setReason('');await refreshNeeds()
  }catch(e){setMessage(e instanceof Error?e.message:'Save failed')}
  finally{setSaving(false)}
 }
 return <div className="min-h-screen bg-gray-50 p-5 space-y-5">
  <div className="flex items-center justify-between gap-3 bg-white border rounded-xl p-5">
   <div><h1 className="font-bold text-xl flex items-center gap-2"><Bell size={20}/>Min Max Alerts</h1><p className="text-sm text-gray-600 mt-1">Review Item stock levels and confirm stock needs.</p></div>
   <button onClick={refresh} className="rounded-lg bg-blue-600 px-4 py-2 text-white text-sm flex gap-2 items-center"><RefreshCw size={16}/>Refresh</button>
  </div>
  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
   {ALERTS.map((a,index)=><button type="button" key={a.id} aria-pressed={applied.alert===a.id} onClick={()=>selectAlert(a.id)} className={`border-l-4 ${cardColors[index]} border rounded-lg p-3 text-center cursor-pointer hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${applied.alert===a.id?'ring-2 ring-offset-1 ring-blue-600':''}`}><div className="text-xs font-semibold min-h-[2rem] flex items-center justify-center">{a.label}</div><div className="text-3xl font-extrabold mt-1 tabular-nums">{counts[index]}</div></button>)}
   <button type="button" aria-pressed={!applied.alert} onClick={()=>selectAlert('')} className={`border-l-4 border-gray-500 bg-gray-100 text-gray-900 border rounded-lg p-3 text-center cursor-pointer hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${!applied.alert?'ring-2 ring-offset-1 ring-blue-600':''}`}><div className="text-xs font-semibold min-h-[2rem] flex items-center justify-center">Total Items</div><div className="text-3xl font-extrabold mt-1 tabular-nums">{totalCardCount}</div></button>
  </div>
  <div className="bg-white border rounded-xl p-4 space-y-3">
   <form onSubmit={e=>{e.preventDefault();setApplied({...pending});setPage(1)}} className="space-y-3">
   <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
    <label className="text-xs">Search Item<input type="search" className="block w-full border rounded-md p-2 mt-1" placeholder="Search by Item Code or Item Name" value={pending.search} onChange={e=>setPending(p=>({...p,search:e.target.value}))}/></label>
    <label className="text-xs">Category<select className="block w-full border rounded-md p-2 mt-1" value={pending.category} onChange={e=>setPending(p=>({...p,category:e.target.value}))}><option value="">All</option>{categories?.items?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label className="text-xs">Item Type<select className="block w-full border rounded-md p-2 mt-1" value={pending.type} onChange={e=>setPending(p=>({...p,type:e.target.value}))}><option value="">All</option>{types?.items?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label className="text-xs">Preferred Method<select className="block w-full border rounded-md p-2 mt-1" value={pending.method} onChange={e=>setPending(p=>({...p,method:e.target.value}))}><option value="">All</option>{['Purchase','Production — In-House','Production — Outsourced'].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
    <label className="text-xs">Alert Type<select className="block w-full border rounded-md p-2 mt-1" value={pending.alert} onChange={e=>setPending(p=>({...p,alert:e.target.value}))}><option value="">All Alert Types</option>{ALERTS.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
   </div>
   <div className="flex gap-2"><button type="submit" className="bg-blue-600 text-white rounded-md px-4 py-2 text-sm">Apply Filters</button><button type="button" className="border rounded-md px-4 py-2 text-sm" onClick={()=>{const blank={category:'',type:'',method:'',alert:'',search:''};setPending(blank);setApplied(blank);setPage(1)}}>Reset</button></div>
   </form>
  </div>
  <div className="bg-white rounded-xl border overflow-x-auto">
   {isLoading?<p className="p-5">Loading Inventory figures…</p>:error?<p className="p-5 text-red-700">Inventory data unavailable. Refresh to retry.</p>:<table className="min-w-[1550px] w-full text-xs"><thead className="bg-gray-100"><tr>{['Serial Number','Item Code','Item Name','Item Type','Category','UOM','Available Stock','Reserved Stock','Current Stock','Minimum Level','Reorder Level','Maximum Level','Preferred Method','Alert Type','Action'].map(x=><th key={x} className="text-left p-3 border-b whitespace-nowrap">{x}</th>)}</tr></thead>
   <tbody>{!visible.length&&<tr><td colSpan={15} className="p-6 text-center text-gray-500">No matching items</td></tr>}{visible.map((item,index)=>{const a=ALERTS.find(x=>x.id===item.alert);return <tr key={item.id} className="border-b hover:bg-gray-50"><td className="p-3">{(Math.min(page,totalPages)-1)*10+index+1}</td><td className="p-3"><button onClick={()=>openItem(item.id)} className="text-blue-700 underline">{item.item_code}</button></td><td className="p-3">{item.item_name}</td><td className="p-3">{item.item_type_name||'—'}</td><td className="p-3">{item.category_name||'—'}</td><td className="p-3">{item.uom_abbr||'—'}</td><td className="p-3">{item.available_stock??'Unavailable'}</td><td className="p-3">{item.reserved_stock??'Unavailable'}</td><td className="p-3">{item.current_stock??'Unavailable'}</td><td className="p-3">{item.min_level}</td><td className="p-3">{item.reorder_level}</td><td className="p-3">{item.max_level}</td><td className="p-3">{item.fulfillment_name||'—'}</td><td className="p-3"><div className="flex justify-center"><span className={`inline-flex items-center justify-center rounded-md px-3 py-1.5 min-h-7 whitespace-nowrap text-center font-semibold ${a?.color??'bg-gray-100 text-gray-700'}`}>{a?.label??'Stock unavailable'}</span></div>{needsLevelWarning(item)&&<div className="text-red-700 mt-1">Check Item levels</div>}</td><td className="p-3">{item.alert!==null && item.alert!=='no_alert'&&<button className="border border-blue-400 text-blue-700 rounded px-3 py-1" onClick={()=>openItem(item.id)}>Review</button>}</td></tr>})}</tbody></table>}
   <div className="flex items-center justify-between p-4 text-sm"><span>{filtered.length} items · Page {Math.min(page,totalPages)} of {totalPages}</span><div className="flex gap-2"><button disabled={page<=1} className="border rounded px-3 py-1 disabled:opacity-40" onClick={()=>setPage(p=>p-1)}>Previous</button><button disabled={page>=totalPages} className="border rounded px-3 py-1 disabled:opacity-40" onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
  </div>
  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-700" aria-label="Min Max alert color legend">{ALERTS.map((alert,index)=><span key={alert.id} className="inline-flex items-center gap-2"><span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-sm border border-black/10 ${legendColors[index]}`}></span>{alert.label}</span>)}<span className="text-gray-600">Quantities shown are Inventory-backed; reviewing does not move stock.</span></div>
  {selected&&<div className="fixed inset-0 z-50 bg-black/40 flex justify-end" onClick={()=>setSelectedId(null)}><div className="bg-white h-full w-full max-w-xl overflow-y-auto shadow-xl" onClick={e=>e.stopPropagation()}>
   <header className="p-5 border-b flex justify-between sticky top-0 bg-white z-10"><div><h2 className="text-lg font-semibold">Review · {selected.item_code}</h2><p className="text-sm text-gray-600">{selected.item_name} · {ALERTS.find(x=>x.id===selectedAlert)?.label}</p></div><button onClick={()=>setSelectedId(null)} aria-label="Close"><X/></button></header>
   <div className="p-5 space-y-6">
    <section><h3 className="font-semibold mb-3">Item Information</h3><div className="grid grid-cols-2 gap-2">{[['Item Code',selected.item_code],['Item Name',selected.item_name],['Item Type',selected.item_type_name],['Category',selected.category_name],['UOM',selected.uom_abbr],['Status',selected.status],['MOC / Material Grade',selected.moc_material_grade]].map(([k,v])=><div key={k||''} className="bg-gray-50 rounded p-3 text-xs"><div className="text-gray-500">{k}</div><div className="font-medium mt-1">{v||'—'}</div></div>)}</div></section>
    <section><h3 className="font-semibold mb-3">Stock Information</h3><div className="grid grid-cols-2 gap-2">{[['Current Stock',selected.current_stock],['Reserved Stock',selected.reserved_stock],['Available Stock',selected.available_stock],['Minimum Level',selected.min_level],['Reorder Level',selected.reorder_level],['Maximum Level',selected.max_level],['Lead Time',selected.lead_time],['On Order',selected.on_order_qty],['Pending QC',selected.pending_qc_qty],['WIP',selected.wip_qty],['Ready for Stores',selected.ready_for_stores_qty]].map(([k,v])=><div key={String(k)} className="bg-gray-50 rounded p-3 text-xs"><div className="text-gray-500">{k}</div><div className="font-medium mt-1">{stockDisplay(v as number|null, k==='Lead Time'?selected.lead_time_unit:selected.uom_abbr)}</div></div>)}</div>{needsLevelWarning(selected)&&<p className="mt-2 text-red-700 text-xs flex gap-1"><AlertTriangle size={14}/>Check Item levels</p>}</section>
    <section><h3 className="font-semibold mb-3">Replenishment Information</h3><p className="text-sm">Preferred Method: <strong>{selected.fulfillment_name||'Not set'}</strong></p>
     {activeNeed?<div className="mt-3 border rounded-lg p-4 space-y-2"><p className="font-semibold">Replenishment already in progress</p><p className="text-sm">Stock Need No.: {activeNeed.stock_need_no}</p><p className="text-sm">Required: {activeNeed.required_quantity} {activeNeed.uom}</p><p className="text-sm">Status: {activeNeed.status==='Awaiting order'?'Awaiting order':activeNeed.status}</p>
      {linkedWo&&<div className="rounded border bg-blue-50 p-3 text-sm space-y-1"><p className="font-semibold">Released linked Work Order</p>
       <a className="text-blue-700 underline" href={`/dashboard/work-orders/${linkedWo.wo_id}`}>{linkedWo.wo_number}</a>
       <p>WO Qty: {linkedWo.wo_qty} {activeNeed.uom} · Completed: {linkedWo.completed} · Balance: {linkedWo.balance}</p>
       <p>WO Status: {linkedWo.wo_status}</p>
      </div>}
      {linkedPo&&<div className="rounded border bg-blue-50 p-3 text-sm space-y-1"><p className="font-semibold">Released linked Purchase Order</p>
       <a className="text-blue-700 underline" href={`/dashboard/purchase-order/create?id=${linkedPo.po_id}`}>{linkedPo.po_number}</a>
       <p>PO Qty: {linkedPo.po_qty} {activeNeed.uom} · Total received: {linkedPo.total_received} · Remaining: {linkedPo.remaining}</p>
       <p>PO Status: {linkedPo.po_status} · Delivery: {linkedPo.delivery_status}</p>
      </div>}{activeNeed.status==='Awaiting order'&&<button className="border rounded px-3 py-2 text-sm" onClick={()=>{setMode('correct');setQuantity(String(activeNeed.required_quantity));setReason('')}}>Correct Need Quantity</button>}</div>:selectedAlert===null?<p className="text-sm text-gray-600 mt-2">Stock unavailable; cannot assess replenishment level.</p>:selectedAlert==='no_alert'?<p className="text-sm text-gray-600 mt-2">No replenishment decision needed at the current stock level.</p>:declineStillCurrent?<p className="text-sm text-gray-700 mt-3 border p-3 rounded">No additional order needed was recorded for this alert. A fresh Planning review is available when the alert worsens or Item levels change.</p>:<div className="mt-3 space-y-2"><label className="block text-sm"><input type="radio" checked={mode==='confirm'} onChange={()=>setMode('confirm')}/> Confirm Replenishment</label><label className="block text-sm"><input type="radio" checked={mode==='no_additional'} onChange={()=>setMode('no_additional')}/> No additional order needed</label></div>}
     {(mode==='correct'&&activeNeed?.status==='Awaiting order'||!activeNeed&&selectedAlert!==null&&selectedAlert!=='no_alert'&&!declineStillCurrent)&&<div className="mt-3 space-y-3">{mode!=='no_additional'&&<label className="block text-sm">{mode==='correct'?'Corrected Quantity':'Required Quantity'} ({selected.uom_abbr})<input type="number" min="0.0001" step="any" value={quantity} onChange={e=>setQuantity(e.target.value)} className="mt-1 block border rounded px-3 py-2 w-full" placeholder="Enter full quantity"/></label>}{mode!=='confirm'&&<label className="block text-sm">Reason<textarea className="mt-1 block w-full border rounded p-2" value={reason} onChange={e=>setReason(e.target.value)}/></label>}<button disabled={saving} className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50" onClick={saveDecision}>{saving?'Saving…':mode==='confirm'?'Confirm Replenishment':mode==='correct'?'Save Correction':'Save Decision'}</button></div>}
     {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
     {itemEvents.length>0&&<div className="mt-4 border-t pt-3"><h4 className="font-medium text-sm mb-2">Planning decision history</h4>{itemEvents.map(e=><div key={e.id} className="text-xs border-b py-2"><strong>{e.event}</strong> · {new Date(e.created_at).toLocaleString()}<div>Recorded by: {e.actor_name||'User unavailable (historical record)'}</div><div>{e.new_quantity!=null ? (e.old_quantity!=null ? `Quantity: ${e.old_quantity} → ${e.new_quantity}` : `Confirmed quantity: ${e.new_quantity} ${selected.uom_abbr||''}`) : ''}</div>{e.reason&&<div>Reason: {e.reason}</div>}</div>)}</div>}
     <p className="mt-3 text-xs text-gray-600">This Planning decision does not create a PO, WO, JO, stock reservation or inventory movement. Released PO progress is shown only when the exact saved Stock Need is linked. Draft POs do not count.</p>
    </section>
   </div>
  </div></div>}
 </div>
}
