'use client'

import React, {useCallback,useEffect,useState} from 'react'
import {Card} from '@/components/ui/card'
import {Button} from '@/components/ui/button'
import {downloadUnitTestPdf} from '@/lib/product-unit-test-pdf'

type Line={productCode?:string;product_code?:string;productName?:string;product_name?:string;productDescription?:string;description?:string;lineType?:string;line_type?:string;productKind?:string;customizedItemId?:string;quantity?:number}
type Order={id:string;order_number:string;customer_name?:string;line_items?:Line[]}
type Unit={id:string;asm_number:string;order_id:string;oc_number:string;line_no:number;product_code:string;unit_number:number;completed:boolean;status:string}
type Report={id:string;test_kind:'flow'|'hydro';doc_no:string;attempt_no:number;fields:Record<string,string>;readings:Record<string,string>[];result:null|'Passed'|'Failed';completed_at:string|null;completed_by:string|null;created_at:string}
const flowFields=['Date','Front Clearance','Back Clearance','Impeller Diameter','Housing','Seal','Full Closed Pressure(Bar)','Inlet Pipe Dia X Thread Size','Outlet Pipe Dia X Thread Size','Seal Observation']
const hydroFields=['Pump Model','Pump Type','Total Qty','Inspected Qty','Specification','Time Duration Spec','Remarks','Special','Tested By']
const flowCols=['S.No','Flow','Pressure','Current','R Phase','Y Phase','B Phase','Power']
const hydroCols=['Pressure (Bar)','Time Duration','Remarks']
function getCode(l:Line){return l.customizedItemId||l.productCode||l.product_code||''}
function nameOf(l:Line){return l.productName||l.product_name||l.productDescription||l.description||getCode(l)}
function isComponent(l:Line){return String(l.lineType||l.line_type||'product').toLowerCase()==='component'}
function initRows(kind:'flow'|'hydro'){return Array.from({length:kind==='flow'?10:5},()=>Object.fromEntries((kind==='flow'?flowCols:hydroCols).filter(x=>x!=='S.No').map(x=>[x,''])))}

export function ProductTestingScreen(){
 const [orders,setOrders]=useState<Order[]>([])
 const [units,setUnits]=useState<Unit[]>([])
 const [orderId,setOrderId]=useState('')
 const [lineIndex,setLineIndex]=useState('')
 const [unitId,setUnitId]=useState('')
 const [kind,setKind]=useState<'flow'|'hydro'>('flow')
 const [reports,setReports]=useState<Report[]>([])
 const [eligible,setEligible]=useState(false)
 const [editing,setEditing]=useState(false)
 const [view,setView]=useState<Report|null>(null)
 const [fields,setFields]=useState<Record<string,string>>({})
 const [readings,setReadings]=useState<Record<string,string>[]>(initRows('flow'))
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [loadingUnits,setLoadingUnits]=useState(false)
 const [completion,setCompletion]=useState<Report|null>(null)
 const [result,setResult]=useState<'Passed'|'Failed'>('Passed')
 const order=orders.find(o=>o.id===orderId)
 const lines=order?.line_items||[]
 const line=lineIndex!==''?lines[Number(lineIndex)]:undefined
 const exactUnits=units.filter(u=>u.order_id===orderId&&u.line_no===Number(lineIndex)+1)
 const completedUnits=exactUnits.filter(u=>u.completed)
 const unit=completedUnits.find(u=>u.id===unitId)
 const selectedReports=reports.filter(r=>r.test_kind===kind)
 const cols=kind==='flow'?flowCols:hydroCols
 const names=kind==='flow'?flowFields:hydroFields

 useEffect(()=>{(async()=>{try {const [a,b]=await Promise.all([fetch('/api/orders'),fetch('/api/assembly/units')]); const x=await a.json(),y=await b.json();if(a.ok)setOrders(x.orders||[]);if(b.ok)setUnits(y.units||[])}catch{setError('Could not load OC or Assembly Orders.')} })()},[])
 const refreshUnits=async()=>{setLoadingUnits(true);try{const r=await fetch('/api/assembly/units');const d=await r.json();if(!r.ok)throw Error(d.error);setUnits(d.units||[])}catch(e){setError(e instanceof Error?e.message:'Could not refresh units')}finally{setLoadingUnits(false)}}
 const loadReports=useCallback(async()=>{if(!unitId){setReports([]);setEligible(false);return}try{const response=await fetch(`/api/product-testing/unit-reports?assemblyOrderId=${encodeURIComponent(unitId)}`);const data=await response.json();if(!response.ok)throw Error(data.error);setReports(data.reports||[]);setEligible(!!data.eligibleForNextProcess)}catch(e){setError(e instanceof Error?e.message:'Could not load test reports')}},[unitId])
 useEffect(()=>{loadReports()},[loadReports])
 const start=()=>{setError('');setKind(kind);setFields({});setReadings(initRows(kind));setEditing(true);setView(null)}
 const save=async()=>{if(!unit)return;setBusy(true);setError('');try{const response=await fetch('/api/product-testing/unit-reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assemblyOrderId:unit.id,testKind:kind,fields,readings})});const data=await response.json();if(!response.ok)throw Error(data.error);setEditing(false);await loadReports()}catch(e){setError(e instanceof Error?e.message:'Save failed')}finally{setBusy(false)}}
 const complete=async()=>{if(!completion)return;setBusy(true);setError('');try{const response=await fetch('/api/product-testing/unit-reports/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reportId:completion.id,result})});const data=await response.json();if(!response.ok)throw Error(data.error);setCompletion(null);setView(null);await loadReports()}catch(e){setError(e instanceof Error?e.message:'Completion failed')}finally{setBusy(false)}}
 const hasPassed=(k:'flow'|'hydro')=>reports.some(r=>r.test_kind===k&&r.result==='Passed'&&r.completed_at)
 return <div className="space-y-5">
  <header className="flex items-start justify-between gap-3"><div><h1 className="text-3xl font-bold">Product Testing</h1><p className="text-slate-600">Flow Test (TST/R/01) and Hydro Test (TST/R/02) for individually completed pump units.</p></div><Button variant="outline" disabled={loadingUnits} onClick={refreshUnits}>Refresh completed units</Button></header>
  {error&&<div role="alert" className="p-3 border border-red-300 rounded bg-red-50 text-red-800">{error}</div>}
  <Card className="p-5 grid gap-4 md:grid-cols-3">
   <label className="text-sm font-semibold">Order (OC)<select className="block w-full border rounded p-2 mt-2" value={orderId} onChange={e=>{setOrderId(e.target.value);setLineIndex('');setUnitId('');setView(null)}}><option value="">Choose OC</option>{orders.map(o=><option key={o.id} value={o.id}>{o.order_number} — {o.customer_name}</option>)}</select></label>
   <label className="text-sm font-semibold">Product / OC line<select className="block w-full border rounded p-2 mt-2" value={lineIndex} onChange={e=>{setLineIndex(e.target.value);setUnitId('');setView(null)}} disabled={!orderId}><option value="">Choose exact OC line</option>{lines.map((l,i)=><option key={i} value={i}>Line {i+1} · {isComponent(l)?'Component':'Product'} · {getCode(l)} · {nameOf(l)}</option>)}</select></label>
   <label className="text-sm font-semibold">Assembly Order / Unit<select className="block w-full border rounded p-2 mt-2" value={unitId} onChange={e=>{setUnitId(e.target.value);setView(null)}} disabled={!line||isComponent(line)}><option value="">Choose completed unit</option>{completedUnits.map(u=><option key={u.id} value={u.id}>{u.asm_number} · Unit {u.unit_number}</option>)}</select></label>
   {line&&<div className="md:col-span-3 text-sm rounded bg-slate-50 p-3">Line {Number(lineIndex)+1} · <strong>{getCode(line)}</strong> — {nameOf(line)} · Type: <strong>{isComponent(line)?'Component':'Product'}</strong></div>}
   {line&&isComponent(line)&&<p className="md:col-span-3 font-semibold">Testing not required for Component lines.</p>}
   {line&&!isComponent(line)&&completedUnits.length===0&&<p className="md:col-span-3 text-amber-800">No Completed one-unit Assembly Orders for this line. Complete Assembly first.</p>}
  </Card>
  {unit&&<>
   <Card className="p-4 space-y-2"><div className="font-semibold">{order?.order_number} · Line {Number(lineIndex)+1} · {getCode(line!)} · {unit.asm_number} · Unit {unit.unit_number}</div><div className="flex flex-wrap gap-3 text-sm">{(['flow','hydro'] as const).map(k=><span key={k}>{k==='flow'?'Flow Test':'Hydro Test'}: <strong className={hasPassed(k)?'text-green-700':'text-slate-700'}>{hasPassed(k)?'Passed':reports.filter(r=>r.test_kind===k).some(r=>r.result==='Failed')?'Failed / Retest required':reports.some(r=>r.test_kind===k)?'Not completed':'Not started'}</strong></span>)}</div><p className={eligible?'font-semibold text-green-700':'text-amber-800'}>{eligible?'Eligible for next process — both tests completed Passed.':'Not eligible for next process until both tests are completed Passed.'}</p></Card>
   <div className="flex flex-wrap gap-2">{(['flow','hydro'] as const).map(k=><Button key={k} variant={kind===k?'default':'outline'} onClick={()=>{setKind(k);setEditing(false);setView(null)}}>{k==='flow'?'Flow Test · TST/R/01':'Hydro Test · TST/R/02'}</Button>)}</div>
   <div className="flex justify-between items-center"><h2 className="text-lg font-bold">{kind==='flow'?'Flow Test':'Hydro Test'} — saved attempts</h2><Button disabled={editing||reports.some(r=>r.test_kind===kind&&r.result===null)||hasPassed(kind)} onClick={start}>New {kind==='flow'?'Flow':'Hydro'} Test</Button></div>
   {selectedReports.length===0&&<Card className="p-6 text-slate-500">No attempts saved for this unit and test.</Card>}
   {selectedReports.map(r=><Card className="p-4 flex flex-wrap items-center justify-between gap-3" key={r.id}><div><strong>Attempt {r.attempt_no}</strong><div className="text-sm text-slate-500">{r.doc_no} · {r.result?`Completed ${r.result}`:'Not completed'} · {new Date(r.created_at).toLocaleString()}</div></div><Button variant="outline" onClick={()=>{setEditing(false);setView(r)}}>View / Download</Button></Card>)}
   {(editing||view)&&<Card className="p-5 space-y-4"><div className="flex flex-wrap justify-between items-center gap-2"><h3 className="font-bold">{editing?'New ':''}{editing?(kind==='flow'?'Flow Test':'Hydro Test'):view?.test_kind==='flow'?'Flow Test':'Hydro Test'} — {editing?(kind==='flow'?'TST/R/01':'TST/R/02'):view?.doc_no}</h3><Button variant="outline" onClick={()=>{setEditing(false);setView(null)}}>Close</Button></div><p className="text-sm text-slate-600">{order?.order_number} · Line {Number(lineIndex)+1} · {unit.asm_number} · Unit {unit.unit_number} (saved unit identity; not Pump Sr No.)</p>
   <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{(editing?names:(view?.test_kind==='flow'?flowFields:hydroFields)).map(name=><label key={name} className="text-xs font-semibold">{name}<input className="block w-full border rounded p-2 mt-1 text-sm" value={editing?fields[name]||'':view?.fields?.[name]||''} disabled={!editing} onChange={e=>setFields(prev=>({...prev,[name]:e.target.value}))}/></label>)}</div>
   <div className="overflow-x-auto"><table className="w-full text-xs border-collapse"><thead><tr>{(editing?cols:(view?.test_kind==='flow'?flowCols:hydroCols)).map(c=><th className="border p-2 bg-slate-100" key={c}>{c}</th>)}</tr></thead><tbody>{(editing?readings:view?.readings||[]).map((r,i)=><tr key={i}>{(editing?cols:(view?.test_kind==='flow'?flowCols:hydroCols)).map(c=><td className="border p-1" key={c}>{c==='S.No'?i+1:<input disabled={!editing} className="w-full min-w-20 p-1" value={r[c]||''} onChange={e=>setReadings(prev=>prev.map((row,j)=>i===j?{...row,[c]:e.target.value}:row))}/>}</td>)}</tr>)}</tbody></table></div>
   {editing?<div className="flex gap-2"><Button variant="outline" onClick={()=>setReadings(r=>[...r,Object.fromEntries(cols.filter(x=>x!=='S.No').map(c=>[c,'']))])}>Add Row</Button><Button onClick={save} disabled={busy}>{busy?'Saving...':kind==='flow'?'Save Test Report':'Save Hydro Test Report'}</Button></div>:view&&<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>downloadUnitTestPdf({report:view,oc:order?.order_number||'',product:getCode(line!),lineNo:Number(lineIndex)+1,assemblyNo:unit.asm_number,unitNo:unit.unit_number})}>Download A4 PDF</Button>{!view.completed_at&&<Button onClick={()=>{setCompletion(view);setResult('Passed')}}>Complete Test</Button>}<span className="text-sm text-slate-600 self-center">{view.result?`${view.result} · ${view.completed_at} · User ${view.completed_by}`:'Saved — Not completed'}</span></div>}
   </Card>}
  </>}
  {completion&&<div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"><Card className="max-w-lg w-full p-6 space-y-4"><h2 className="text-lg font-bold">Complete {completion.test_kind==='flow'?'Flow Test':'Hydro Test'}</h2><p className="text-sm">{order?.order_number} · {unit?.asm_number} · Unit {unit?.unit_number} · Attempt {completion.attempt_no}</p><p>Manually confirm the test result. Measurements will not calculate Pass automatically.</p><select className="border p-2 rounded w-full" value={result} onChange={e=>setResult(e.target.value as 'Passed'|'Failed')}><option value="Passed">Passed</option><option value="Failed">Failed</option></select><div className="flex gap-2"><Button onClick={complete} disabled={busy}>Confirm Completion</Button><Button variant="outline" onClick={()=>setCompletion(null)}>Cancel</Button></div></Card></div>}
 </div>
}
