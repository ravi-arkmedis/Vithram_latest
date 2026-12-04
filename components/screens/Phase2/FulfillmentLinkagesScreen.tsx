'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  Download, Printer, Columns3, Search, RotateCcw,
  Eye, MoreHorizontal, ChevronLeft, ChevronRight,
  Package, Truck, Warehouse, FlaskConical, XCircle,
  Factory, ArrowRight, CheckCircle2, Info, FileText,
  Link2, BarChart2, ClipboardList
} from 'lucide-react'

// ─── Types ───────────────────────────────────────────────────────────────────

interface Linkage {
  id: string
  date: string
  source_type: string
  reference_type: string
  reference_no: string
  customer_order_no: string | null
  component_code: string
  component_name: string
  description: string | null
  drawing_no: string | null
  revision_no: string | null
  uom: string
  required_qty: number
  produced_received_qty: number
  accepted_qty: number
  rejected_qty: number
  qc_status: string
  destination_type: string
  current_location: string | null
  current_status: string | null
  remarks: string | null
}

interface Kpis {
  total_items: number
  produced_from_wo: number
  received_from_po: number
  moved_to_stores: number
  moved_to_assembly: number
  qc_pending: number
  qc_rejected: number
}

interface TraceEvent {
  id: string
  event_type: string
  from_location: string | null
  to_location: string | null
  qty: number
  status: string | null
  performed_by_name: string | null
  remarks: string | null
  event_datetime: string
}

interface QualityInspection {
  id: string
  inspection_status: string
  accepted_qty: number
  rejected_qty: number
  rework_qty: number
  inspector_name: string | null
  inspection_date: string | null
  remarks: string | null
}

interface InventoryTx {
  id: string
  transaction_type: string
  qty: number
  uom: string | null
  store_location: string | null
  reference_no: string | null
  grn_no: string | null
  stock_status: string | null
  transaction_date: string
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtDate(d: string | null) {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function fmtDateTime(d: string | null) {
  if (!d) return '-'
  const dt = new Date(d)
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    + ' ' + dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function SourceBadge({ type }: { type: string }) {
  const map: Record<string, string> = {
    'WO-Min-Max':       'bg-blue-100 text-blue-700 border border-blue-200',
    'WO-Customer Order':'bg-green-100 text-green-700 border border-green-200',
    'PO':               'bg-orange-100 text-orange-700 border border-orange-200',
    'JO':               'bg-purple-100 text-purple-700 border border-purple-200',
    'JO-Vendor':        'bg-yellow-100 text-yellow-700 border border-yellow-200',
    'JO-In-House':      'bg-teal-100 text-teal-700 border border-teal-200',
  }
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${map[type] ?? 'bg-gray-100 text-gray-600 border border-gray-200'}`}>
      {type}
    </span>
  )
}

function QcBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    'Accepted':    'bg-green-100 text-green-700',
    'Rejected':    'bg-red-100 text-red-700',
    'Pending':     'bg-yellow-100 text-yellow-700',
    'In Progress': 'bg-blue-100 text-blue-700',
  }
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${map[status] ?? 'bg-gray-100 text-gray-600'}`}>
      {status}
    </span>
  )
}

const TABS = [
  { key: 'all',        label: 'All Linkages',        icon: <Link2 className="w-3.5 h-3.5" /> },
  { key: 'wo',         label: 'From Production (WO)', icon: <Factory className="w-3.5 h-3.5" /> },
  { key: 'po',         label: 'Purchase Order (PO)',  icon: <Package className="w-3.5 h-3.5" /> },
  { key: 'jo',         label: 'Job Order (JO)',        icon: <ClipboardList className="w-3.5 h-3.5" /> },
  { key: 'qc',         label: 'QC Inspections',       icon: <FlaskConical className="w-3.5 h-3.5" /> },
  { key: 'inventory',  label: 'Inventory Updates',    icon: <Warehouse className="w-3.5 h-3.5" /> },
]

const SOURCE_TYPES = ['All', 'WO-Customer Order', 'WO-Min-Max', 'PO', 'JO-In-House', 'JO-Vendor']
const REF_TYPES    = ['All', 'Customer Order', 'Work Order', 'Purchase Order', 'Job Order', 'Assembly Order']
const STATUSES     = ['All', 'Accepted', 'Pending', 'In Progress', 'Rejected']

// ─── Component ───────────────────────────────────────────────────────────────

export default function FulfillmentLinkagesScreen() {
  const router = useRouter()

  // Filters
  const [sourceType,    setSourceType]    = useState('All')
  const [refType,       setRefType]       = useState('All')
  const [refNo,         setRefNo]         = useState('All')
  const [component,     setComponent]     = useState('')
  const [status,        setStatus]        = useState('All')
  const [dateFrom,      setDateFrom]      = useState('')
  const [dateTo,        setDateTo]        = useState('')
  const [activeTab,     setActiveTab]     = useState('all')

  // Cascading dropdown options
  const [availableRefTypes,   setAvailableRefTypes]   = useState<string[]>(['All', 'Work Order', 'Purchase Order', 'Job Order', 'Assembly Order', 'Customer Order'])
  const [availableRefNumbers, setAvailableRefNumbers] = useState<string[]>([])

  // Data
  const [linkages,      setLinkages]      = useState<Linkage[]>([])
  const [kpis,          setKpis]          = useState<Kpis | null>(null)
  const [total,         setTotal]         = useState(0)
  const [page,          setPage]          = useState(1)
  const [loading,       setLoading]       = useState(false)

  // Selected row + detail data
  const [selected,      setSelected]      = useState<Linkage | null>(null)
  const [events,        setEvents]        = useState<TraceEvent[]>([])
  const [quality,       setQuality]       = useState<QualityInspection | null>(null)
  const [invTx,         setInvTx]         = useState<InventoryTx | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  // Create Assembly Order from traceability row
  const [creating,   setCreating]   = useState(false)
  const [createMsg,  setCreateMsg]  = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const handleCreateAssembly = async () => {
    if (!selected || selected.reference_type !== 'Work Order') return
    setCreating(true)
    setCreateMsg(null)
    try {
      // For WO rows, selected.id is the work_order UUID (set by the linkages API)
      const res = await fetch('/api/assembly/create-from-wo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ work_order_id: selected.id }),
      })
      const json = await res.json()
      if (res.status === 409) {
        setCreateMsg({ type: 'error', text: json.error ?? 'Assembly order already exists for this work order.' })
      } else if (!res.ok) {
        setCreateMsg({ type: 'error', text: json.error ?? 'Failed to create assembly order.' })
      } else {
        setCreateMsg({ type: 'success', text: `Assembly order ${json.assembly?.asm_number ?? ''} created successfully.` })
        setTimeout(() => router.push('/dashboard/assembly/assembly-orders'), 1500)
      }
    } catch (e: any) {
      setCreateMsg({ type: 'error', text: e.message ?? 'Unexpected error.' })
    } finally {
      setCreating(false)
    }
  }

  const PAGE_SIZE = 10

  // ── Fetch list ──────────────────────────────────────────────────────────────
  const fetchLinkages = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(p), page_size: String(PAGE_SIZE) })
      let effectiveSource = sourceType
      if (activeTab === 'wo') effectiveSource = sourceType === 'All' ? 'WO' : sourceType
      if (activeTab === 'po') effectiveSource = 'PO'
      if (activeTab === 'jo') effectiveSource = sourceType === 'All' ? 'JO' : sourceType

      if (effectiveSource !== 'All')              params.set('source_type', effectiveSource)
      if (refType !== 'All')                      params.set('reference_type', refType)
      if (refNo && refNo !== 'All' && refNo !== '') params.set('reference_no', refNo)
      if (component.trim())          params.set('component', component.trim())
      if (status !== 'All')          params.set('qc_status', status)
      if (dateFrom)                  params.set('date_from', dateFrom)
      if (dateTo)                    params.set('date_to', dateTo)

      const res  = await fetch(`/api/linkages?${params}`)
      const json = await res.json()
      setLinkages(json.linkages ?? [])
      setKpis(json.kpis ?? null)
      setTotal(json.total ?? 0)
      setPage(p)
    } finally {
      setLoading(false)
    }
  }, [sourceType, refType, refNo, component, status, dateFrom, dateTo, activeTab])

  // ── Fetch detail data for selected row ────────────────────────────────────
  const fetchDetail = useCallback(async (linkage: Linkage) => {
    setDetailLoading(true)
    setEvents([])
    setQuality(null)
    setInvTx(null)
    try {
      const [evRes, qRes, iRes] = await Promise.all([
        fetch(`/api/linkages/events?linkage_id=${linkage.id}`),
        fetch(`/api/linkages/quality?linkage_id=${linkage.id}`),
        fetch(`/api/linkages/inventory?linkage_id=${linkage.id}`),
      ])
      const [evJson, qJson, iJson] = await Promise.all([evRes.json(), qRes.json(), iRes.json()])
      setEvents(evJson.events ?? [])
      setQuality((qJson.inspections ?? [])[0] ?? null)
      setInvTx((iJson.transactions ?? [])[0] ?? null)
    } finally {
      setDetailLoading(false)
    }
  }, [])

  useEffect(() => { fetchLinkages(1) }, [fetchLinkages])

  // ── Cascade: when sourceType changes → refresh ref types + clear downstream ─
  useEffect(() => {
    const fetchRefs = async () => {
      const params = new URLSearchParams()
      if (sourceType !== 'All') params.set('source_type', sourceType)
      if (refType !== 'All')    params.set('ref_type', refType)
      try {
        const res  = await fetch(`/api/linkages/refs?${params}`)
        const json = await res.json()
        setAvailableRefTypes(['All', ...(json.ref_types ?? [])])
        setAvailableRefNumbers(['All', ...(json.ref_numbers ?? [])])
      } catch {}
    }
    fetchRefs()
  }, [sourceType, refType])

  // When sourceType changes, reset ref type + ref no
  const handleSourceTypeChange = (val: string) => {
    setSourceType(val)
    setRefType('All')
    setRefNo('All')
  }

  // When refType changes, reset ref no
  const handleRefTypeChange = (val: string) => {
    setRefType(val)
    setRefNo('All')
  }

  const handleSearch = () => fetchLinkages(1)
  const handleReset  = () => {
    setSourceType('All'); setRefType('All'); setRefNo('All'); setComponent('')
    setStatus('All'); setDateFrom(''); setDateTo(''); setActiveTab('all')
  }

  const handleSelectRow = (row: Linkage) => {
    setSelected(row)
    setCreateMsg(null)
    fetchDetail(row)
  }

  // ── Build traceability pipeline steps from events ─────────────────────────
  const pipelineSteps = React.useMemo(() => {
    if (!selected) return []
    const base = [
      { label: 'Source',              desc: `${selected.source_type}\n${selected.reference_no}\n${fmtDate(selected.date)}\nQty: ${selected.required_qty} Nos`, color: 'text-blue-600', active: true },
      { label: 'Production / Receipt',desc: events.find(e => e.event_type === 'Produced' || e.event_type === 'Received')
          ? `${events.find(e => e.event_type === 'Produced' || e.event_type === 'Received')!.event_type}\nQty: ${events.find(e => e.event_type === 'Produced' || e.event_type === 'Received')!.qty}`
          : 'Not started', color: 'text-gray-600', active: events.some(e => e.event_type === 'Produced' || e.event_type === 'Received') },
      { label: 'Quality Check',       desc: quality ? `QC Status: ${quality.inspection_status}\nInspector: ${quality.inspector_name ?? '-'}\nAccepted: ${quality.accepted_qty} Nos\nRejected: ${quality.rejected_qty} Nos` : 'Not done', color: 'text-purple-600', active: !!quality },
      { label: 'Destination',         desc: selected.destination_type ? `${selected.destination_type}\nMoved On: ${fmtDateTime(events.find(e => e.event_type?.startsWith('Moved'))?.event_datetime ?? null)}\nQty: ${selected.accepted_qty} Nos` : 'Pending', color: 'text-orange-600', active: !!selected.destination_type },
      { label: 'Current Status',      desc: selected.current_status ?? '-', color: 'text-green-600', active: !!selected.current_status },
    ]
    return base
  }, [selected, events, quality])

  // ── Linked references (derive from linkage data) ──────────────────────────
  const linkedRefs = React.useMemo(() => {
    if (!selected) return []
    const refs = []
    if (selected.customer_order_no) refs.push({ type: 'Customer Order', no: selected.customer_order_no, desc: `${selected.component_name} Assembly` })
    if (selected.reference_no)      refs.push({ type: selected.reference_type ?? 'Reference', no: selected.reference_no, desc: `Manufacture ${selected.component_name}` })
    return refs
  }, [selected])

  // ── Quality donut ─────────────────────────────────────────────────────────
  const totalQcQty = quality ? (quality.accepted_qty + quality.rejected_qty + quality.rework_qty) : 0
  const acceptedPct = totalQcQty > 0 ? Math.round((quality!.accepted_qty / totalQcQty) * 100) : 0
  const rejectedPct = totalQcQty > 0 ? Math.round((quality!.rejected_qty / totalQcQty) * 100) : 0
  const pendingPct  = totalQcQty > 0 ? Math.round((quality!.rework_qty   / totalQcQty) * 100) : 0

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // ──────────────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full min-h-screen bg-gray-50 font-sans">

      {/* ── Breadcrumb ── */}
      <div className="px-6 pt-4 pb-1 text-xs text-gray-500 flex items-center gap-1.5">
        <span>Production</span>
        <span>{'>'}</span>
        <span className="font-semibold text-gray-700">Fulfillment &amp; Traceability</span>
      </div>

      {/* ── Page Header ── */}
      <div className="px-6 pb-3 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            Fulfillment Linkages &amp; Material Traceability
            <Info className="w-4 h-4 text-blue-400 cursor-pointer" />
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Track the flow of components from production / purchase / job work to final destination with QC and inventory updates.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-600 text-sm rounded hover:bg-gray-50 transition-colors">
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-600 text-sm rounded hover:bg-gray-50 transition-colors">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-600 text-sm rounded hover:bg-gray-50 transition-colors">
            <Columns3 className="w-3.5 h-3.5" /> Columns
          </button>
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="mx-6 mb-4 bg-white border border-gray-200 rounded-lg px-4 py-3">
        <div className="flex items-end gap-3 flex-wrap">
          {/* Source Type */}
          <div className="flex flex-col gap-1 min-w-[130px]">
            <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Source Type</label>
            <select value={sourceType} onChange={e => handleSourceTypeChange(e.target.value)} className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
              {SOURCE_TYPES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>

          {/* Reference Type — options narrow based on source type */}
          <div className="flex flex-col gap-1 min-w-[140px]">
            <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Reference Type</label>
            <select value={refType} onChange={e => handleRefTypeChange(e.target.value)} className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
              {availableRefTypes.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>

          {/* Reference No. — dropdown populated from real DB rows based on source + ref type */}
          <div className="flex flex-col gap-1 min-w-[150px]">
            <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Reference No.</label>
            <select value={refNo} onChange={e => setRefNo(e.target.value)} className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
              {availableRefNumbers.length > 0
                ? availableRefNumbers.map(n => <option key={n}>{n}</option>)
                : <option value="All">All</option>
              }
            </select>
          </div>
          <div className="flex flex-col gap-1 min-w-[140px]">
            <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Component</label>
            <select value={component} onChange={e => setComponent(e.target.value)} className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
              <option value="">Select component</option>
            </select>
          </div>
          <div className="flex flex-col gap-1 min-w-[100px]">
            <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Status</label>
            <select value={status} onChange={e => setStatus(e.target.value)} className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
              {STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Date Range</label>
            <div className="flex items-center gap-1.5">
              <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="border border-gray-300 rounded text-sm px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400" />
              <span className="text-gray-400 text-xs">To</span>
              <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="border border-gray-300 rounded text-sm px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400" />
            </div>
          </div>
          <button onClick={handleSearch} className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 transition-colors font-medium">
            <Search className="w-3.5 h-3.5" /> Search
          </button>
          <button onClick={handleReset} className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-600 text-sm rounded hover:bg-gray-50 transition-colors">
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* ── KPI Cards ── */}
      <div className="mx-6 mb-4 grid grid-cols-7 gap-3">
        {[
          { label: 'Total Items',        sub: 'All linked items',   val: kpis?.total_items      ?? 0, icon: <FileText className="w-5 h-5 text-blue-500" />,    bg: 'border-blue-100'   },
          { label: 'Produced (This Period)', sub: 'From WO',        val: kpis?.produced_from_wo ?? 0, icon: <Factory className="w-5 h-5 text-green-500" />,     bg: 'border-green-100'  },
          { label: 'Received (PO/JO)',   sub: 'From Suppliers',    val: kpis?.received_from_po ?? 0, icon: <Truck className="w-5 h-5 text-orange-500" />,      bg: 'border-orange-100' },
          { label: 'Moved to Stores',    sub: 'QC Accepted',       val: kpis?.moved_to_stores  ?? 0, icon: <Warehouse className="w-5 h-5 text-cyan-500" />,    bg: 'border-cyan-100'   },
          { label: 'Moved to Assembly',  sub: 'QC Accepted',       val: kpis?.moved_to_assembly?? 0, icon: <Package className="w-5 h-5 text-indigo-500" />,    bg: 'border-indigo-100' },
          { label: 'QC Pending',         sub: 'Awaiting QC',       val: kpis?.qc_pending       ?? 0, icon: <FlaskConical className="w-5 h-5 text-yellow-500" />,bg: 'border-yellow-100' },
          { label: 'QC Rejected',        sub: 'Rejected Items',    val: kpis?.qc_rejected      ?? 0, icon: <XCircle className="w-5 h-5 text-red-500" />,       bg: 'border-red-100'    },
        ].map((k) => (
          <div key={k.label} className={`bg-white border ${k.bg} rounded-lg px-3 py-2.5 flex items-start gap-2.5`}>
            <div className="mt-0.5">{k.icon}</div>
            <div>
              <p className="text-[10px] text-gray-500 leading-tight">{k.label}</p>
              <p className="text-xl font-bold text-gray-900 leading-tight">{k.val}</p>
              <p className="text-[10px] text-gray-400">{k.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Tabs ── */}
      <div className="mx-6 mb-0 flex items-center border-b border-gray-200 bg-white rounded-t-lg px-2">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => { setActiveTab(t.key); setTimeout(() => fetchLinkages(1), 0) }}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm border-b-2 transition-colors whitespace-nowrap ${
              activeTab === t.key
                ? 'border-blue-600 text-blue-600 font-semibold'
                : 'border-transparent text-gray-600 hover:text-gray-800'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* ── Main content: table + right panel ── */}
      <div className="mx-6 flex gap-3 flex-1">
        {/* Table */}
        <div className="flex-1 bg-white border border-t-0 border-gray-200 rounded-b-lg overflow-hidden flex flex-col">
          <div className="px-4 py-2 border-b border-gray-100">
            <h2 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Fulfillment Linkages</h2>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  {['Date','Source Type','Reference No.','Component','Description','Required Qty','Produced / Received Qty','QC Status','Destination','Current Status','Action'].map(h => (
                    <th key={h} className="px-3 py-2 text-left font-semibold text-gray-600 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={11} className="text-center py-8 text-gray-400">Loading...</td></tr>
                ) : linkages.length === 0 ? (
                  <tr><td colSpan={11} className="text-center py-10 text-gray-400 text-sm">No linkages found. Run the SQL migration and add data to get started.</td></tr>
                ) : (
                  linkages.map(row => (
                    <tr
                      key={row.id}
                      onClick={() => handleSelectRow(row)}
                      className={`border-b border-gray-100 cursor-pointer transition-colors ${selected?.id === row.id ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                    >
                      <td className="px-3 py-2 whitespace-nowrap text-gray-600">{fmtDate(row.date)}</td>
                      <td className="px-3 py-2"><SourceBadge type={row.source_type} /></td>
                      <td className="px-3 py-2">
                        <span className="text-blue-600 font-medium cursor-pointer hover:underline">{row.reference_no}</span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-blue-600 font-medium">{row.component_code}</div>
                        <div className="text-gray-500 text-[10px]">{row.component_name}</div>
                      </td>
                      <td className="px-3 py-2 text-gray-600 max-w-[100px] truncate">{row.description ?? row.component_name}</td>
                      <td className="px-3 py-2 text-gray-700">{row.required_qty} {row.uom}</td>
                      <td className="px-3 py-2 text-gray-700">{row.produced_received_qty} {row.uom}</td>
                      <td className="px-3 py-2"><QcBadge status={row.qc_status} /></td>
                      <td className="px-3 py-2">
                        <div className="text-gray-700">{row.destination_type ?? '-'}</div>
                        <div className="text-[10px] text-gray-400">{row.current_location ?? ''}</div>
                      </td>
                      <td className="px-3 py-2 text-gray-600 whitespace-nowrap max-w-[100px] truncate">{row.current_status ?? '-'}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <button className="p-1 hover:bg-gray-100 rounded text-gray-500"><Eye className="w-3.5 h-3.5" /></button>
                          <button className="p-1 hover:bg-gray-100 rounded text-gray-500"><MoreHorizontal className="w-3.5 h-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {/* Pagination */}
          <div className="px-4 py-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
            <span>Showing {linkages.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, total)} of {total} entries</span>
            <div className="flex items-center gap-1">
              <button onClick={() => fetchLinkages(Math.max(1, page - 1))} disabled={page <= 1} className="p-1 border rounded hover:bg-gray-50 disabled:opacity-40"><ChevronLeft className="w-3.5 h-3.5" /></button>
              {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                const p = i + 1
                return (
                  <button key={p} onClick={() => fetchLinkages(p)} className={`w-6 h-6 rounded border text-xs ${p === page ? 'bg-blue-600 text-white border-blue-600' : 'hover:bg-gray-50 border-gray-200'}`}>{p}</button>
                )
              })}
              {totalPages > 5 && <span className="px-1">...</span>}
              {totalPages > 5 && <button onClick={() => fetchLinkages(totalPages)} className={`w-6 h-6 rounded border text-xs ${totalPages === page ? 'bg-blue-600 text-white border-blue-600' : 'hover:bg-gray-50 border-gray-200'}`}>{totalPages}</button>}
              <button onClick={() => fetchLinkages(Math.min(totalPages, page + 1))} disabled={page >= totalPages} className="p-1 border rounded hover:bg-gray-50 disabled:opacity-40"><ChevronRight className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        </div>

        {/* Right panel — Item Details + Documents */}
        {selected && (
          <div className="w-64 flex-shrink-0 flex flex-col gap-3">
            {/* Item Details */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">Item Details</h3>
              {detailLoading ? <p className="text-xs text-gray-400">Loading...</p> : (
                <div className="space-y-2 text-xs">
                  {[
                    { label: 'Component',             val: <span className="text-blue-600 font-semibold">{selected.component_code} ({selected.component_name})</span> },
                    { label: 'Drawing No.',           val: selected.drawing_no ?? '-' },
                    { label: 'UOM',                   val: selected.uom },
                    { label: 'Required Qty',          val: selected.required_qty },
                    { label: 'Produced / Received Qty', val: selected.produced_received_qty },
                    { label: 'Accepted Qty',          val: selected.accepted_qty },
                    { label: 'Rejected Qty',          val: selected.rejected_qty },
                    { label: 'Current Location',      val: selected.current_location ?? '-' },
                    { label: 'Remarks',               val: selected.remarks ?? '-' },
                  ].map(item => (
                    <div key={item.label} className="flex justify-between">
                      <span className="text-gray-500">{item.label}</span>
                      <span className="text-gray-800 font-medium text-right max-w-[120px] truncate">{item.val}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Create Assembly Order — only shown for Work Order rows */}
            {selected.reference_type === 'Work Order' && (
              <div className="bg-white border border-gray-200 rounded-lg p-4">
                <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">Assembly</h3>
                {createMsg && (
                  <div className={`mb-3 px-3 py-2 rounded text-xs font-medium ${createMsg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                    {createMsg.text}
                  </div>
                )}
                <button
                  onClick={handleCreateAssembly}
                  disabled={creating}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  <Factory className="w-3.5 h-3.5" />
                  {creating ? 'Creating...' : 'Create Assembly Order'}
                </button>
                <p className="mt-2 text-[10px] text-gray-400 leading-relaxed">
                  Creates an assembly order from this work order, seeds operations and BOM lines, and marks the WO as In Process.
                </p>
              </div>
            )}

            {/* Documents */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">Documents</h3>
              <div className="space-y-2">
                {[
                  { label: 'Inspection Report',  action: 'View' },
                  { label: 'WO Routing Sheet',   action: 'View' },
                  { label: 'Material Issue Slip',action: 'View' },
                  { label: 'Barcode Label',       action: 'Print' },
                ].map(doc => (
                  <div key={doc.label} className="flex items-center justify-between text-xs">
                    <span className="text-gray-600">{doc.label}</span>
                    <button className="text-blue-600 font-medium hover:underline">{doc.action}</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Item Flow & Traceability ── */}
      {selected && (
        <div className="mx-6 mt-3 bg-white border border-gray-200 rounded-lg p-4">
          <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">Item Flow &amp; Traceability</h3>
          <div className="flex items-start gap-2 overflow-x-auto pb-2">
            {pipelineSteps.map((step, i) => (
              <React.Fragment key={step.label}>
                <div className={`flex-shrink-0 w-36 p-3 rounded border ${step.active ? 'bg-white border-gray-300' : 'bg-gray-50 border-gray-200'}`}>
                  <div className={`text-[10px] font-bold uppercase tracking-wide mb-1.5 ${step.active ? step.color : 'text-gray-400'}`}>{step.label}</div>
                  <div className="text-[10px] text-gray-600 whitespace-pre-line leading-relaxed">{step.desc}</div>
                </div>
                {i < pipelineSteps.length - 1 && (
                  <div className="flex-shrink-0 flex items-center self-center mt-0">
                    <ArrowRight className="w-4 h-4 text-gray-400" />
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {/* ── Bottom row: Linked References + Inventory Update + Quality Summary ── */}
      {selected && (
        <div className="mx-6 mt-3 mb-6 grid grid-cols-3 gap-3">
          {/* Linked References */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">Linked References</h3>
            {linkedRefs.length === 0 ? (
              <p className="text-xs text-gray-400">No linked references found.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="pb-1.5 text-left text-gray-500 font-medium">Reference Type</th>
                    <th className="pb-1.5 text-left text-gray-500 font-medium">Reference No.</th>
                    <th className="pb-1.5 text-left text-gray-500 font-medium">Link Description</th>
                  </tr>
                </thead>
                <tbody>
                  {linkedRefs.map((r, i) => (
                    <tr key={i} className="border-b border-gray-50">
                      <td className="py-1.5 text-gray-600">{r.type}</td>
                      <td className="py-1.5 text-blue-600 font-medium">{r.no}</td>
                      <td className="py-1.5 text-gray-600">{r.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Inventory Update */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">Inventory Update</h3>
            {detailLoading ? <p className="text-xs text-gray-400">Loading...</p> : !invTx ? (
              <p className="text-xs text-gray-400">No inventory transactions recorded yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {[
                  { label: 'Store',             val: invTx.store_location ?? '-' },
                  { label: 'Transaction Type',  val: invTx.transaction_type },
                  { label: 'Quantity',          val: `${invTx.qty} ${invTx.uom ?? 'Nos'}` },
                  { label: 'Transaction Date',  val: fmtDateTime(invTx.transaction_date) },
                  { label: 'GRN No.',           val: invTx.grn_no ?? '-' },
                  { label: 'Stock Status',      val: <span className={invTx.stock_status === 'Available' ? 'text-green-600 font-semibold' : 'text-gray-700'}>{invTx.stock_status ?? '-'}</span> },
                ].map(item => (
                  <div key={item.label} className="flex justify-between">
                    <span className="text-gray-500">{item.label}</span>
                    <span className="text-gray-800 font-medium">{item.val}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quality Summary */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">Quality Summary (This Item)</h3>
            {detailLoading ? <p className="text-xs text-gray-400">Loading...</p> : !quality ? (
              <p className="text-xs text-gray-400">No QC inspection recorded yet.</p>
            ) : (
              <div className="flex items-center gap-4">
                {/* Mini donut */}
                <div className="relative w-20 h-20 flex-shrink-0">
                  <svg viewBox="0 0 36 36" className="w-20 h-20 -rotate-90">
                    <circle cx="18" cy="18" r="14" fill="none" stroke="#e5e7eb" strokeWidth="4" />
                    <circle cx="18" cy="18" r="14" fill="none" stroke="#22c55e" strokeWidth="4"
                      strokeDasharray={`${acceptedPct * 0.879} ${100 - acceptedPct * 0.879}`} strokeLinecap="round" />
                    <circle cx="18" cy="18" r="14" fill="none" stroke="#ef4444" strokeWidth="4"
                      strokeDasharray={`${rejectedPct * 0.879} ${100 - rejectedPct * 0.879}`}
                      strokeDashoffset={`-${acceptedPct * 0.879}`} strokeLinecap="round" />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-xs font-bold text-gray-800">Total</span>
                    <span className="text-base font-bold text-gray-900">{totalQcQty}</span>
                  </div>
                </div>
                {/* Legend */}
                <div className="space-y-2 text-xs">
                  {[
                    { color: 'bg-green-500',  label: 'Accepted', val: quality.accepted_qty, pct: acceptedPct },
                    { color: 'bg-red-500',    label: 'Rejected', val: quality.rejected_qty, pct: rejectedPct },
                    { color: 'bg-yellow-400', label: 'Pending',  val: quality.rework_qty,   pct: pendingPct  },
                  ].map(item => (
                    <div key={item.label} className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${item.color}`} />
                      <span className="text-gray-600">{item.label}</span>
                      <span className="ml-auto font-semibold text-gray-800">{item.val} ({item.pct}%)</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
