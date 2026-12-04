'use client'
import React,{useCallback,useEffect,useState} from 'react'
import Link from 'next/link'
import {Bell} from 'lucide-react'
type Notice={id:string;report_id:string;action_id:string|null;message:string;read_at:string|null;created_at:string}
export function FlashNotificationBell(){
 const [items,setItems]=useState<Notice[]>([])
 const [open,setOpen]=useState(false)
 const load=useCallback(async()=>{
  try{const r=await fetch('/api/flash-reports/notifications',{cache:'no-store'});if(!r.ok)return;const d=await r.json();setItems(d.notifications||[])}catch{}
 },[])
 useEffect(()=>{load();const i=setInterval(load,45000);return()=>clearInterval(i)},[load])
 const unread=items.filter(n=>!n.read_at).length
 const mark=async(id:string)=>{
  try{await fetch('/api/flash-reports/notifications',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});await load()}catch{}
 }
 return <div className="relative"><button type="button" aria-label={`Flash notifications${unread?` (${unread} unread)`:''}`} onClick={()=>setOpen(v=>!v)} className="relative flex items-center gap-2 px-3 py-2 rounded hover:bg-slate-700 text-slate-200 text-sm w-full"><Bell className="w-5 h-5 flex-shrink-0"/><span>Flash alerts</span>{unread>0&&<span className="ml-auto text-xs bg-blue-600 text-white rounded-full px-2">{unread}</span>}</button>
 {open&&<div className="absolute left-0 bottom-12 z-[100] w-80 max-h-80 overflow-y-auto bg-white text-slate-900 border shadow-xl rounded-lg p-2"><strong className="block px-2 py-2">Flash Notifications</strong>{!items.length&&<p className="p-2 text-xs text-slate-500">No Flash alerts.</p>}{items.map(n=><Link key={n.id} href={`/dashboard/flash-reports?report=${encodeURIComponent(n.report_id)}${n.action_id?`&action=${encodeURIComponent(n.action_id)}`:''}`} onClick={()=>{mark(n.id);setOpen(false)}} className={`block p-2 text-xs border-t hover:bg-slate-100 ${!n.read_at?'font-semibold bg-blue-50':''}`}>{n.message}<span className="block text-slate-400 mt-1">{new Date(n.created_at).toLocaleString()}</span></Link>)}</div>}
 </div>
}
