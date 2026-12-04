 'use client'
import React,{useMemo,useState} from 'react'
import Link from 'next/link'
import useSWR from 'swr'
const fetcher=async(u:string)=>{const r=await fetch(u);const j=await r.json();if(!r.ok)throw Error(j.error||'Could not load units');return j}
type Unit={id:string;asm_number:string;oc_number:string;line_no:number;product_code:string;product_name:string;unit_number:number;completed:boolean}
export default function AssemblyOrdersPage(){
 const {data,error,isLoading}=useSWR<{units:Unit[]}>('/api/assembly/units',fetcher)
 const [search,setSearch]=useState(''),[oc,setOc]=useState(''),[product,setProduct]=useState(''),[completion,setCompletion]=useState(''),[sort,setSort]=useState('asm')
 const all=data?.units||[]
 const rows=useMemo(()=>all.filter(x=>{
 const q=search.trim().toLowerCase();return (!q||[x.asm_number,x.oc_number,x.product_code,x.product_name].some(v=>String(v).toLowerCase().includes(q)))&&(!oc||x.oc_number===oc)&&(!product||x.product_code===product)&&(!completion||(completion==='completed'?x.completed:!x.completed))
 }).sort((a,b)=>sort==='unit'?a.unit_number-b.unit_number||a.asm_number.localeCompare(b.asm_number):a.asm_number.localeCompare(b.asm_number)),[all,search,oc,product,completion,sort])
 return <main className="p-6 bg-gray-50 min-h-screen text-gray-900"><div className="bg-white border rounded-xl p-5"><h1 className="font-bold text-xl">Assembly Orders</h1><p className="text-sm text-gray-600 mt-1">Saved one-unit orders from confirmed Customer Order BOM lines. Orders are created only in BOM Explosion.</p>
 <div className="flex flex-wrap gap-3 my-5"><input aria-label="Search Assembly Orders" placeholder="Search Assembly No., OC or Product" value={search} onChange={e=>setSearch(e.target.value)} className="border rounded-md px-3 py-2 min-w-64"/>
 <select aria-label="Filter OC" className="border rounded-md px-2" value={oc} onChange={e=>setOc(e.target.value)}><option value="">All OCs</option>{[...new Set(all.map(x=>x.oc_number))].sort().map(x=><option key={x}>{x}</option>)}</select>
 <select aria-label="Filter Product" className="border rounded-md px-2" value={product} onChange={e=>setProduct(e.target.value)}><option value="">All Products</option>{[...new Set(all.map(x=>x.product_code))].sort().map(x=><option key={x}>{x}</option>)}</select>
 <select aria-label="Filter Completion" className="border rounded-md px-2" value={completion} onChange={e=>setCompletion(e.target.value)}><option value="">All completion</option><option value="pending">Not completed</option><option value="completed">Completed</option></select>
 <select aria-label="Sort Orders" className="border rounded-md px-2" value={sort} onChange={e=>setSort(e.target.value)}><option value="asm">Assembly Order No.</option><option value="unit">Unit No.</option></select></div>
 {error&&<p role="alert" className="text-red-700">{error.message}</p>}{isLoading&&<p>Loading saved unit orders…</p>}
 <div className="overflow-x-auto"><table className="min-w-full text-sm text-left"><thead className="bg-gray-100"><tr>{['Assembly Order No.','OC No. / Product line','Product','Unit No.','Completion','Action'].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{rows.map(x=><tr key={x.id} className="border-t"><td className="p-3 font-medium">{x.asm_number}</td><td className="p-3">{x.oc_number} / Line {x.line_no}</td><td className="p-3">{x.product_code}<div className="text-gray-500">{x.product_name}</div></td><td className="p-3">Unit {x.unit_number}</td><td className="p-3"><span className={x.completed?'inline-flex rounded-full px-2.5 py-1 bg-green-100 text-green-800 font-semibold':'inline-flex rounded-full px-2.5 py-1 bg-gray-100 text-gray-700 font-semibold'}>{x.completed?'Completed':'Not completed'}</span></td><td className="p-3"><Link href={`/dashboard/assembly/assembly-orders/${x.id}`} className="text-blue-700 underline">View</Link></td></tr>)}</tbody></table>{!isLoading&&!rows.length&&<p className="text-gray-500 p-6 text-center">No saved one-unit Assembly Orders match.</p>}</div></div></main>
}
