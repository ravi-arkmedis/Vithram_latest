'use client'
import React,{useCallback,useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'
import {AlertCircle,Loader2,RefreshCw} from 'lucide-react'

type Person={id:string;name:string;email:string;department:string;canApprove?:boolean}
type Action={id:string;department:string;assigned_to:string;instructions:string;status:string;completion_note:string|null;reported_by:string|null;confirmed_by:string|null;reported_at:string|null;confirmed_at:string|null}
type Detail={report:any;actions:Action[];events:any[];names:Record<string,string>;jobOrder:any;reviewPoints:{id:string;point_no:number;detail:string}[];coreMembers:{seat:string;user_id:string|null}[];approvals:{id:string;stage:string;round_no:number;seat:string;member_id:string;decision:string;comment:string|null;decided_at:string}[]}
const field='w-full border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-900 bg-white'
export function FlashWorkflowPanel({id,users,me,onRefresh}:{id:string;users:Person[];me:string;onRefresh:()=>void}){
 const [detail,setDetail]=useState<Detail|null>(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [department,setDepartment]=useState('')
 const [assignee,setAssignee]=useState('')
 const [instructions,setInstructions]=useState('')
 const [notes,setNotes]=useState<Record<string,string>>({})
 const [meetingPoint,setMeetingPoint]=useState('')
 const [rootCause,setRootCause]=useState('Supply')
 const [reviewMode,setReviewMode]=useState('Friday Meeting')
 const [reviewDate,setReviewDate]=useState('')
 const [reviewSummary,setReviewSummary]=useState('')
 const [decisionComment,setDecisionComment]=useState('')
 const [sendBack,setSendBack]=useState('')
 const [approver,setApprover]=useState('')
 const refresh=useCallback(async()=>{
  try{const r=await fetch(`/api/flash-reports/${encodeURIComponent(id)}`,{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);setDetail(j);setError('')}
  catch(e:any){setError(e.message||'Failed to load Flash')}
 },[id])
 useEffect(()=>{refresh()},[refresh])
 const mutate=async(action:string,extra:Record<string,unknown>={})=>{
  setBusy(true);setError('');setNotice('')
  try{
   const r=await fetch(`/api/flash-reports/${encodeURIComponent(id)}/workflow`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra})})
   const j=await r.json();if(!r.ok)throw Error(j.error||'Action failed')
   setNotice('Saved successfully');setInstructions('');setDepartment('');setAssignee('');setMeetingPoint('');setDecisionComment('');setSendBack('');setNotes({})
   await refresh();onRefresh()
  }catch(e:any){setError(e.message||'Action failed')}
  finally{setBusy(false)}
 }
 if(!detail)return <div className="p-4 text-sm text-slate-600">{error||'Loading actions and approvals...'}</div>
 const {report,actions,events,names,jobOrder,reviewPoints=[],coreMembers=[],approvals=[]}=detail
 const coordinator=report.coordinator_id===me
 const mySeat=coreMembers.find(m=>m.user_id===me)?.seat
 const reviewVotes=approvals.filter(a=>a.stage==='Review'&&a.round_no===report.review_round&&a.decision==='Approved')
 const closureVotes=approvals.filter(a=>a.stage==='Closure'&&a.round_no===report.closure_round&&a.decision==='Approved')
 const reviewed=report.review_state==='Approved'
 const myReviewVote=reviewVotes.some(a=>a.member_id===me)
 const myClosureVote=closureVotes.some(a=>a.member_id===me)
 const ready=actions.length>0&&actions.every(a=>a.status==='Confirmed')

 return <section className="mt-5 border-t pt-5 space-y-5 text-sm text-slate-800 print:hidden">
  <div className="flex justify-between items-center gap-3"><div><h3 className="font-bold text-lg">Actions & Approval</h3><p className="text-slate-500">Status: <strong>{report.status||'Open'}</strong> · Coordinator: {names[report.coordinator_id]||'—'}</p></div><Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="w-4 h-4 mr-1"/>Refresh</Button></div>
  {jobOrder&&<p className="rounded bg-slate-50 p-3">Related JO: <a className="underline text-blue-700" href={`/dashboard/job-order/${encodeURIComponent(jobOrder.id)}`}>{jobOrder.jo_number}</a> · {jobOrder.component_name||jobOrder.operation_name||'—'} · Parent WO: {(jobOrder.work_orders as any)?.wo_number||'—'} <span className="text-slate-500">(subject to existing JO access)</span></p>}
  {report.related_job_order_id&&!jobOrder&&<p className="text-amber-800">Linked JO cannot be resolved. No work order has been inferred.</p>}
  {error&&<p className="p-3 bg-red-50 text-red-800 flex gap-2"><AlertCircle className="w-4 h-4"/>{error}</p>}
  {notice&&<p className="text-green-700">{notice}</p>}
  {(reviewPoints.length>0||approvals.length>0)&&<details className="rounded-lg border p-4"><summary className="cursor-pointer font-semibold">Historical Core Team review records</summary><p className="text-slate-500 mt-2">Retained for previously reviewed reports. New Flash actions do not require Core Team review.</p>{reviewPoints.map(pt=><p key={pt.id}>{pt.point_no}. {pt.detail}</p>)}{approvals.map(a=><p key={a.id}>{a.stage} · {a.decision} · {names[a.member_id]||a.seat}</p>)}</details>}
  <div className="space-y-3">
   {actions.length===0&&<p className="text-slate-500">No actions assigned yet.</p>}
   {actions.map(a=><div key={a.id} id={`flash-action-${a.id}`} className="rounded-lg border p-3 space-y-2">
    <div className="flex justify-between flex-wrap gap-2"><strong>{a.department} · {names[a.assigned_to]||a.assigned_to}</strong><span className="text-slate-600">{a.status}</span></div>
    <p className="whitespace-pre-wrap">{a.instructions}</p>
    {a.completion_note&&<p className="bg-slate-50 rounded p-2">Reported: {a.completion_note}<span className="block text-xs text-slate-500">By {names[a.reported_by||'']||'—'} · {a.reported_at?new Date(a.reported_at).toLocaleString():'—'}</span></p>}
    {a.confirmed_by&&<p className="text-green-700">Confirmed by {names[a.confirmed_by]||a.confirmed_by} · {a.confirmed_at?new Date(a.confirmed_at).toLocaleString():''}</p>}
    {report.status==='Open'&&a.status==='Assigned'&&a.assigned_to===me&&<div className="space-y-2"><textarea className={field} placeholder="What did you do?" value={notes[a.id]||''} onChange={e=>setNotes(v=>({...v,[a.id]:e.target.value}))}/><Button size="sm" disabled={busy||!notes[a.id]?.trim()} onClick={()=>mutate('report_done',{action_id:a.id,detail:notes[a.id]})}>Report done</Button></div>}
    {report.status==='Open'&&coordinator&&a.status==='Reported Done'&&<Button size="sm" disabled={busy} onClick={()=>mutate('confirm_action',{action_id:a.id})}>Confirm action</Button>}
   </div>)}
  </div>
  {coordinator&&report.status==='Open'&&<div className="border rounded-lg p-4 space-y-3"><h4 className="font-semibold">Add Action</h4><div className="grid grid-cols-1 md:grid-cols-2 gap-2"><input className={field} value={department} onChange={e=>setDepartment(e.target.value)} placeholder="Department"/><select className={field} value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Select assigned employee</option>{users.map(p=><option key={p.id} value={p.id}>{p.name||p.email} — {p.department}</option>)}</select></div><textarea className={field} value={instructions} onChange={e=>setInstructions(e.target.value)} placeholder="What needs to be done?"/><Button size="sm" disabled={busy||!department.trim()||!assignee||!instructions.trim()} onClick={()=>mutate('add_action',{department,user_id:assignee,detail:instructions})}>Add Action</Button></div>}
  {coordinator&&report.status==='Open'&&<div className="border rounded-lg p-4 space-y-3"><h4 className="font-semibold">Request Approval & Closure</h4><p className="text-slate-500">At least one action and every action confirmed are required. Select one authorized approver (not requester or coordinator).</p><select className={field} value={approver} onChange={e=>setApprover(e.target.value)}><option value="">Select eligible approver</option>{users.filter(u=>u.canApprove&&u.id!==report.created_by&&u.id!==report.coordinator_id).map(u=><option key={u.id} value={u.id}>{u.name||u.email}</option>)}</select><Button size="sm" disabled={busy||!ready||!approver} onClick={()=>mutate('request_approval',{user_id:approver})}>Send Approval Request</Button></div>}
  {report.status==='Awaiting Approval'&&<div className="border rounded-lg p-4 space-y-3"><h4 className="font-semibold">Awaiting Selected Approver</h4><p>Requested from {names[report.approver_id]||'selected user'}</p>{report.approver_id===me&&users.some(u=>u.id===me&&u.canApprove)&&<><textarea className={field} value={sendBack} onChange={e=>setSendBack(e.target.value)} placeholder="Reason required to send back"/><div className="flex gap-2"><Button size="sm" disabled={busy} onClick={()=>mutate('approve_close')}>Approve & Close</Button><Button variant="outline" size="sm" disabled={busy||!sendBack.trim()} onClick={()=>mutate('send_back',{detail:sendBack})}>Send Back</Button></div></>}</div>}
  {report.status==='Closed'&&<p className="text-green-700 font-semibold">Closed · Approved by {report.approved_by} · {report.approved_at?new Date(report.approved_at).toLocaleString():''}</p>}
  <details className="border-t pt-3"><summary className="cursor-pointer font-semibold">Activity history ({events.length})</summary><div className="space-y-2 py-2">{events.map(e=><div className="text-xs border-b py-1" key={e.id}>{new Date(e.created_at).toLocaleString()} · {names[e.actor_id]||e.actor_id} · {e.event_type}{e.detail?` — ${e.detail}`:''}</div>)}</div></details>
 </section>
}
