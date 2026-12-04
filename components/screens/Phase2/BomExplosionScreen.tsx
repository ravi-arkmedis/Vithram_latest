'use client'

import React, { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, CheckCircle2, Layers, RefreshCw } from 'lucide-react'

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`)
  return json
}

type Component = {
  id: string; line_no: string; inventory_item_id: string; item_code: string; item_name: string
  required_qty: number; available_qty: number; reserved_qty: number; issued_qty: number
  shortage_qty: number; uom: string | null; bom_uom: string | null
  preferred_method: string | null; item_type: string | null
  customer_shortage_need?: {id:string;qty_to_order:number;planning_confirmed:boolean;linked_orders?:{kind:'PO'|'WO';id:string;number:string;remaining_to_receive:number|null}[]} | null
}
type Revision = { id: string; rev_no: string; locked_by_oc: boolean; components: Component[] }
type Unit = { unit_number: number; assembly_order_id: string; assembly_orders?: { asm_number: string; status: string } | null }
type OcLine = {
  index: number; finished_item_id: string; description: string; kind: string; quantity: number
  bom_status: string; confirmed: boolean; confirmation_id: string | null
  confirmed_bom_id: string | null; confirmed_rev_no: string | null
  revisions: Revision[]; units: Unit[]
}
type Data = {order:{id:string;order_number:string;created_at:string};lines:OcLine[]}
const fmt=(n:number)=>Number(n).toLocaleString('en-IN',{maximumFractionDigits:3})
const headers=['BOM Line No.','Component / Part','Component Code','Required Qty','UOM','Available Qty','Reserved Qty','Issued Qty','Shortage Qty','Preferred Fulfillment Method','Action']

export function BomExplosionScreen() {
  const [orderId,setOrderId]=useState('')
  useEffect(()=>{const id=new URLSearchParams(window.location.search).get('order_id');if(id)setOrderId(id)},[])
  const [lineIndex,setLineIndex]=useState<number|null>(null)
  const [revisionId,setRevisionId]=useState('')
  const [selectedComponent,setSelectedComponent]=useState<string|null>(null)
  const [tab,setTab]=useState<'structure'|'shortage'>('structure')
  const [busy,setBusy]=useState(false)
  const [stockMode,setStockMode]=useState<'reserve'|'issue'|null>(null)
  const [stockSources,setStockSources]=useState<any[]>([])
  const [unitChoices,setUnitChoices]=useState<any[]>([])
  const [stockQty,setStockQty]=useState<Record<string,string>>({})
  const [stockUnit,setStockUnit]=useState('')
  const [stockRequestKey,setStockRequestKey]=useState('')
  const [correctionIssues,setCorrectionIssues]=useState<any[]|null>(null)
  const [correction,setCorrection]=useState<any>(null)
  const [correctionQuantities,setCorrectionQuantities]=useState<Record<string,string>>({})
  const [correctionReason,setCorrectionReason]=useState('')
  const [correctionKey,setCorrectionKey]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const {data:ordersData}=useSWR<{orders:{id:string;order_number:string;customer_name?:string}[]}>('/api/orders',fetcher)
  const {data,isLoading,mutate,error:loadError}=useSWR<Data>(orderId?`/api/bom/lines?order_id=${encodeURIComponent(orderId)}`:null,fetcher,{revalidateOnFocus:false})
  const line = data?.lines.find(x=>x.index===lineIndex) || null
  const rev = line?.revisions.find(r=>r.id=== (line.confirmed?line.confirmed_bom_id:revisionId)) || null
  const components=rev?.components || []
  const displayed=tab==='shortage'?components.filter(x=>x.shortage_qty>0):components
  const shortCount=components.filter(x=>x.shortage_qty>0).length
  const coveredCount=components.filter(x=>x.issued_qty+x.reserved_qty>=x.required_qty).length
  const chosen=selectedComponent?components.find(x=>x.id===selectedComponent):null
  useEffect(()=>{setRevisionId('');setSelectedComponent(null);setTab('structure');setStockMode(null)},[orderId])
  useEffect(()=>{
    if(!data?.lines?.length)return
    const params=new URLSearchParams(window.location.search)
    const confirmation=params.get('confirmation_id'),bomLine=params.get('bom_line_no')
    if(!confirmation||!bomLine)return
    const found=data.lines.find(l=>l.confirmation_id===confirmation)
    if(!found)return
    setLineIndex(found.index)
    const revision=found.revisions.find(r=>r.id===found.confirmed_bom_id)
    const comp=revision?.components.find(c=>c.line_no===bomLine)
    if(comp)setSelectedComponent(comp.id)
  },[data])

  useEffect(()=>{
    if (line && !line.confirmed && line.revisions.length===1) setRevisionId(line.revisions[0].id)
  },[line?.index,line?.confirmed,line?.revisions.length])
  async function post(path:string,body:object) {
    setBusy(true);setError('');setNotice('')
    try {
      const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error||'Operation failed.')
      await mutate();return result
    } catch(e:any) {setError(e?.message||'Operation failed.');return null}
    finally{setBusy(false)}
  }
  async function confirmRevision(){
    if(!line||!revisionId||!data)return
    const result=await post('/api/bom/lines/confirm',{order_id:data.order.id,line_index:line.index,bom_id:revisionId})
    if(result)setNotice(`BOM revision confirmed for OC line ${line.index+1}.`)
  }
  async function confirmShortage(){
    if(!line?.confirmed||!line.confirmation_id||!chosen)return
    const result=await post('/api/bom/lines/confirm-shortage',{
      confirmation_id:line.confirmation_id,bom_line_no:chosen.line_no
    })
    if(result)setNotice(`Planning confirmed ${chosen.item_code} for this OC Product line. No PO/WO or stock movement was created.`)
  }

  async function openStock(mode:'reserve'|'issue'){
    if(!line?.confirmation_id||!chosen)return
    setBusy(true);setError('');setStockMode(null);setStockSources([]);setStockQty({});setStockUnit('')
    try{
      const params=`confirmation_id=${encodeURIComponent(line.confirmation_id)}&bom_line_no=${encodeURIComponent(chosen.line_no)}`
      const response=await fetch(`/api/assembly/units/${mode==='reserve'?'reservable-sources':'issue-eligibility'}?${params}`)
      const json=await response.json()
      if(!response.ok)throw new Error(json.error||'Cannot load eligible stock sources.')
      if(mode==='issue'&&!json.eligible)throw new Error(json.reason||'No eligible reserved stock and incomplete unit.')
      setStockSources(mode==='reserve'?json.sources||[]:json.sources||[])
      setUnitChoices(json.units||[]);setStockRequestKey(crypto.randomUUID());setStockMode(mode)
    }catch(e:any){setError(e.message||'Cannot load stock sources.')}
    finally{setBusy(false)}
  }
  async function submitStock(){
    if(!line?.confirmation_id||!chosen||!stockMode)return
    const entries=stockSources.map(x=>({id:stockMode==='reserve'?x.id:x.id,qty:Number(stockQty[x.id]||0)})).filter(x=>x.qty>0)
    if(!entries.length){setError('Enter a positive quantity against at least one eligible stock source.');return}
    if(stockMode==='issue'&&!stockUnit){setError('Choose the exact incomplete Assembly Order.');return}
    const body=stockMode==='reserve'?{operation:'reserve-batch',confirmation_id:line.confirmation_id,bom_line_no:chosen.line_no,allocations:entries.map(x=>({stock_source_id:x.id,qty:x.qty}))}:{operation:'issue',assembly_order_id:stockUnit,bom_line_no:chosen.line_no,request_key:stockRequestKey,allocations:entries.map(x=>({reservation_id:x.id,qty:x.qty}))}
    const result=await post('/api/assembly/units/source-transaction',body)
    if(result){setStockMode(null);setNotice(stockMode==='reserve'?'Stock reserved for this exact OC component.':'Physical issue posted for the selected saved unit. Refresh shows the updated source events.')}
  }
  async function openIssueCorrections(){
    if(!line?.confirmation_id||!chosen)return
    setBusy(true);setError('');setCorrectionIssues(null);setCorrection(null)
    try{
      const url=`/api/assembly/units/correct-issue?confirmation_id=${encodeURIComponent(line.confirmation_id)}&bom_line_no=${encodeURIComponent(chosen.line_no)}`
      const result=await fetcher(url)
      setCorrectionIssues(result.issues||[])
    }catch(e:any){setError(e.message||'Could not load saved Assembly issues.')}
    finally{setBusy(false)}
  }
  async function selectIssueForCorrection(id:string){
    setBusy(true);setError('')
    try{
      const result=await fetcher(`/api/assembly/units/correct-issue?source_issue_id=${encodeURIComponent(id)}`)
      if(['Completed','Cancelled','Canceled','Rejected'].includes(result.unit?.status))throw Error('This Assembly Order is not eligible for correction.')
      setCorrection(result)
      setCorrectionReason('')
      setCorrectionKey(crypto.randomUUID())
      setCorrectionQuantities(Object.fromEntries((result.effective||[]).map((e:any)=>[e.reservation_id,String(e.quantity)])))
    }catch(e:any){setError(e.message||'Could not load saved issue.')}
    finally{setBusy(false)}
  }
  async function submitCorrection(){
    if(!correction || !correctionReason.trim()) {setError('Reason is required.');return}
    const effective=correction.effective||[]
    const allocations=effective.map((e:any)=>({reservation_id:e.reservation_id,qty:Number(correctionQuantities[e.reservation_id]||0)}))
    const oldTotal=effective.reduce((sum:number,e:any)=>sum+Number(e.quantity||0),0)
    const newTotal=allocations.reduce((sum:number,e:any)=>sum+e.qty,0)
    if(allocations.some((e:any)=>!Number.isFinite(e.qty)||e.qty<0||e.qty>Number(effective.find((old:any)=>old.reservation_id===e.reservation_id)?.quantity||0)) || newTotal>=oldTotal){
      setError('Correction must reduce the quantity from its original source. Increases must be a new Issue to Assembly.');return
    }
    if(!window.confirm(`Confirm physical return of ${fmt(oldTotal-newTotal)}? This restores Current and Reserved Stock, not Available Stock.`))return
    const result=await post('/api/assembly/units/source-transaction',{
      operation:'correct',source_issue_id:correction.issue.id,
      expected_version:correction.issue.correction_version,
      request_key:correctionKey,reason:correctionReason.trim(),sources:allocations.filter((x:any)=>x.qty>0)
    })
    if(result){setCorrection(null);setCorrectionIssues(null);setNotice('Assembly issue reduced. Original issue and linked correction retained; stock restored to the original reserved source.')}
  }
  async function createAssemblies(){
    if(!line?.confirmation_id)return
    if(!window.confirm(`Create ${fmt(line.quantity)} distinct one-unit Assembly Orders for ${data?.order.order_number}, line ${line.index+1}, ${line.finished_item_id}, BOM Rev ${line.confirmed_rev_no}?\n\nThis is production use. Normal Amend OC will be blocked. No stock will be reserved or issued. Cancel to leave everything unchanged.`))return
    const result=await post('/api/bom/lines/assemblies',{confirmation_id:line.confirmation_id})
    if(result)setNotice(`${result.units?.length || 0} one-unit Assembly Orders are saved. Repeated requests reuse the same orders.`)
  }
  return <div className="min-h-screen bg-gray-50 p-5 text-sm text-gray-800">
    <div className="bg-white rounded-xl border p-4 flex flex-wrap items-center gap-3 justify-between">
      <div><h1 className="font-bold text-lg flex items-center gap-2"><Layers size={19} className="text-blue-600"/>BOM Explosion</h1><p className="text-gray-500 text-xs">Select an OC Product line, review its exact BOM, then confirm the revision deliberately.</p></div>
      <div className="flex items-center gap-2"><label htmlFor="order" className="text-xs font-semibold">Order</label>
        <select id="order" value={orderId} onChange={e=>{setOrderId(e.target.value);setLineIndex(null);setError('');setNotice('')}} className="border rounded-lg p-2 min-w-52">
          <option value="">Select an Order</option>{(ordersData?.orders||[]).map(x=><option key={x.id} value={x.id}>{x.order_number}{x.customer_name?` · ${x.customer_name}`:''}</option>)}
        </select>
        <button disabled={!orderId||busy} onClick={()=>mutate()} className="flex items-center gap-1 border rounded-lg p-2 disabled:opacity-40"><RefreshCw size={14}/>Refresh</button>
      </div>
    </div>
    {(error||loadError)&&<div className="bg-red-50 text-red-800 border border-red-200 p-3 mt-3 rounded-lg flex gap-2"><AlertTriangle size={17}/>{error||loadError.message}</div>}
    {notice&&<div className="bg-green-50 text-green-800 border border-green-200 p-3 mt-3 rounded-lg flex gap-2"><CheckCircle2 size={17}/>{notice}</div>}
    {!orderId?<p className="p-10 text-center text-gray-500">Select a Customer Order to begin.</p>:isLoading?<p className="p-10 text-center text-gray-500">Loading OC Product lines...</p>:<>
      <div className="bg-white rounded-xl border mt-4 p-4">
        <div className="flex flex-wrap gap-4 mb-3 items-center"><strong>OC: {data?.order.order_number}</strong><span className="text-gray-500">Order Date: {data?.order.created_at?new Date(data.order.created_at).toLocaleDateString('en-IN'):'—'}</span></div>
        <h2 className="font-semibold mb-2">Saved OC Product lines</h2>
        <div className="overflow-auto"><table className="w-full text-xs text-left"><thead className="bg-gray-100"><tr>{['Line','Finished Item ID','Description','Order Qty','BOM status','Confirmation'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{(data?.lines||[]).map(x=><tr key={x.index} onClick={()=>setLineIndex(x.index)} className={`cursor-pointer border-t hover:bg-blue-50 ${lineIndex===x.index?'bg-blue-50':''}`}>
          <td className="p-2">{x.index+1}</td><td className="p-2 font-medium">{x.finished_item_id}</td><td className="p-2">{x.description}</td><td className="p-2">{fmt(x.quantity)}</td>
          <td className="p-2">{x.bom_status}</td><td className="p-2">{x.confirmed?`Confirmed · Rev ${x.confirmed_rev_no}`:'Unconfirmed'}</td>
        </tr>)}</tbody></table></div>
        {!data?.lines?.length&&<p className="text-gray-500 p-3">No finished Product lines found for this OC.</p>}
      </div>
      {line&&<div className="bg-white border rounded-xl mt-4 p-4">
        <div className="flex flex-wrap justify-between gap-3 items-start">
          <div><h2 className="font-bold">Line {line.index+1} · {line.finished_item_id}</h2><p className="text-xs text-gray-500">{line.description} · Quantity {fmt(line.quantity)} · {line.kind === 'customized'?'Customized':'Standard'}</p></div>
          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${line.confirmed?'bg-green-100 text-green-700':'bg-amber-100 text-amber-700'}`}>{line.confirmed?'Confirmed':'Unconfirmed'}</span>
        </div>
        {!line.revisions.length?<div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-lg">BOM not yet available for this exact finished Item ID. The Customer Order remains saved. Engineering must create the matching BOM in BOM Master.</div>:<>
          <div className="flex flex-wrap gap-3 items-end mt-4 border-t pt-4">
            <div><label className="block text-xs font-semibold mb-1">BOM Revision</label>
              <select disabled={line.confirmed||busy} value={line.confirmed?line.confirmed_bom_id||'':revisionId} onChange={e=>{setRevisionId(e.target.value);setSelectedComponent(null)}} className="border rounded-lg p-2 min-w-52">
                <option value="">Choose a revision</option>{line.revisions.map(r=><option key={r.id} value={r.id}>Rev {r.rev_no}{r.locked_by_oc?' · Previously used':''}</option>)}
              </select>
            </div>
            {rev&&<div className="text-xs"><span className="text-gray-500">BOM ID:</span> <code>{rev.id}</code><span className="ml-3 text-gray-500">Rev No:</span> <b>{rev.rev_no}</b></div>}
            {!line.confirmed&&<button disabled={!revisionId||busy} onClick={confirmRevision} className="bg-blue-700 text-white font-semibold px-4 py-2 rounded-lg disabled:opacity-40">Confirm BOM Revision</button>}
          </div>
          {!line.confirmed&&rev&&<div className="bg-blue-50 text-blue-800 border border-blue-200 rounded-lg px-3 py-2 mt-3 text-xs">Unconfirmed preview only. Switching revisions or leaving this page does not lock a BOM, reserve stock, or save component demand.</div>}
          {line.confirmed&&<div className="flex flex-wrap gap-3 mt-4 items-center">
            <button disabled={busy||line.units.length>0} onClick={createAssemblies} className="bg-blue-700 text-white px-4 py-2 rounded-lg disabled:opacity-40 font-semibold">Create Assembly Orders</button>
            <span className="text-xs text-gray-500">One separate Assembly Order per finished unit. Creation does not reserve or issue stock.</span>
            {line.units.length>0&&<span className="font-semibold text-green-700">{line.units.length} Assembly Orders already created</span>}
          </div>}
          {line.units.length>0&&<div className="flex flex-wrap gap-2 mt-3">{line.units.map(u=><a key={u.assembly_order_id} href={`/dashboard/assembly/assembly-orders/${u.assembly_order_id}`} className="text-blue-700 underline text-xs">Unit {u.unit_number}: {u.assembly_orders?.asm_number||u.assembly_order_id}</a>)}</div>}
          {rev&&<>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5">
              {[['Total Components',components.length],['Covered Components',coveredCount],['Shortage',shortCount]].map(([name,value])=><div key={name} className="rounded-lg border p-3"><p className="text-gray-500 text-xs">{name}</p><p className="font-bold text-xl">{value}</p></div>)}
            </div>
            <div className="flex mt-4 border-b"><button onClick={()=>setTab('structure')} className={`p-3 ${tab==='structure'?'border-b-2 border-blue-600 font-semibold':''}`}>BOM Structure</button><button onClick={()=>setTab('shortage')} className={`p-3 ${tab==='shortage'?'border-b-2 border-blue-600 font-semibold':''}`}>Shortage Summary ({shortCount})</button></div>
            <div className="overflow-x-auto mt-3"><table className="w-full min-w-[1250px] text-xs text-left"><thead className="bg-gray-100"><tr>{headers.map(h=><th key={h} className="p-2 whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody>{displayed.map(c=><tr key={`${c.line_no}-${c.id}`} onClick={()=>setSelectedComponent(c.id)} className={`border-b cursor-pointer hover:bg-blue-50 ${selectedComponent===c.id?'bg-blue-50':''}`}>
                <td className="p-2">{c.line_no}</td><td className="p-2">{c.item_name}{c.shortage_qty>0&&<span className="ml-2 text-red-700 bg-red-100 rounded px-1.5 py-0.5">Shortage</span>}</td>
                <td className="p-2 font-medium whitespace-nowrap">{c.item_code}</td><td className="p-2">{fmt(c.required_qty)}</td><td className="p-2">{c.uom||'—'}</td>
                <td className="p-2">{fmt(c.available_qty)}</td><td className="p-2">{fmt(c.reserved_qty)}</td><td className="p-2">{fmt(c.issued_qty)}</td>
                <td className="p-2 font-semibold">{fmt(c.shortage_qty)}</td><td className="p-2">{c.preferred_method||'—'}</td><td className="p-2">{line.confirmed&&String(c.item_type||'').toLowerCase()!=='packing material'&&line.units.length>0&&<button disabled={busy} onClick={e=>{e.stopPropagation();setSelectedComponent(c.id);}} className="text-blue-700 underline">Select for issue</button>}</td>
              </tr>)}</tbody></table>{!displayed.length&&<p className="p-4 text-gray-500">No component rows to display.</p>}</div>
            {chosen&&<div className="mt-4 p-4 rounded-lg border bg-gray-50"><strong>Component Details — {chosen.item_code}</strong>
              <p className="mt-2">Required {fmt(chosen.required_qty)} {chosen.uom} · Available {fmt(chosen.available_qty)} · Reserved {fmt(chosen.reserved_qty)} · Issued {fmt(chosen.issued_qty)} · Shortage {fmt(chosen.shortage_qty)}</p>
              {line.confirmed ? <div className="mt-3">
                {chosen.customer_shortage_need ? <p className="text-green-700 font-semibold">Planning-confirmed Customer Shortage</p>
                  : chosen.shortage_qty>0 ? <button disabled={busy} onClick={confirmShortage} className="bg-blue-700 text-white rounded-lg px-4 py-2 disabled:opacity-50">Confirm Customer Shortage</button>
                  : <p className="text-gray-500">No physical shortage to confirm.</p>}
              </div> : <p className="text-amber-700 mt-2">Confirm the BOM revision before confirming a Customer Shortage.</p>}
              {line.confirmed&&<p className="mt-2 text-sm">Qty to order (live): <strong>{fmt(Math.max(0,chosen.shortage_qty-(chosen.customer_shortage_need?.linked_orders?.length?chosen.customer_shortage_need.qty_to_order:0)))}</strong> {chosen.uom}</p>}
              {line.confirmed&&chosen.customer_shortage_need?.linked_orders?.map(o=><div key={`${o.kind}-${o.id}`} className="text-sm mt-2">
                Linked {o.kind==='PO'?'Purchase Order':'Work Order'}: <a className="text-blue-700 underline" href={o.kind==='PO'?`/dashboard/purchase-order/create?id=${o.id}`:`/dashboard/work-orders/${o.id}`}>{o.number}</a>
                {o.kind==='PO'&&o.remaining_to_receive!=null&&<> · Remaining to Receive: {fmt(o.remaining_to_receive)} {chosen.uom}</>}
              </div>)}
              {line.confirmed&&String(chosen.item_type||'').toLowerCase()!=='packing material'&&<div className="flex gap-2 flex-wrap mt-3">
                <button disabled={busy} onClick={()=>openStock('reserve')} className="px-3 py-2 border rounded-lg bg-white">Reserve Stock</button>
                {line.units.length>0&&<button disabled={busy} onClick={()=>openStock('issue')} className="px-3 py-2 bg-blue-700 text-white rounded-lg">Issue to Assembly</button>}
                {line.units.length>0&&<button disabled={busy} onClick={openIssueCorrections} className="px-3 py-2 border border-blue-700 text-blue-700 bg-white rounded-lg">Correct Assembly Issue</button>}
              </div>}
              <p className="text-xs text-gray-500 mt-2">Confirmation saves a Planning need only. PO/WO release stays blocked until actual source-linked coverage can be revalidated; no stock is moved.</p>
            </div>}
          </>}
        </>}
      </div>}
    </>}
    {correctionIssues&&chosen&&<div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Correct Assembly Issue">
      <div className="bg-white w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl shadow-xl p-5 space-y-4">
        <h2 className="text-lg font-bold">Correct Assembly Issue — {chosen.item_code}</h2>
        <p className="text-sm text-gray-600">OC {data?.order.order_number} · Product line {(lineIndex??0)+1} · BOM line {chosen.line_no}. Select the exact original issue for a Not completed Assembly Order.</p>
        {!correction&&<div className="space-y-2">{correctionIssues.map((x:any)=><button key={x.id} disabled={busy} onClick={()=>selectIssueForCorrection(x.id)} className="block text-left border rounded p-3 w-full hover:bg-blue-50">{x.assembly_number} · Original issue {fmt(x.quantity)} · {new Date(x.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</button>)}{!correctionIssues.length&&<p>No eligible saved issues for incomplete units.</p>}</div>}
        {correction&&<div className="space-y-3">
          <p className="font-semibold">{correction.unit.asm_number} · Original saved issue {fmt(Number(correction.issue.quantity))} · Current effective issued {fmt((correction.effective||[]).reduce((s:number,x:any)=>s+Number(x.quantity||0),0))}</p>
          <p className="text-xs text-gray-600">Reduce the effective quantity at its original stock source only. Physically returned material remains reserved for this exact OC component; Available Stock does not increase.</p>
          {(correction.effective||[]).map((e:any)=>{const source=correction.sources.find((s:any)=>s.id===e.reservation_id);return <label key={e.reservation_id} className="flex justify-between items-center gap-3 text-sm border rounded p-3"><span>{source?.source_reference||'Source not traceable'} · Current issued {fmt(Number(e.quantity))}</span><input aria-label={`New issued quantity for ${source?.source_reference||e.reservation_id}`} className="w-28 border p-2 rounded" type="number" min="0" max={e.quantity} step="0.001" value={correctionQuantities[e.reservation_id]??''} onChange={ev=>setCorrectionQuantities(v=>({...v,[e.reservation_id]:ev.target.value}))}/></label>})}
          <label className="block text-sm font-semibold">Reason (required)<textarea className="block w-full border rounded p-2 mt-1" rows={2} value={correctionReason} onChange={ev=>setCorrectionReason(ev.target.value)}/></label>
          <button disabled={busy||!correctionReason.trim()} onClick={submitCorrection} className="bg-blue-700 text-white rounded px-4 py-2 disabled:opacity-40">Confirm returned quantity</button>
        </div>}
        <button onClick={()=>{setCorrection(null);setCorrectionIssues(null)}} className="border rounded px-4 py-2">Close</button>
      </div>
    </div>}
    {stockMode&&chosen&&<div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={stockMode==='reserve'?'Reserve stock':'Issue to Assembly'}>
      <div className="bg-white w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl shadow-xl p-5">
        <h2 className="font-bold text-lg">{stockMode==='reserve'?'Reserve Stock':'Issue to Assembly'}</h2>
        <p className="text-sm text-gray-600 mt-2">OC {data?.order.order_number} · Line {(lineIndex??0)+1} · BOM Rev {line?.confirmed_rev_no} · Line {chosen.line_no}</p>
        <p className="font-medium mt-1">{chosen.item_code} — {chosen.item_name} ({chosen.uom})</p>
        {stockMode==='issue'&&<div className="mt-4"><label className="block font-semibold mb-1">Incomplete one-unit Assembly Order</label>
          <select className="border rounded p-2 w-full" value={stockUnit} onChange={e=>{setStockUnit(e.target.value);setStockRequestKey(crypto.randomUUID())}}><option value="">Select exact unit</option>
            {unitChoices.map((u:any)=>{const a=Array.isArray(u.assembly_orders)?u.assembly_orders[0]:u.assembly_orders;return <option key={u.assembly_order_id} value={u.assembly_order_id}>{a?.asm_number||u.assembly_order_id} · Unit {u.unit_number}</option>})}</select>
          <p className="text-xs text-gray-500 mt-1">Per-unit requirement: {fmt(chosen.required_qty/line!.quantity)} {chosen.uom}; server checks the selected unit's actual remaining quantity.</p></div>}
        <div className="overflow-x-auto mt-4"><table className="w-full text-xs"><thead><tr className="bg-gray-100 text-left"><th className="p-2">Posted source / GRN</th><th className="p-2">Receipt / Supplier / Heat</th><th className="p-2">{stockMode==='reserve'?'Free stock':'Unused OC reservation'}</th><th className="p-2">Qty {stockMode==='reserve'?'to reserve':'to issue'}</th></tr></thead>
          <tbody>{stockSources.map((x:any)=>{const src=stockMode==='issue'?(Array.isArray(x.inventory_stock_sources)?x.inventory_stock_sources[0]:x.inventory_stock_sources):x;return <tr key={x.id} className="border-t"><td className="p-2">{x.source_reference||src?.grn_number||'Posted source'}<div className="text-gray-500">{x.stock_source_id||x.id}</div></td><td className="p-2">{src?.receipt_date||'—'} · {src?.supplier_name||'—'} · {src?.heat_no||'—'}</td><td className="p-2">{fmt(Number(stockMode==='reserve'?x.remaining_free_qty:x.remaining_reserved_qty))}</td><td className="p-2"><input aria-label={`Quantity for ${x.id}`} type="number" min="0" step="0.001" value={stockQty[x.id]||''} onChange={e=>setStockQty(v=>({...v,[x.id]:e.target.value}))} className="w-28 border rounded p-2" /></td></tr>})}</tbody></table>
          {!stockSources.length&&<p className="p-3 text-amber-700">No eligible posted stock sources found. No transaction can be saved.</p>}
        </div>
        <div className="flex justify-end gap-2 mt-5"><button className="border rounded px-4 py-2" onClick={()=>setStockMode(null)} disabled={busy}>Cancel</button><button disabled={busy||!stockSources.length} onClick={submitStock} className="bg-blue-700 text-white rounded px-4 py-2 disabled:opacity-40">{busy?'Saving…':stockMode==='reserve'?'Confirm Reservation':'Confirm Issue'}</button></div>
      </div>
    </div>}
  </div>
}

export default BomExplosionScreen
