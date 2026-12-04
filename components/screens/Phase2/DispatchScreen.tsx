'use client'

import React, { useState, useCallback } from 'react'
import useSWR from 'swr'
import { useRouter } from 'next/navigation'
import {
  Truck, Plus, Search, CheckCircle2, Clock, X,
  PackageOpen, Send, MapPin, FileText, RefreshCw,
} from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

const STATUS_OPTIONS = ['All', 'Draft', 'Ready for Dispatch', 'Packing', 'Dispatch Documents', 'Transport', 'Dispatched', 'In Transit', 'Delivered', 'Closed', 'Cancelled']
const TRANSPORT_MODES = ['Road', 'Rail', 'Air', 'Courier', 'Sea']

const STATUS_COLORS: Record<string, string> = {
  'Draft':              'bg-gray-100 text-gray-600',
  'Ready':              'bg-blue-100 text-blue-700',
  'Ready for Dispatch': 'bg-blue-100 text-blue-700',
  'Packing':            'bg-cyan-100 text-cyan-700',
  'Dispatch Documents': 'bg-violet-100 text-violet-700',
  'Transport':          'bg-orange-100 text-orange-700',
  'Dispatched':         'bg-yellow-100 text-yellow-700',
  'In Transit':         'bg-indigo-100 text-indigo-700',
  'Delivered':          'bg-green-100 text-green-700',
  'Closed':             'bg-gray-200 text-gray-600',
  'Cancelled':          'bg-red-100 text-red-700',
}

type Dispatch = {
  id: string
  do_number: string
  order_number: string | null
  customer_name: string | null
  customer_po_number: string | null
  wo_number: string | null
  asm_number: string | null
  component_code: string | null
  component_name: string | null
  uom: string | null
  dispatch_qty: number
  dispatch_date: string | null
  delivery_address: string | null
  transport_mode: string | null
  transporter_name: string | null
  vehicle_number: string | null
  lr_number: string | null
  lr_date: string | null
  expected_delivery_date: string | null
  invoice_number: string | null
  invoice_date: string | null
  invoice_value: number
  eway_bill_number: string | null
  packing_list_no: string | null
  status: string
  remarks: string | null
}

type NewDispatchForm = {
  order_id: string
  order_number: string
  customer_name: string
  customer_po_number: string
  work_order_id: string
  wo_number: string
  assembly_order_id: string
  asm_number: string
  component_code: string
  component_name: string
  uom: string
  dispatch_qty: number
  delivery_address: string
  transport_mode: string
  transporter_name: string
  vehicle_number: string
  lr_number: string
  lr_date: string
  expected_delivery_date: string
  invoice_number: string
  invoice_date: string
  invoice_value: number
  eway_bill_number: string
  packing_list_no: string
  remarks: string
}

const EMPTY_FORM: NewDispatchForm = {
  order_id: '', order_number: '', customer_name: '', customer_po_number: '',
  work_order_id: '', wo_number: '', assembly_order_id: '', asm_number: '',
  component_code: '', component_name: '', uom: 'Nos', dispatch_qty: 0,
  delivery_address: '', transport_mode: 'Road', transporter_name: '',
  vehicle_number: '', lr_number: '', lr_date: '', expected_delivery_date: '',
  invoice_number: '', invoice_date: '', invoice_value: 0,
  eway_bill_number: '', packing_list_no: '', remarks: '',
}

export function DispatchScreen() {
  const router = useRouter()
  const [statusFilter, setStatusFilter] = useState('All')
  const [search,       setSearch]       = useState('')
  const [showNew,      setShowNew]      = useState(false)
  const [form,         setForm]         = useState<NewDispatchForm>(EMPTY_FORM)
  const [saving,       setSaving]       = useState(false)

  const params = new URLSearchParams()
  if (statusFilter !== 'All') params.set('status', statusFilter)
  if (search) params.set('search', search)

  const { data, mutate } = useSWR(`/api/dispatch?${params}`, fetcher, { refreshInterval: 20000 })
  const dispatches: Dispatch[] = data?.dispatches ?? []
  const kpis = data?.kpis ?? {}

  // Fetch assembly orders (completed) to pre-fill dispatch form
  const { data: asmData } = useSWR('/api/assembly?status=Completed&page_size=100', fetcher)
  const asmOrders = asmData?.assemblies ?? []

  const handleCreate = useCallback(async () => {
    if (!form.component_name || form.dispatch_qty <= 0) return
    setSaving(true)
    try {
      const r = await fetch('/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await r.json()
      if (json.dispatch) {
        setShowNew(false)
        setForm(EMPTY_FORM)
        mutate()
        router.push(`/dashboard/dispatch/${json.dispatch.id}`)
      }
    } finally {
      setSaving(false)
    }
  }, [form, mutate, router])

  return (
    <div className="h-full flex flex-col bg-gray-50">
      {/* Page header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Dispatch Orders</h1>
            <p className="text-sm text-gray-500 mt-0.5">Finished goods dispatch &amp; delivery tracking</p>
          </div>
          <button
            onClick={() => setShowNew(true)}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> New Dispatch Order
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-6 gap-3 mb-4">
          {[
            { label: 'Total Orders',   val: kpis.total      ?? 0, color: 'text-gray-800'   },
            { label: 'Ready',          val: kpis.ready      ?? 0, color: 'text-blue-600'   },
            { label: 'Dispatched',     val: kpis.dispatched ?? 0, color: 'text-yellow-600' },
            { label: 'In Transit',     val: kpis.in_transit ?? 0, color: 'text-indigo-600' },
            { label: 'Delivered',      val: kpis.delivered  ?? 0, color: 'text-green-600'  },
            { label: 'Closed',         val: kpis.closed     ?? 0, color: 'text-gray-500'   },
          ].map(k => (
            <div key={k.label} className="bg-gray-50 border border-gray-100 rounded-lg px-4 py-3">
              <div className={`text-2xl font-bold ${k.color}`}>{k.val}</div>
              <div className="text-xs text-gray-500 mt-0.5">{k.label}</div>
            </div>
          ))}
        </div>

        {/* Search + filter */}
        <div className="flex gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search DO no, customer, component..."
              className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="border border-gray-200 rounded-lg text-sm px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {STATUS_OPTIONS.map(s => <option key={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {dispatches.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-gray-400">
            <Truck className="w-12 h-12 mb-3 opacity-30" />
            <p className="text-base font-medium">No dispatch orders found</p>
            <p className="text-sm mt-1">Create a new dispatch order to get started</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
              <tr>
                {['Dispatch Note No', 'Customer / Consignee', 'Product / Component', 'Qty', 'Dispatch Date', 'Transporter', 'LR / AWB No', 'Expected Delivery', 'Status', ''].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {dispatches.map((d: Dispatch) => (
                <tr
                  key={d.id}
                  onClick={() => router.push(`/dashboard/dispatch/${d.id}`)}
                  className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 font-semibold text-blue-600 whitespace-nowrap">{d.do_number}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{d.customer_name ?? '—'}</div>
                    <div className="text-xs text-gray-400">{d.customer_po_number ?? d.order_number ?? '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-800">{d.component_name ?? '—'}</div>
                    <div className="text-xs text-gray-400 font-mono">{d.component_code ?? ''}</div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-gray-800 whitespace-nowrap">{d.dispatch_qty} <span className="text-xs font-normal text-gray-400">{d.uom ?? 'Nos'}</span></td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{d.dispatch_date ? new Date(d.dispatch_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                  <td className="px-4 py-3 text-gray-600">{d.transporter_name ?? '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">{d.lr_number ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{d.expected_delivery_date ? new Date(d.expected_delivery_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${STATUS_COLORS[d.status] ?? 'bg-gray-100 text-gray-600'}`}>{d.status}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs text-blue-600 font-medium hover:underline">View →</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* New Dispatch modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h2 className="text-base font-bold text-gray-900">New Dispatch Order</h2>
              <button onClick={() => setShowNew(false)} className="text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {/* ASM picker */}
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Assembly Order (Completed)</label>
                <select
                  value={form.assembly_order_id}
                  onChange={e => {
                    const a = asmOrders.find((x: { id: string; asm_number: string; wo_number: string; work_order_id: string; order_number: string; customer_name: string; component_code: string; component_name: string; uom: string; assembly_qty: number }) => x.id === e.target.value)
                    setForm(f => ({
                      ...f,
                      assembly_order_id: a?.id             ?? '',
                      asm_number:        a?.asm_number      ?? '',
                      wo_number:         a?.wo_number       ?? '',
                      work_order_id:     a?.work_order_id   ?? '',
                      order_number:      a?.order_number    ?? '',
                      customer_name:     a?.customer_name   ?? '',
                      component_code:    a?.component_code  ?? '',
                      component_name:    a?.component_name  ?? '',
                      uom:               a?.uom             ?? 'Nos',
                      dispatch_qty:      a?.assembly_qty    ?? 0,
                    }))
                  }}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                >
                  <option value="">— Select Assembly Order —</option>
                  {asmOrders.map((a: { id: string; asm_number: string; component_name: string }) => (
                    <option key={a.id} value={a.id}>{a.asm_number} — {a.component_name}</option>
                  ))}
                </select>
              </div>

              {[
                { label: 'Customer Name',     key: 'customer_name' as const,          type: 'text'   },
                { label: 'Customer PO No.',   key: 'customer_po_number' as const,     type: 'text'   },
                { label: 'Component Code',    key: 'component_code' as const,         type: 'text'   },
                { label: 'Component Name',    key: 'component_name' as const,         type: 'text'   },
                { label: 'Dispatch Qty',      key: 'dispatch_qty' as const,           type: 'number' },
                { label: 'Invoice Number',    key: 'invoice_number' as const,         type: 'text'   },
                { label: 'Invoice Date',      key: 'invoice_date' as const,           type: 'date'   },
                { label: 'Invoice Value (₹)', key: 'invoice_value' as const,          type: 'number' },
                { label: 'E-Way Bill',        key: 'eway_bill_number' as const,       type: 'text'   },
                { label: 'Packing List No.',  key: 'packing_list_no' as const,        type: 'text'   },
                { label: 'LR Number',         key: 'lr_number' as const,             type: 'text'   },
                { label: 'LR Date',           key: 'lr_date' as const,               type: 'date'   },
                { label: 'Exp. Delivery Date',key: 'expected_delivery_date' as const, type: 'date'   },
                { label: 'Vehicle Number',    key: 'vehicle_number' as const,         type: 'text'   },
                { label: 'Transporter Name',  key: 'transporter_name' as const,       type: 'text'   },
              ].map(({ label, key, type }) => (
                <div key={key}>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">{label}</label>
                  <input
                    type={type}
                    value={String(form[key])}
                    onChange={e => setForm(f => ({ ...f, [key]: type === 'number' ? parseFloat(e.target.value) || 0 : e.target.value }))}
                    className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                </div>
              ))}

              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Transport Mode</label>
                <select value={form.transport_mode} onChange={e => setForm(f => ({ ...f, transport_mode: e.target.value }))}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400">
                  {TRANSPORT_MODES.map(m => <option key={m}>{m}</option>)}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Delivery Address</label>
                <textarea value={form.delivery_address}
                  onChange={e => setForm(f => ({ ...f, delivery_address: e.target.value }))}
                  rows={2}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Remarks</label>
                <textarea value={form.remarks}
                  onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))}
                  rows={2}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-200">
              <button onClick={() => setShowNew(false)} className="px-4 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button onClick={handleCreate} disabled={saving || !form.component_name || form.dispatch_qty <= 0}
                className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded hover:bg-blue-700 disabled:opacity-40 transition-colors">
                {saving ? 'Creating...' : 'Create Dispatch Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
