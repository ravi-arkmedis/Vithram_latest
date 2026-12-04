'use client'

import React, { useState, useCallback } from 'react'
import useSWR from 'swr'
import {
  Package, ArrowUpDown, CheckCircle2, Clock, Truck,
  ChevronRight, AlertCircle, RefreshCw, CornerDownLeft,
  ClipboardList, XCircle, Unlock,
} from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

type JO = {
  id: string
  jo_number: string
  jo_date: string
  status: string
  priority: string
  wo_number: string | null
  component_code: string | null
  component_name: string | null
  uom: string | null
  job_order_qty: number
  issued_qty: number
  returned_qty: number
  operation_name: string | null
  vendor_name: string | null
  material_issue_date: string | null
  expected_return_date: string | null
  material_issue_status: string
  material_return_status: string
  actual_return_date: string | null
  return_dc_number: string | null
  return_remarks: string | null
  materials: MaterialRow[]
}

type MaterialRow = {
  id: string
  material_code: string | null
  description: string | null
  qty: number
  uom: string | null
  condition: string | null
  issue_date: string | null
}

type VendorReturn = {
  id: string
  jo_number: string
  returned_qty: number
  return_date: string
  dc_number: string | null
  qc_status: string
  next_operation_unlocked: boolean
  qc_reject_reason: string | null
}

const STATUS_COLORS: Record<string, string> = {
  'Not Issued':       'bg-gray-100 text-gray-600',
  'Partially Issued': 'bg-amber-100 text-amber-700',
  'Issued':           'bg-blue-100 text-blue-700',
  'Pending':          'bg-gray-100 text-gray-600',
  'Partially Returned': 'bg-amber-100 text-amber-700',
  'Returned':         'bg-green-100 text-green-700',
  'Accepted':         'bg-green-100 text-green-700',
  'Rejected':         'bg-red-100 text-red-700',
}

export default function JOMaterialIssueScreen() {
  const [search, setSearch]         = useState('')
  const [issueFilter, setIssueFilter] = useState('All')
  const [selectedJO, setSelectedJO] = useState<JO | null>(null)

  // Issue modal state
  const [issueModal, setIssueModal] = useState(false)
  const [issueQty, setIssueQty]     = useState('')
  const [issueDate, setIssueDate]   = useState(new Date().toISOString().split('T')[0])
  const [saving, setSaving]         = useState(false)

  // Return modal state
  const [returnModal, setReturnModal] = useState(false)
  const [returnQty, setReturnQty]     = useState('')
  const [returnDate, setReturnDate]   = useState(new Date().toISOString().split('T')[0])
  const [returnDC, setReturnDC]       = useState('')
  const [returnVehicle, setReturnVehicle] = useState('')
  const [returnDestination, setReturnDestination] = useState('Next Operation')
  const [returnRemarks, setReturnRemarks] = useState('')

  const params = new URLSearchParams()
  if (search)                          params.set('search', search)
  if (issueFilter && issueFilter !== 'All') params.set('issue_status', issueFilter)

  const { data, mutate } = useSWR(`/api/jo-material-issue?${params}`, fetcher, { refreshInterval: 30000 })
  const returnsKey = selectedJO ? `/api/jo-vendor-returns?jo_id=${selectedJO.id}` : null
  const { data: returnsData, mutate: mutateReturns } = useSWR(
    returnsKey,
    fetcher,
    { refreshInterval: 10000 }
  )

  const jos: JO[]            = data?.jobOrders ?? []
  const kpis                 = data?.kpis ?? {}
  const returns: VendorReturn[] = returnsData?.returns ?? []

  // ── QC Pass / Fail a vendor return ───────────────────────
  const handleQCReturn = useCallback(async (returnId: string, qc_status: 'Accepted' | 'Rejected', rejectReason?: string) => {
    setSaving(true)
    try {
      await fetch('/api/jo-vendor-returns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: returnId, qc_status, qc_reject_reason: rejectReason ?? null }),
      })
      mutateReturns()
      mutate()
    } finally {
      setSaving(false)
    }
  }, [mutateReturns, mutate])

  // ── Issue material ────────────────────────────────────────
  const handleIssue = useCallback(async () => {
    if (!selectedJO || !issueQty) return
    setSaving(true)
    try {
      await fetch('/api/jo-material-issue', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id:                   selectedJO.id,
          issued_qty:           Number(issueQty),
          material_issue_date:  issueDate,
        }),
      })
      await mutate()
      setIssueModal(false)
      setIssueQty('')
      // Refresh selected JO
      setSelectedJO(prev => prev ? { ...prev, issued_qty: Number(issueQty), material_issue_date: issueDate } : null)
    } finally {
      setSaving(false)
    }
  }, [selectedJO, issueQty, issueDate, mutate])

  // ── Record return ─────────────────────────────────────────
  const handleReturn = useCallback(async () => {
    if (!selectedJO || !returnQty) return
    setSaving(true)
    try {
      await fetch('/api/jo-vendor-returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_order_id:   selectedJO.id,
          jo_number:      selectedJO.jo_number,
          component_code: selectedJO.component_code,
          component_name: selectedJO.component_name,
          uom:            selectedJO.uom,
          returned_qty:   Number(returnQty),
          return_date:    returnDate,
          dc_number:      returnDC || null,
          vehicle_no:     returnVehicle || null,
          vendor_code:    null,
          vendor_name:    selectedJO.vendor_name,
          destination:    returnDestination,
          remarks:        returnRemarks || null,
        }),
      })
      await mutate()
      setReturnModal(false)
      setReturnQty('')
      setReturnDC('')
      setReturnVehicle('')
      setReturnRemarks('')
    } finally {
      setSaving(false)
    }
  }, [selectedJO, returnQty, returnDate, returnDC, returnVehicle, returnDestination, returnRemarks, mutate])

  return (
    <div className="flex h-full min-h-0 bg-gray-50">

      {/* Left panel — JO list */}
      <div className="w-[420px] flex-shrink-0 flex flex-col border-r border-gray-200 bg-white">

        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-100">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h1 className="text-base font-bold text-gray-900">JO Material Issue &amp; Return</h1>
              <p className="text-[11px] text-gray-500 mt-0.5">Issue materials to vendor, record returns &amp; QC</p>
            </div>
            <button onClick={() => mutate()} className="p-1.5 hover:bg-gray-100 rounded text-gray-500">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-4 gap-1.5 mb-3">
            {[
              { label: 'Total', value: kpis.total ?? 0,            color: 'bg-blue-50 text-blue-700' },
              { label: 'Not Issued', value: kpis.not_issued ?? 0,  color: 'bg-gray-100 text-gray-600' },
              { label: 'Issued',  value: kpis.issued ?? 0,         color: 'bg-blue-100 text-blue-700' },
              { label: 'Returned', value: kpis.returned ?? 0,      color: 'bg-green-100 text-green-700' },
            ].map(k => (
              <div key={k.label} className={`rounded p-1.5 text-center ${k.color}`}>
                <div className="text-sm font-bold">{k.value}</div>
                <div className="text-[10px] leading-tight">{k.label}</div>
              </div>
            ))}
          </div>

          {/* Filters */}
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search JO, component, vendor..."
            className="w-full border border-gray-300 rounded text-xs px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400 mb-2"
          />
          <select
            value={issueFilter}
            onChange={e => setIssueFilter(e.target.value)}
            className="w-full border border-gray-300 rounded text-xs px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
          >
            {['All', 'Not Issued', 'Partially Issued', 'Issued'].map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>

        {/* JO list */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
          {jos.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-gray-400">
              <ClipboardList className="w-8 h-8 mb-2 opacity-50" />
              <p className="text-xs">No job orders found</p>
            </div>
          )}
          {jos.map(jo => (
            <button
              key={jo.id}
              onClick={() => setSelectedJO(jo)}
              className={`w-full text-left px-4 py-3 hover:bg-blue-50 transition-colors ${selectedJO?.id === jo.id ? 'bg-blue-50 border-l-2 border-blue-500' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-xs font-semibold text-blue-600">{jo.jo_number}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLORS[jo.material_issue_status] ?? 'bg-gray-100 text-gray-600'}`}>
                      {jo.material_issue_status}
                    </span>
                  </div>
                  <p className="text-xs text-gray-800 font-medium truncate">{jo.component_name ?? '—'}</p>
                  <p className="text-[11px] text-gray-500 truncate">{jo.vendor_name ?? '—'} • {jo.operation_name ?? '—'}</p>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-[10px] text-gray-500">Qty: <strong>{jo.job_order_qty}</strong></span>
                    <span className="text-[10px] text-gray-500">Issued: <strong>{jo.issued_qty}</strong></span>
                    <span className="text-[10px] text-gray-500">Returned: <strong>{jo.returned_qty}</strong></span>
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0 mt-1" />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right panel — JO detail */}
      {!selectedJO ? (
        <div className="flex-1 flex items-center justify-center text-gray-400 flex-col gap-2">
          <Package className="w-10 h-10 opacity-30" />
          <p className="text-sm">Select a Job Order to manage material</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-5">

          {/* JO Header */}
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-gray-900">{selectedJO.jo_number}</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {selectedJO.component_name} &bull; {selectedJO.vendor_name} &bull; {selectedJO.operation_name}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setIssueQty(String(selectedJO.job_order_qty)); setIssueModal(true) }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs rounded font-medium hover:bg-blue-700 transition-colors"
              >
                <ArrowUpDown className="w-3.5 h-3.5" /> Issue Material
              </button>
              <button
                onClick={() => { setReturnQty(String(selectedJO.issued_qty)); setReturnModal(true) }}
                disabled={selectedJO.material_issue_status === 'Not Issued'}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white text-xs rounded font-medium hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <CornerDownLeft className="w-3.5 h-3.5" /> Record Return
              </button>
            </div>
          </div>

          {/* Status cards */}
          <div className="grid grid-cols-4 gap-3 mb-4">
            {[
              { label: 'Order Qty',    value: selectedJO.job_order_qty,   icon: <ClipboardList className="w-4 h-4" />, color: 'text-gray-700' },
              { label: 'Issued',       value: selectedJO.issued_qty,       icon: <Truck className="w-4 h-4" />,        color: 'text-blue-600' },
              { label: 'Returned',     value: selectedJO.returned_qty,     icon: <CornerDownLeft className="w-4 h-4" />, color: 'text-green-600' },
              { label: 'Balance',      value: Math.max(0, selectedJO.issued_qty - selectedJO.returned_qty), icon: <AlertCircle className="w-4 h-4" />, color: 'text-amber-600' },
            ].map(c => (
              <div key={c.label} className="bg-white border border-gray-200 rounded-lg p-3">
                <div className={`flex items-center gap-1.5 mb-1 ${c.color}`}>{c.icon}<span className="text-[10px] font-medium uppercase tracking-wide">{c.label}</span></div>
                <p className={`text-lg font-bold ${c.color}`}>{c.value}</p>
              </div>
            ))}
          </div>

          {/* Issue & Return status */}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <p className="text-[10px] font-semibold text-gray-500 uppercase mb-2">Issue Status</p>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[selectedJO.material_issue_status] ?? 'bg-gray-100 text-gray-600'}`}>
                  {selectedJO.material_issue_status}
                </span>
                {selectedJO.material_issue_date && (
                  <span className="text-[11px] text-gray-500">on {selectedJO.material_issue_date}</span>
                )}
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <p className="text-[10px] font-semibold text-gray-500 uppercase mb-2">Return Status</p>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[selectedJO.material_return_status] ?? 'bg-gray-100 text-gray-600'}`}>
                  {selectedJO.material_return_status}
                </span>
                {selectedJO.actual_return_date && (
                  <span className="text-[11px] text-gray-500">on {selectedJO.actual_return_date}</span>
                )}
              </div>
            </div>
          </div>

          {/* Materials issued */}
          {selectedJO.materials.length > 0 && (
            <div className="bg-white border border-gray-200 rounded-lg p-3 mb-4">
              <p className="text-xs font-semibold text-gray-700 mb-2">Materials Issued to Vendor</p>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-gray-500">
                    <th className="text-left pb-1 font-medium">Code</th>
                    <th className="text-left pb-1 font-medium">Description</th>
                    <th className="text-right pb-1 font-medium">Qty</th>
                    <th className="text-left pb-1 font-medium pl-2">UOM</th>
                    <th className="text-left pb-1 font-medium pl-2">Condition</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedJO.materials.map(m => (
                    <tr key={m.id} className="border-b border-gray-50">
                      <td className="py-1 text-gray-600">{m.material_code ?? '—'}</td>
                      <td className="py-1 text-gray-800">{m.description ?? '—'}</td>
                      <td className="py-1 text-right font-medium">{m.qty}</td>
                      <td className="py-1 pl-2 text-gray-500">{m.uom}</td>
                      <td className="py-1 pl-2">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${m.condition === 'Good' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                          {m.condition}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Vendor return history */}
          <div className="bg-white border border-gray-200 rounded-lg p-3">
            <p className="text-xs font-semibold text-gray-700 mb-2">Vendor Return History</p>
            {returns.length === 0 ? (
              <p className="text-xs text-gray-400">No returns recorded yet.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-gray-500">
                    <th className="text-left pb-1 font-medium">Return Date</th>
                    <th className="text-right pb-1 font-medium">Qty</th>
                    <th className="text-left pb-1 font-medium pl-2">DC No.</th>
                    <th className="text-left pb-1 font-medium pl-2">QC</th>
                    <th className="text-left pb-1 font-medium pl-2">Next Op</th>
                  </tr>
                </thead>
                <tbody>
                  {returns.map(r => (
                    <tr key={r.id} className="border-b border-gray-50">
                      <td className="py-1.5 text-gray-600">{r.return_date}</td>
                      <td className="py-1.5 text-right font-medium">{r.returned_qty}</td>
                      <td className="py-1.5 pl-2 text-gray-500">{r.dc_number ?? '—'}</td>
                      <td className="py-1.5 pl-2">
                        {r.qc_status === 'Pending' ? (
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleQCReturn(r.id, 'Accepted')}
                              disabled={saving}
                              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-green-100 text-green-700 text-[10px] font-medium hover:bg-green-200 disabled:opacity-40"
                            >
                              <CheckCircle2 className="w-2.5 h-2.5" /> Pass
                            </button>
                            <button
                              onClick={() => handleQCReturn(r.id, 'Rejected')}
                              disabled={saving}
                              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-medium hover:bg-red-200 disabled:opacity-40"
                            >
                              <XCircle className="w-2.5 h-2.5" /> Fail
                            </button>
                          </div>
                        ) : (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_COLORS[r.qc_status] ?? 'bg-gray-100 text-gray-600'}`}>
                            {r.qc_status}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pl-2">
                        {r.qc_status === 'Accepted' && r.next_operation_unlocked ? (
                          <span className="flex items-center gap-0.5 text-[10px] text-green-600 font-medium">
                            <Unlock className="w-2.5 h-2.5" /> Unlocked
                          </span>
                        ) : r.qc_status === 'Accepted' ? (
                          <span className="text-[10px] text-gray-400">No next op</span>
                        ) : (
                          <span className="text-[10px] text-gray-300">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Issue Material modal */}
      {issueModal && selectedJO && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5">
            <h3 className="text-sm font-bold text-gray-900 mb-4">Issue Material to Vendor</h3>
            <p className="text-xs text-gray-500 mb-4">JO: <strong>{selectedJO.jo_number}</strong> &bull; {selectedJO.component_name} &bull; {selectedJO.vendor_name}</p>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-gray-700">Issue Qty (Order Qty: {selectedJO.job_order_qty} {selectedJO.uom})</label>
                <input type="number" value={issueQty} onChange={e => setIssueQty(e.target.value)}
                  className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700">Issue Date</label>
                <input type="date" value={issueDate} onChange={e => setIssueDate(e.target.value)}
                  className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setIssueModal(false)} className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50">Cancel</button>
              <button onClick={handleIssue} disabled={!issueQty || saving}
                className="px-4 py-2 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-40">
                {saving ? 'Saving...' : 'Confirm Issue'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Return modal */}
      {returnModal && selectedJO && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5">
            <h3 className="text-sm font-bold text-gray-900 mb-4">Record Vendor Return</h3>
            <p className="text-xs text-gray-500 mb-4">JO: <strong>{selectedJO.jo_number}</strong> &bull; Issued: {selectedJO.issued_qty} {selectedJO.uom}</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-gray-700">Returned Qty</label>
                  <input type="number" value={returnQty} onChange={e => setReturnQty(e.target.value)}
                    className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-700">Return Date</label>
                  <input type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)}
                    className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-gray-700">DC Number</label>
                  <input value={returnDC} onChange={e => setReturnDC(e.target.value)} placeholder="Delivery Challan"
                    className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-700">Vehicle No.</label>
                  <input value={returnVehicle} onChange={e => setReturnVehicle(e.target.value)}
                    className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700">Next Destination</label>
                <select value={returnDestination} onChange={e => setReturnDestination(e.target.value)}
                  className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
                  {['Next Operation', 'Stores', 'Assembly', 'Incoming QC'].map(d => <option key={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700">Remarks</label>
                <textarea value={returnRemarks} onChange={e => setReturnRemarks(e.target.value)} rows={2}
                  className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setReturnModal(false)} className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50">Cancel</button>
              <button onClick={handleReturn} disabled={!returnQty || saving}
                className="px-4 py-2 text-sm bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-40">
                {saving ? 'Saving...' : 'Confirm Return'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
