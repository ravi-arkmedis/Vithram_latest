'use client'

import React, { useState, useCallback } from 'react'
import useSWR from 'swr'
import {
  Settings2, Plus, Search, CheckCircle2, Clock, AlertCircle,
  Play, X, ChevronLeft, Package, Wrench, ClipboardList,
  Users, BarChart2, CalendarDays, FileText, Image as ImageIcon,
  MessageSquare, RefreshCw, ArrowRight, Check, Hourglass,
  AlertTriangle, Truck, Timer, Box,
} from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

// ─── Types ────────────────────────────────────────────────────────────────────

type Assembly = {
  id: string
  asm_number: string
  wo_number: string | null
  order_number: string | null
  customer_name: string | null
  customer_order_no: string | null
  component_code: string
  component_name: string
  drawing_no: string | null
  uom: string | null
  assembly_qty: number
  completed_qty: number
  rejected_qty: number
  status: string
  assembly_line: string | null
  assigned_to: string | null
  planned_start_date: string | null
  planned_end_date: string | null
  actual_start_date: string | null
  actual_end_date: string | null
  sub_components: SubComponent[]
  remarks: string | null
}

type SubComponent = {
  component_code: string
  component_name: string
  qty_required: number
  qty_available: number
}

type AsmOperation = {
  id: string
  assembly_order_id: string
  seq_no: number
  operation_code: string
  operation_name: string
  operator_name: string | null
  work_center: string | null
  planned_start: string | null
  planned_end: string | null
  actual_start: string | null
  actual_end: string | null
  planned_qty: number
  completed_qty: number
  pending_qty: number
  status: string
  remarks: string | null
}

type AsmMaterial = {
  id: string
  assembly_order_id: string
  component_code: string
  component_name: string
  uom: string
  required_qty: number
  reserved_qty: number
  issued_qty: number
  returned_qty: number
  consumed_qty: number
  balance_qty: number
  store_location: string | null
  lot_number: string | null
  serial_number: string | null
  transaction_type: string
  issue_date: string | null
  remarks: string | null
}

type NewAssemblyForm = {
  work_order_id: string
  wo_number: string
  order_number: string
  customer_name: string
  component_code: string
  component_name: string
  uom: string
  assembly_qty: number
  assembly_line: string
  assigned_to: string
  planned_start_date: string
  planned_end_date: string
  remarks: string
}

const EMPTY_FORM: NewAssemblyForm = {
  work_order_id: '', wo_number: '', order_number: '', customer_name: '',
  component_code: '', component_name: '', uom: 'Nos', assembly_qty: 0,
  assembly_line: '', assigned_to: '', planned_start_date: '', planned_end_date: '', remarks: '',
}

// ─── Status config ─────────────────────────────────────────────────────────────

const STATUS_OPTIONS = ['All', 'Pending', 'In Progress', 'QC Pending', 'Completed', 'On Hold']

const STATUS_COLORS: Record<string, string> = {
  'Pending':     'bg-gray-100 text-gray-600',
  'In Progress': 'bg-blue-100 text-blue-700',
  'QC Pending':  'bg-yellow-100 text-yellow-700',
  'Completed':   'bg-green-100 text-green-700',
  'On Hold':     'bg-orange-100 text-orange-700',
}

const OP_STATUS_COLORS: Record<string, string> = {
  'Pending':     'bg-gray-100 text-gray-500',
  'In Progress': 'bg-blue-100 text-blue-700',
  'Completed':   'bg-green-100 text-green-700',
  'On Hold':     'bg-orange-100 text-orange-700',
  'Skipped':     'bg-red-100 text-red-500',
}

const DEFAULT_OPERATIONS = [
  'Base Assembly',
  'Rotor Assembly',
  'Motor Mounting',
  'Seal Installation',
  'Alignment',
  'Final Tightening',
]

// ─── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function pct(completed: number, total: number) {
  return total > 0 ? Math.round((completed / total) * 100) : 0
}

function duration(start: string | null, end: string | null) {
  if (!start || !end) return '—'
  const ms = new Date(end).getTime() - new Date(start).getTime()
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

// ─── View types ───────────────────────────────────────────────────────────────

type View = 'list' | 'execution' | 'material' | 'progress' | 'completion'

// ─── Screen 1: Assembly Control Tower ────────────────────────────────────────

function AssemblyControlTower({
  onSelectOrder,
}: {
  onSelectOrder: (a: Assembly) => void
}) {
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [form, setForm] = useState<NewAssemblyForm>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const params = new URLSearchParams()
  if (statusFilter !== 'All') params.set('status', statusFilter)
  if (search) params.set('search', search)

  const { data, mutate } = useSWR(`/api/assembly?${params}`, fetcher, { refreshInterval: 20000 })
  const assemblies: Assembly[] = data?.assemblies ?? []
  const kpis = data?.kpis ?? {}

  const { data: woData } = useSWR('/api/work-orders?status=Completed&page_size=100', fetcher)
  const wos = woData?.workOrders ?? []

  const handleCreate = useCallback(async () => {
    if (!form.component_name || form.assembly_qty <= 0) return
    setSaving(true)
    try {
      const r = await fetch('/api/assembly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await r.json()
      if (json.assembly) {
        setShowNew(false)
        setForm(EMPTY_FORM)
        mutate()
        onSelectOrder(json.assembly)
      }
    } finally {
      setSaving(false)
    }
  }, [form, mutate, onSelectOrder])

  const kpiCards = [
    { label: 'Orders Pending',       val: kpis.pending       ?? 0, color: 'text-gray-700',   bg: 'bg-gray-50' },
    { label: 'Ready To Assemble',    val: kpis.pending       ?? 0, color: 'text-blue-600',   bg: 'bg-blue-50' },
    { label: 'Waiting Components',   val: kpis.on_hold       ?? 0, color: 'text-orange-600', bg: 'bg-orange-50' },
    { label: 'In Progress',          val: kpis.in_progress   ?? 0, color: 'text-blue-700',   bg: 'bg-blue-50' },
    { label: 'Testing Pending',      val: kpis.qc_pending    ?? 0, color: 'text-yellow-600', bg: 'bg-yellow-50' },
    { label: 'Ready For Dispatch',   val: kpis.completed     ?? 0, color: 'text-green-600',  bg: 'bg-green-50' },
    { label: 'Total Orders',         val: kpis.total         ?? 0, color: 'text-gray-800',   bg: 'bg-white' },
  ]

  return (
    <div className="flex h-full bg-gray-50">
      {/* Left panel */}
      <div className="w-[400px] flex-shrink-0 flex flex-col border-r border-gray-200 bg-white">
        <div className="px-4 py-3 border-b border-gray-200">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h1 className="text-base font-bold text-gray-900">Assembly Control Tower</h1>
              <p className="text-xs text-gray-500">Sub-assembly &amp; final assembly tracking</p>
            </div>
            <button
              onClick={() => setShowNew(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded hover:bg-blue-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> New Assembly
            </button>
          </div>

          {/* Search + filter */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search ASM no, component..."
                className="w-full pl-7 pr-2 py-1.5 border border-gray-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            </div>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="border border-gray-200 rounded text-xs px-2 py-1.5 bg-white focus:outline-none"
            >
              {STATUS_OPTIONS.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>

        {/* Assembly Queue */}
        <div className="flex-1 overflow-y-auto">
          {assemblies.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-gray-400">
              <Settings2 className="w-8 h-8 mb-2 opacity-40" />
              <p className="text-sm">No assembly orders found</p>
            </div>
          ) : assemblies.map(a => (
            <button
              key={a.id}
              onClick={() => onSelectOrder(a)}
              className="w-full text-left px-4 py-3 border-b border-gray-100 hover:bg-blue-50 transition-colors group"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-xs font-bold text-blue-600">{a.asm_number}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_COLORS[a.status] ?? 'bg-gray-100 text-gray-600'}`}>{a.status}</span>
                  </div>
                  <div className="text-sm font-medium text-gray-800 truncate">{a.component_name}</div>
                  <div className="text-xs text-gray-500">{a.customer_name ?? '—'} &middot; {a.wo_number ?? '—'}</div>
                  {a.planned_end_date && (
                    <div className="flex items-center gap-1 mt-1 text-[10px] text-gray-400">
                      <CalendarDays className="w-2.5 h-2.5" /> Due: {fmtDate(a.planned_end_date)}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <div className="text-xs font-bold text-gray-800">{a.completed_qty}/{a.assembly_qty}</div>
                  <div className="text-[10px] text-gray-400">{a.uom ?? 'Nos'}</div>
                  <div className="flex items-center gap-1 text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="text-[10px]">Open</span>
                    <ArrowRight className="w-3 h-3" />
                  </div>
                </div>
              </div>
              <div className="mt-2 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pct(a.completed_qty, a.assembly_qty)}%`,
                    background: a.status === 'Completed' ? '#16a34a' : a.status === 'On Hold' ? '#f97316' : '#3b82f6',
                  }}
                />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: KPI dashboard */}
      <div className="flex-1 p-6 overflow-y-auto">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-gray-900">Assembly Queue Overview</h2>
          <p className="text-sm text-gray-500 mt-0.5">Live status of all assembly orders across the floor</p>
        </div>

        {/* KPI cards — 7 metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-8">
          {kpiCards.map(k => (
            <div key={k.label} className={`${k.bg} border border-gray-200 rounded-xl p-4`}>
              <div className={`text-3xl font-bold ${k.color}`}>{k.val}</div>
              <div className="text-xs text-gray-500 mt-1 leading-tight">{k.label}</div>
            </div>
          ))}
        </div>

        {/* Assembly queue table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <h3 className="text-sm font-semibold text-gray-700">Assembly Queue</h3>
          </div>
          {assemblies.length === 0 ? (
            <div className="py-10 text-center text-gray-400 text-sm">No orders in queue</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    {['ASM No', 'Customer', 'Component', 'Pump Model', 'Delivery Date', 'Component Readiness', 'Status', 'Progress', 'Action'].map(h => (
                      <th key={h} className="text-left px-3 py-2.5 font-semibold text-gray-500 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {assemblies.map(a => {
                    const ready = a.sub_components?.filter(sc => sc.qty_available >= sc.qty_required).length ?? 0
                    const total = a.sub_components?.length ?? 0
                    return (
                      <tr key={a.id} className="border-b border-gray-50 hover:bg-blue-50 transition-colors">
                        <td className="px-3 py-2.5 font-bold text-blue-600">{a.asm_number}</td>
                        <td className="px-3 py-2.5 text-gray-700">{a.customer_name ?? '—'}</td>
                        <td className="px-3 py-2.5 text-gray-800 font-medium max-w-[120px] truncate">{a.component_name}</td>
                        <td className="px-3 py-2.5 text-gray-600">{a.component_code}</td>
                        <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{fmtDate(a.planned_end_date)}</td>
                        <td className="px-3 py-2.5">
                          {total > 0 ? (
                            <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${ready === total ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                              {ready}/{total} Ready
                            </span>
                          ) : <span className="text-gray-400">—</span>}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${STATUS_COLORS[a.status] ?? 'bg-gray-100 text-gray-600'}`}>{a.status}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                              <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct(a.completed_qty, a.assembly_qty)}%` }} />
                            </div>
                            <span className="text-gray-500">{pct(a.completed_qty, a.assembly_qty)}%</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            onClick={() => onSelectOrder(a)}
                            className="flex items-center gap-1 px-2 py-1 bg-blue-600 text-white rounded text-[10px] font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap"
                          >
                            {a.status === 'Pending' ? (
                              <><Play className="w-2.5 h-2.5" /> Start Assembly</>
                            ) : (
                              <><ArrowRight className="w-2.5 h-2.5" /> Open</>
                            )}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* New Assembly modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h2 className="text-base font-bold text-gray-900">New Assembly Order</h2>
              <button onClick={() => setShowNew(false)} className="text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Work Order (Completed WOs)</label>
                <select
                  value={form.work_order_id}
                  onChange={e => {
                    const wo = wos.find((w: { id: string; wo_number: string; component_code: string; component_name: string; uom: string; work_order_qty: number; order_id: string; customer_order_no: string; customer_name: string }) => w.id === e.target.value)
                    setForm(f => ({
                      ...f,
                      work_order_id:  wo?.id              ?? '',
                      wo_number:      wo?.wo_number       ?? '',
                      component_code: wo?.component_code  ?? '',
                      component_name: wo?.component_name  ?? '',
                      uom:            wo?.uom             ?? 'Nos',
                      assembly_qty:   wo?.work_order_qty  ?? 0,
                      order_number:   wo?.customer_order_no ?? '',
                      customer_name:  wo?.customer_name   ?? '',
                    }))
                  }}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                >
                  <option value="">— Select Work Order —</option>
                  {wos.map((wo: { id: string; wo_number: string; component_name: string }) => (
                    <option key={wo.id} value={wo.id}>{wo.wo_number} — {wo.component_name}</option>
                  ))}
                </select>
              </div>
              {([
                { label: 'Component Code',  key: 'component_code' as const,     type: 'text'   },
                { label: 'Component Name',  key: 'component_name' as const,     type: 'text'   },
                { label: 'Customer Name',   key: 'customer_name' as const,      type: 'text'   },
                { label: 'UOM',             key: 'uom' as const,                type: 'text'   },
                { label: 'Assembly Qty',    key: 'assembly_qty' as const,       type: 'number' },
                { label: 'Assembly Line',   key: 'assembly_line' as const,      type: 'text'   },
                { label: 'Assigned To',     key: 'assigned_to' as const,        type: 'text'   },
                { label: 'Planned Start',   key: 'planned_start_date' as const, type: 'date'   },
                { label: 'Planned End',     key: 'planned_end_date' as const,   type: 'date'   },
              ] as const).map(({ label, key, type }) => (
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
                <label className="text-xs font-semibold text-gray-600 block mb-1">Remarks</label>
                <textarea
                  value={form.remarks}
                  onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))}
                  rows={2}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-200">
              <button onClick={() => setShowNew(false)} className="px-4 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button
                onClick={handleCreate}
                disabled={saving || !form.component_name || form.assembly_qty <= 0}
                className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded hover:bg-blue-700 disabled:opacity-40 transition-colors"
              >
                {saving ? 'Creating...' : 'Create Assembly Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Screen 2: Assembly Order Execution ──────────────────────────────────────

const EXEC_TABS = [
  { id: 'header',     label: 'Assembly Header', icon: <ClipboardList className="w-3.5 h-3.5" /> },
  { id: 'components', label: 'Components',       icon: <Package className="w-3.5 h-3.5" /> },
  { id: 'materials',  label: 'Material Issue',   icon: <Box className="w-3.5 h-3.5" /> },
  { id: 'operations', label: 'Operations',       icon: <Wrench className="w-3.5 h-3.5" /> },
  { id: 'operators',  label: 'Operators',        icon: <Users className="w-3.5 h-3.5" /> },
  { id: 'progress',   label: 'Progress',         icon: <BarChart2 className="w-3.5 h-3.5" /> },
  { id: 'timeline',   label: 'Timeline',         icon: <CalendarDays className="w-3.5 h-3.5" /> },
  { id: 'photos',     label: 'Photos',           icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { id: 'documents',  label: 'Documents',        icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'remarks',    label: 'Remarks',          icon: <MessageSquare className="w-3.5 h-3.5" /> },
]

function AssemblyOrderExecution({
  assembly,
  onBack,
  onNavigate,
  onStatusChange,
}: {
  assembly: Assembly
  onBack: () => void
  onNavigate: (view: View) => void
  onStatusChange: (updated: Assembly) => void
}) {
  const [activeTab, setActiveTab] = useState('header')
  const [saving, setSaving] = useState(false)
  const [remarkText, setRemarkText] = useState(assembly.remarks ?? '')
  const [savingRemark, setSavingRemark] = useState(false)

  const { data: opsData, mutate: mutateOps } = useSWR(
    `/api/assembly/operations?assembly_order_id=${assembly.id}`,
    fetcher,
  )
  const operations: AsmOperation[] = opsData?.operations ?? []

  const { data: matData } = useSWR(
    `/api/assembly/materials?assembly_order_id=${assembly.id}`,
    fetcher,
  )
  const materials: AsmMaterial[] = matData?.materials ?? []

  const handleStatusChange = useCallback(async (newStatus: string) => {
    setSaving(true)
    try {
      const updates: Record<string, unknown> = { id: assembly.id, status: newStatus }
      if (newStatus === 'In Progress') updates.actual_start_date = new Date().toISOString().split('T')[0]
      if (newStatus === 'Completed')   updates.actual_end_date   = new Date().toISOString().split('T')[0]
      const r = await fetch('/api/assembly', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      const json = await r.json()
      if (json.assembly) onStatusChange(json.assembly)
    } finally {
      setSaving(false)
    }
  }, [assembly.id, onStatusChange])

  const handleSaveRemark = useCallback(async () => {
    setSavingRemark(true)
    try {
      await fetch('/api/assembly', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: assembly.id, remarks: remarkText }),
      })
    } finally {
      setSavingRemark(false)
    }
  }, [assembly.id, remarkText])

  const progressPct = pct(assembly.completed_qty, assembly.assembly_qty)
  const opsCompleted = operations.filter(o => o.status === 'Completed').length

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Top header */}
      <div className="bg-white border-b border-gray-200 px-5 py-3">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={onBack} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 transition-colors">
            <ChevronLeft className="w-4 h-4" /> Assembly
          </button>
          <span className="text-gray-300">/</span>
          <span className="text-xs text-gray-700 font-semibold">{assembly.asm_number}</span>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-gray-900">{assembly.asm_number}</h2>
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${STATUS_COLORS[assembly.status] ?? 'bg-gray-100 text-gray-600'}`}>{assembly.status}</span>
            </div>
            <p className="text-sm text-gray-600 mt-0.5">{assembly.component_name} <span className="text-gray-400">·</span> {assembly.component_code}</p>
            <p className="text-xs text-gray-400">{assembly.customer_name ?? '—'} &nbsp;·&nbsp; WO: {assembly.wo_number ?? '—'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {assembly.status === 'Pending' && (
              <button onClick={() => handleStatusChange('In Progress')} disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded hover:bg-blue-700 disabled:opacity-40 transition-colors">
                <Play className="w-3.5 h-3.5" /> Start Assembly
              </button>
            )}
            {assembly.status === 'In Progress' && (
              <>
                <button onClick={() => onNavigate('materials')} className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 text-white text-xs font-semibold rounded hover:bg-purple-700 transition-colors">
                  <Box className="w-3.5 h-3.5" /> Material Issue
                </button>
                <button onClick={() => onNavigate('progress')} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded hover:bg-indigo-700 transition-colors">
                  <BarChart2 className="w-3.5 h-3.5" /> Assembly Progress
                </button>
                <button onClick={() => handleStatusChange('QC Pending')} disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-yellow-500 text-white text-xs font-semibold rounded hover:bg-yellow-600 disabled:opacity-40 transition-colors">
                  <AlertCircle className="w-3.5 h-3.5" /> Send to QC
                </button>
              </>
            )}
            {assembly.status === 'QC Pending' && (
              <button onClick={() => handleStatusChange('Completed')} disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white text-xs font-semibold rounded hover:bg-green-700 disabled:opacity-40 transition-colors">
                <CheckCircle2 className="w-3.5 h-3.5" /> Mark QC Passed
              </button>
            )}
            {assembly.status === 'Completed' && (
              <button onClick={() => onNavigate('completion')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white text-xs font-semibold rounded hover:bg-green-700 transition-colors">
                <Truck className="w-3.5 h-3.5" /> Assembly Completion
              </button>
            )}
            {['Pending', 'In Progress'].includes(assembly.status) && (
              <button onClick={() => handleStatusChange('On Hold')} disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-orange-400 text-orange-600 text-xs font-semibold rounded hover:bg-orange-50 disabled:opacity-40 transition-colors">
                <Clock className="w-3.5 h-3.5" /> Put On Hold
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="bg-white border-b border-gray-200 px-5 overflow-x-auto">
        <div className="flex gap-0.5 min-w-max">
          {EXEC_TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-5">
        {/* Assembly Header tab */}
        {activeTab === 'header' && (
          <div className="max-w-3xl space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-4">Assembly Header Details</h3>
              <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-sm">
                {([
                  ['ASM Number',    assembly.asm_number],
                  ['Status',        assembly.status],
                  ['Work Order',    assembly.wo_number     ?? '—'],
                  ['Order Number',  assembly.order_number  ?? '—'],
                  ['Customer',      assembly.customer_name ?? '—'],
                  ['Component',     assembly.component_name],
                  ['Component Code',assembly.component_code],
                  ['UOM',           assembly.uom           ?? 'Nos'],
                  ['Assembly Qty',  String(assembly.assembly_qty)],
                  ['Completed Qty', String(assembly.completed_qty)],
                  ['Rejected Qty',  String(assembly.rejected_qty)],
                  ['Assembly Line', assembly.assembly_line ?? '—'],
                  ['Assigned To',   assembly.assigned_to  ?? '—'],
                  ['Planned Start', fmtDate(assembly.planned_start_date)],
                  ['Planned End',   fmtDate(assembly.planned_end_date)],
                  ['Actual Start',  fmtDate(assembly.actual_start_date)],
                  ['Actual End',    fmtDate(assembly.actual_end_date)],
                ] as [string, string][]).map(([label, val]) => (
                  <div key={label}>
                    <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{label}</div>
                    <div className="text-gray-800 font-medium">{val}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Progress bar */}
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-gray-700">Assembly Progress</span>
                <span className="text-sm font-bold text-blue-600">{progressPct}%</span>
              </div>
              <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${progressPct}%`,
                    background: progressPct === 100 ? '#16a34a' : '#3b82f6',
                  }}
                />
              </div>
              <div className="flex justify-between mt-2 text-xs text-gray-500">
                <span>{assembly.completed_qty} completed</span>
                <span>{assembly.assembly_qty - assembly.completed_qty} remaining</span>
              </div>
            </div>
          </div>
        )}

        {/* Component Checklist tab */}
        {activeTab === 'components' && (
          <div className="max-w-3xl">
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-700">Component Checklist</h3>
                <p className="text-xs text-gray-500 mt-0.5">Sub-components required for this assembly order</p>
              </div>
              {assembly.sub_components?.length > 0 ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      {['Component Code', 'Component Name', 'Required', 'Available', 'Status'].map(h => (
                        <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {assembly.sub_components.map((sc, i) => {
                      const ok = sc.qty_available >= sc.qty_required
                      return (
                        <tr key={i} className="border-b border-gray-50">
                          <td className="px-4 py-3 text-xs text-gray-500 font-mono">{sc.component_code}</td>
                          <td className="px-4 py-3 text-gray-800 font-medium">{sc.component_name}</td>
                          <td className="px-4 py-3 text-gray-700 font-medium">{sc.qty_required}</td>
                          <td className={`px-4 py-3 font-bold ${ok ? 'text-green-600' : 'text-red-600'}`}>{sc.qty_available}</td>
                          <td className="px-4 py-3">
                            {ok ? (
                              <span className="flex items-center gap-1 text-green-600 text-xs font-medium">
                                <Check className="w-3.5 h-3.5" /> Ready
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-red-600 text-xs font-medium">
                                <AlertTriangle className="w-3.5 h-3.5" /> Insufficient
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="py-10 text-center text-gray-400 text-sm">No sub-components defined for this assembly order</div>
              )}
            </div>
          </div>
        )}

        {/* Material Issue tab */}
        {activeTab === 'materials' && (
          <div className="max-w-4xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-gray-700">Material Issue Log</h3>
                <p className="text-xs text-gray-500">Materials issued, returned and reserved for this assembly</p>
              </div>
              <button
                onClick={() => onNavigate('materials')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 text-white text-xs font-semibold rounded hover:bg-purple-700 transition-colors"
              >
                <Box className="w-3.5 h-3.5" /> Open Material Issue Screen
              </button>
            </div>
            {materials.length > 0 ? (
              <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        {['Component', 'UOM', 'Required', 'Reserved', 'Issued', 'Balance', 'Store', 'Lot #', 'Type'].map(h => (
                          <th key={h} className="text-left px-3 py-2.5 font-semibold text-gray-500 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {materials.map(m => (
                        <tr key={m.id} className="border-b border-gray-50">
                          <td className="px-3 py-2 text-gray-800 font-medium">{m.component_name}</td>
                          <td className="px-3 py-2 text-gray-500">{m.uom}</td>
                          <td className="px-3 py-2 text-gray-700">{m.required_qty}</td>
                          <td className="px-3 py-2 text-blue-600">{m.reserved_qty}</td>
                          <td className="px-3 py-2 text-green-600 font-medium">{m.issued_qty}</td>
                          <td className={`px-3 py-2 font-medium ${(m.balance_qty ?? 0) < 0 ? 'text-red-600' : 'text-gray-700'}`}>{m.balance_qty ?? 0}</td>
                          <td className="px-3 py-2 text-gray-500">{m.store_location ?? '—'}</td>
                          <td className="px-3 py-2 text-gray-500">{m.lot_number ?? '—'}</td>
                          <td className="px-3 py-2">
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-100 text-blue-700">{m.transaction_type}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-gray-200 rounded-xl py-10 text-center text-gray-400 text-sm">
                No materials issued yet.{' '}
                <button onClick={() => onNavigate('materials')} className="text-blue-500 underline">Issue materials now</button>
              </div>
            )}
          </div>
        )}

        {/* Assembly Operations tab */}
        {activeTab === 'operations' && (
          <div className="max-w-4xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-gray-700">Assembly Operations</h3>
                <p className="text-xs text-gray-500">{opsCompleted} / {operations.length} operations completed</p>
              </div>
              <button
                onClick={() => onNavigate('progress')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded hover:bg-indigo-700 transition-colors"
              >
                <BarChart2 className="w-3.5 h-3.5" /> Open Progress Screen
              </button>
            </div>
            {operations.length > 0 ? (
              <div className="space-y-2">
                {operations.map(op => (
                  <div key={op.id} className="bg-white border border-gray-200 rounded-xl p-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-gray-400">#{op.seq_no}</span>
                          <span className="text-sm font-semibold text-gray-800">{op.operation_name}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${OP_STATUS_COLORS[op.status] ?? 'bg-gray-100 text-gray-500'}`}>{op.status}</span>
                        </div>
                        <div className="flex gap-4 text-xs text-gray-500">
                          {op.operator_name && <span>Operator: {op.operator_name}</span>}
                          {op.work_center && <span>Work Center: {op.work_center}</span>}
                        </div>
                      </div>
                      <div className="text-right text-xs text-gray-500">
                        {op.actual_start && <div>Start: {fmtDate(op.actual_start)}</div>}
                        {op.actual_end && <div>End: {fmtDate(op.actual_end)}</div>}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-3 pt-3 border-t border-gray-50 text-xs">
                      <div><span className="text-gray-400">Completed Qty:</span> <span className="font-medium text-green-600">{op.completed_qty}</span></div>
                      <div><span className="text-gray-400">Pending Qty:</span> <span className="font-medium text-orange-600">{op.pending_qty}</span></div>
                      <div><span className="text-gray-400">Planned Qty:</span> <span className="font-medium">{op.planned_qty}</span></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white border border-gray-200 rounded-xl py-10 text-center text-gray-400 text-sm">
                No operations logged yet.{' '}
                <button onClick={() => onNavigate('progress')} className="text-blue-500 underline">Go to progress screen</button>
              </div>
            )}
          </div>
        )}

        {/* Operator Assignment tab */}
        {activeTab === 'operators' && (
          <div className="max-w-2xl">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-4">Operator Assignment</h3>
              {assembly.assigned_to ? (
                <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-sm">
                    {assembly.assigned_to.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-gray-800">{assembly.assigned_to}</div>
                    <div className="text-xs text-gray-500">Assembly Lead</div>
                  </div>
                  <span className="ml-auto px-2 py-0.5 bg-green-100 text-green-700 text-xs font-medium rounded">Assigned</span>
                </div>
              ) : (
                <p className="text-sm text-gray-400">No operator assigned yet.</p>
              )}
              {operations.filter(o => o.operator_name).length > 0 && (
                <div className="mt-4">
                  <h4 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-3">Operation Operators</h4>
                  <div className="space-y-2">
                    {operations.filter(o => o.operator_name).map(op => (
                      <div key={op.id} className="flex items-center justify-between text-sm px-3 py-2 rounded-lg border border-gray-100">
                        <span className="text-gray-600">{op.operation_name}</span>
                        <span className="font-medium text-gray-800">{op.operator_name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Assembly Progress tab */}
        {activeTab === 'progress' && (
          <div className="max-w-3xl space-y-4">
            <div className="flex justify-end">
              <button onClick={() => onNavigate('progress')} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded hover:bg-indigo-700 transition-colors">
                <BarChart2 className="w-3.5 h-3.5" /> Live Progress Screen
              </button>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-700">Overall Progress</h3>
                <span className="text-2xl font-bold text-blue-600">{progressPct}%</span>
              </div>
              <div className="h-4 bg-gray-100 rounded-full overflow-hidden mb-3">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${progressPct}%`, background: progressPct === 100 ? '#16a34a' : '#3b82f6' }}
                />
              </div>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div className="text-center">
                  <div className="text-xl font-bold text-green-600">{assembly.completed_qty}</div>
                  <div className="text-xs text-gray-500">Completed</div>
                </div>
                <div className="text-center">
                  <div className="text-xl font-bold text-red-500">{assembly.rejected_qty}</div>
                  <div className="text-xs text-gray-500">Rejected</div>
                </div>
                <div className="text-center">
                  <div className="text-xl font-bold text-gray-600">{assembly.assembly_qty}</div>
                  <div className="text-xs text-gray-500">Total</div>
                </div>
              </div>
            </div>
            {operations.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100">
                  <h3 className="text-sm font-semibold text-gray-700">Operation Progress</h3>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      {['Operation', 'Operator', 'Start', 'End', 'Status', 'Completed', 'Pending'].map(h => (
                        <th key={h} className="text-left px-3 py-2 font-semibold text-gray-500 uppercase tracking-wide text-[10px]">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {operations.map(op => (
                      <tr key={op.id} className="border-b border-gray-50">
                        <td className="px-3 py-2 font-medium text-gray-800">{op.operation_name}</td>
                        <td className="px-3 py-2 text-gray-600">{op.operator_name ?? '—'}</td>
                        <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{fmtDate(op.actual_start)}</td>
                        <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{fmtDate(op.actual_end)}</td>
                        <td className="px-3 py-2">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${OP_STATUS_COLORS[op.status] ?? 'bg-gray-100 text-gray-500'}`}>{op.status}</span>
                        </td>
                        <td className="px-3 py-2 text-green-600 font-medium">{op.completed_qty}</td>
                        <td className="px-3 py-2 text-orange-500">{op.pending_qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Assembly Timeline tab */}
        {activeTab === 'timeline' && (
          <div className="max-w-2xl">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-4">Assembly Timeline</h3>
              <div className="space-y-0">
                {[
                  { label: 'Assembly Order Created', date: null, done: true, icon: <ClipboardList className="w-4 h-4" /> },
                  { label: 'Materials Issued',        date: null, done: materials.length > 0, icon: <Box className="w-4 h-4" /> },
                  { label: 'Assembly Started',        date: assembly.actual_start_date, done: !!assembly.actual_start_date, icon: <Play className="w-4 h-4" /> },
                  { label: 'Operations In Progress',  date: null, done: operations.some(o => o.status === 'In Progress'), icon: <Wrench className="w-4 h-4" /> },
                  { label: 'All Operations Completed',date: null, done: operations.length > 0 && operations.every(o => o.status === 'Completed'), icon: <Check className="w-4 h-4" /> },
                  { label: 'Sent to QC',              date: null, done: ['QC Pending', 'Completed'].includes(assembly.status), icon: <AlertCircle className="w-4 h-4" /> },
                  { label: 'Assembly Completed',      date: assembly.actual_end_date, done: assembly.status === 'Completed', icon: <CheckCircle2 className="w-4 h-4" /> },
                  { label: 'Ready for Dispatch',      date: null, done: assembly.status === 'Completed', icon: <Truck className="w-4 h-4" /> },
                ].map((step, i, arr) => (
                  <div key={step.label} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${step.done ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-400'}`}>
                        {step.icon}
                      </div>
                      {i < arr.length - 1 && <div className={`w-0.5 h-6 mt-0.5 ${step.done ? 'bg-green-300' : 'bg-gray-200'}`} />}
                    </div>
                    <div className="pb-6">
                      <div className={`text-sm font-medium ${step.done ? 'text-gray-800' : 'text-gray-400'}`}>{step.label}</div>
                      {step.date && <div className="text-xs text-gray-500 mt-0.5">{fmtDate(step.date)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Photos tab */}
        {activeTab === 'photos' && (
          <div className="max-w-2xl">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Assembly Photos</h3>
              <div className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center">
                <ImageIcon className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-400">No photos uploaded yet</p>
                <p className="text-xs text-gray-400 mt-1">Photo upload functionality will be available soon</p>
              </div>
            </div>
          </div>
        )}

        {/* Documents tab */}
        {activeTab === 'documents' && (
          <div className="max-w-2xl">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Assembly Documents</h3>
              <div className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center">
                <FileText className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-400">No documents uploaded yet</p>
                <p className="text-xs text-gray-400 mt-1">Document upload functionality will be available soon</p>
              </div>
            </div>
          </div>
        )}

        {/* Remarks tab */}
        {activeTab === 'remarks' && (
          <div className="max-w-2xl">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Assembly Remarks</h3>
              <textarea
                value={remarkText}
                onChange={e => setRemarkText(e.target.value)}
                rows={6}
                placeholder="Add remarks, notes, or observations about this assembly order..."
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
              />
              <div className="flex justify-end mt-3">
                <button
                  onClick={handleSaveRemark}
                  disabled={savingRemark}
                  className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded hover:bg-blue-700 disabled:opacity-40 transition-colors"
                >
                  {savingRemark ? 'Saving...' : 'Save Remarks'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Screen 3: Assembly Material Issue ───────────────────────────────────────

function AssemblyMaterialIssue({
  assembly,
  onBack,
}: {
  assembly: Assembly
  onBack: () => void
}) {
  const [showForm, setShowForm] = useState(false)
  const [txType, setTxType] = useState('Issue')
  const [form, setForm] = useState({
    component_code: '', component_name: '', uom: 'Nos',
    required_qty: 0, reserved_qty: 0, issued_qty: 0, returned_qty: 0, consumed_qty: 0,
    store_location: '', lot_number: '', serial_number: '',
    issue_date: new Date().toISOString().split('T')[0], remarks: '',
  })
  const [saving, setSaving] = useState(false)

  const { data, mutate } = useSWR(
    `/api/assembly/materials?assembly_order_id=${assembly.id}`,
    fetcher,
    { refreshInterval: 15000 },
  )
  const materials: AsmMaterial[] = data?.materials ?? []

  const handleSubmit = useCallback(async () => {
    if (!form.component_name) return
    setSaving(true)
    try {
      await fetch('/api/assembly/materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          assembly_order_id: assembly.id,
          asm_number: assembly.asm_number,
          transaction_type: txType,
        }),
      })
      setShowForm(false)
      setForm({ component_code: '', component_name: '', uom: 'Nos', required_qty: 0, reserved_qty: 0, issued_qty: 0, returned_qty: 0, consumed_qty: 0, store_location: '', lot_number: '', serial_number: '', issue_date: new Date().toISOString().split('T')[0], remarks: '' })
      mutate()
    } finally {
      setSaving(false)
    }
  }, [form, txType, assembly.id, assembly.asm_number, mutate])

  // Pre-fill from sub_components
  const fillFromComponent = (sc: SubComponent) => {
    setForm(f => ({
      ...f,
      component_code: sc.component_code,
      component_name: sc.component_name,
      required_qty: sc.qty_required,
      issued_qty: sc.qty_required,
    }))
  }

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-5 py-3">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={onBack} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 transition-colors">
            <ChevronLeft className="w-4 h-4" /> {assembly.asm_number}
          </button>
          <span className="text-gray-300">/</span>
          <span className="text-xs font-semibold text-gray-700">Material Issue</span>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900">Assembly Material Issue</h2>
            <p className="text-xs text-gray-500">{assembly.asm_number} &middot; {assembly.component_name}</p>
          </div>
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 text-white text-xs font-semibold rounded hover:bg-purple-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Issue Material
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {/* Quick-issue from sub-components */}
        {assembly.sub_components?.length > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-5">
            <h3 className="text-xs font-semibold text-blue-800 uppercase tracking-wide mb-2">Quick Issue from BOM Components</h3>
            <div className="flex flex-wrap gap-2">
              {assembly.sub_components.map((sc, i) => (
                <button
                  key={i}
                  onClick={() => { fillFromComponent(sc); setShowForm(true); setTxType('Issue') }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-blue-200 rounded-lg text-xs text-blue-700 hover:bg-blue-100 transition-colors"
                >
                  <Box className="w-3 h-3" /> {sc.component_name}
                  <span className="text-blue-400">({sc.qty_required})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Actions row */}
        <div className="flex gap-2 mb-4">
          {['Issue Material', 'Return Material', 'Reserve Material', 'Replace Component'].map(action => (
            <button
              key={action}
              onClick={() => {
                setTxType(action.split(' ')[0])
                setShowForm(true)
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 bg-white rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors"
            >
              {action}
            </button>
          ))}
        </div>

        {/* Materials table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-700">Material Issue Log</h3>
            <span className="text-xs text-gray-500">{materials.length} entries</span>
          </div>
          {materials.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">No materials issued yet for this assembly order</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    {['Component', 'UOM', 'Required', 'Reserved', 'Issued', 'Balance', 'Store Location', 'Lot Number', 'Serial Number', 'Type', 'Date'].map(h => (
                      <th key={h} className="text-left px-3 py-2.5 font-semibold text-gray-500 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {materials.map(m => (
                    <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="px-3 py-2.5 font-medium text-gray-800">{m.component_name}</td>
                      <td className="px-3 py-2.5 text-gray-500">{m.uom}</td>
                      <td className="px-3 py-2.5 text-gray-700">{m.required_qty}</td>
                      <td className="px-3 py-2.5 text-blue-600">{m.reserved_qty}</td>
                      <td className="px-3 py-2.5 text-green-600 font-medium">{m.issued_qty}</td>
                      <td className={`px-3 py-2.5 font-medium ${(m.balance_qty ?? 0) < 0 ? 'text-red-600' : 'text-gray-700'}`}>{m.balance_qty ?? 0}</td>
                      <td className="px-3 py-2.5 text-gray-500">{m.store_location ?? '—'}</td>
                      <td className="px-3 py-2.5 text-gray-500">{m.lot_number ?? '—'}</td>
                      <td className="px-3 py-2.5 text-gray-500">{m.serial_number ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          m.transaction_type === 'Issue'   ? 'bg-green-100 text-green-700' :
                          m.transaction_type === 'Return'  ? 'bg-orange-100 text-orange-700' :
                          m.transaction_type === 'Reserve' ? 'bg-blue-100 text-blue-700' :
                          'bg-purple-100 text-purple-700'
                        }`}>{m.transaction_type}</span>
                      </td>
                      <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">{m.issue_date ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Issue Material Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h2 className="text-base font-bold text-gray-900">{txType} Material</h2>
              <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Transaction Type</label>
                <select
                  value={txType}
                  onChange={e => setTxType(e.target.value)}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                >
                  {['Issue', 'Return', 'Reserve', 'Replace'].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              {([
                { label: 'Component Code',  key: 'component_code' as const,  type: 'text'   },
                { label: 'Component Name',  key: 'component_name' as const,  type: 'text'   },
                { label: 'UOM',             key: 'uom' as const,             type: 'text'   },
                { label: 'Required Qty',    key: 'required_qty' as const,    type: 'number' },
                { label: 'Reserved Qty',    key: 'reserved_qty' as const,    type: 'number' },
                { label: 'Issued Qty',      key: 'issued_qty' as const,      type: 'number' },
                { label: 'Consumed Qty',    key: 'consumed_qty' as const,    type: 'number' },
                { label: 'Returned Qty',    key: 'returned_qty' as const,    type: 'number' },
                { label: 'Store Location',  key: 'store_location' as const,  type: 'text'   },
                { label: 'Lot Number',      key: 'lot_number' as const,      type: 'text'   },
                { label: 'Serial Number',   key: 'serial_number' as const,   type: 'text'   },
                { label: 'Issue Date',      key: 'issue_date' as const,      type: 'date'   },
              ] as const).map(({ label, key, type }) => (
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
                <label className="text-xs font-semibold text-gray-600 block mb-1">Remarks</label>
                <textarea
                  value={form.remarks}
                  onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))}
                  rows={2}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-200">
              <button onClick={() => setShowForm(false)} className="px-4 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button
                onClick={handleSubmit}
                disabled={saving || !form.component_name}
                className="px-4 py-2 bg-purple-600 text-white text-sm font-semibold rounded hover:bg-purple-700 disabled:opacity-40 transition-colors"
              >
                {saving ? 'Saving...' : `${txType} Material`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Screen 4: Assembly Progress ─────────────────────────────────────────────

function AssemblyProgress({
  assembly,
  onBack,
}: {
  assembly: Assembly
  onBack: () => void
}) {
  const [showForm, setShowForm] = useState(false)
  const [editOp, setEditOp] = useState<AsmOperation | null>(null)
  const [opForm, setOpForm] = useState({
    seq_no: 1, operation_code: '', operation_name: '', operator_name: '',
    work_center: '', planned_qty: 0, completed_qty: 0, pending_qty: 0,
    actual_start: '', actual_end: '', remarks: '',
  })
  const [saving, setSaving] = useState(false)

  const { data, mutate } = useSWR(
    `/api/assembly/operations?assembly_order_id=${assembly.id}`,
    fetcher,
    { refreshInterval: 10000 },
  )
  const operations: AsmOperation[] = data?.operations ?? []

  const handleStartOp = useCallback(async (op: AsmOperation) => {
    setSaving(true)
    try {
      await fetch('/api/assembly/operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: op.id,
          status: 'In Progress',
          actual_start: new Date().toISOString(),
        }),
      })
      mutate()
    } finally {
      setSaving(false)
    }
  }, [mutate])

  const handleCompleteOp = useCallback(async (op: AsmOperation, completedQty: number) => {
    setSaving(true)
    try {
      await fetch('/api/assembly/operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: op.id,
          status: 'Completed',
          completed_qty: completedQty,
          pending_qty: 0,
          actual_end: new Date().toISOString(),
        }),
      })
      mutate()
    } finally {
      setSaving(false)
    }
  }, [mutate])

  const handleCreateOp = useCallback(async () => {
    if (!opForm.operation_name) return
    setSaving(true)
    try {
      await fetch('/api/assembly/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...opForm,
          assembly_order_id: assembly.id,
          asm_number: assembly.asm_number,
          status: 'Pending',
        }),
      })
      setShowForm(false)
      setOpForm({ seq_no: operations.length + 2, operation_code: '', operation_name: '', operator_name: '', work_center: '', planned_qty: 0, completed_qty: 0, pending_qty: 0, actual_start: '', actual_end: '', remarks: '' })
      mutate()
    } finally {
      setSaving(false)
    }
  }, [opForm, assembly.id, assembly.asm_number, operations.length, mutate])

  const handleUpdateOp = useCallback(async () => {
    if (!editOp) return
    setSaving(true)
    try {
      await fetch('/api/assembly/operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editOp.id, ...opForm }),
      })
      setEditOp(null)
      mutate()
    } finally {
      setSaving(false)
    }
  }, [editOp, opForm, mutate])

  const completedOps = operations.filter(o => o.status === 'Completed').length
  const totalOps = operations.length

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-5 py-3">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={onBack} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 transition-colors">
            <ChevronLeft className="w-4 h-4" /> {assembly.asm_number}
          </button>
          <span className="text-gray-300">/</span>
          <span className="text-xs font-semibold text-gray-700">Assembly Progress</span>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900">Assembly Progress</h2>
            <p className="text-xs text-gray-500">{assembly.asm_number} &middot; Live operation execution</p>
          </div>
          <button
            onClick={() => { setShowForm(true); setOpForm(f => ({ ...f, seq_no: operations.length + 1 })) }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded hover:bg-indigo-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Operation
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {/* Quick-add default operations */}
        {operations.length === 0 && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 mb-5">
            <h3 className="text-xs font-semibold text-indigo-800 uppercase tracking-wide mb-2">Quick-add Standard Operations</h3>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_OPERATIONS.map((op, i) => (
                <button
                  key={op}
                  onClick={async () => {
                    await fetch('/api/assembly/operations', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        assembly_order_id: assembly.id,
                        asm_number: assembly.asm_number,
                        seq_no: i + 1,
                        operation_name: op,
                        status: 'Pending',
                        planned_qty: assembly.assembly_qty,
                        pending_qty: assembly.assembly_qty,
                      }),
                    })
                    mutate()
                  }}
                  className="flex items-center gap-1 px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs text-indigo-700 hover:bg-indigo-100 transition-colors"
                >
                  <Plus className="w-3 h-3" /> {op}
                </button>
              ))}
              <button
                onClick={async () => {
                  for (let i = 0; i < DEFAULT_OPERATIONS.length; i++) {
                    await fetch('/api/assembly/operations', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        assembly_order_id: assembly.id,
                        asm_number: assembly.asm_number,
                        seq_no: i + 1,
                        operation_name: DEFAULT_OPERATIONS[i],
                        status: 'Pending',
                        planned_qty: assembly.assembly_qty,
                        pending_qty: assembly.assembly_qty,
                      }),
                    })
                  }
                  mutate()
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 transition-colors"
              >
                Add All Standard Operations
              </button>
            </div>
          </div>
        )}

        {/* Summary bar */}
        {totalOps > 0 && (
          <div className="bg-white border border-gray-200 rounded-xl p-4 mb-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-gray-700">Operations Progress</span>
              <span className="text-sm font-bold text-indigo-600">{completedOps}/{totalOps} Completed</span>
            </div>
            <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500 rounded-full transition-all"
                style={{ width: `${totalOps > 0 ? Math.round((completedOps / totalOps) * 100) : 0}%` }}
              />
            </div>
          </div>
        )}

        {/* Operations list */}
        {operations.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-xl py-12 text-center text-gray-400 text-sm">
            No operations logged yet. Add operations above or use quick-add.
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    {['#', 'Operation', 'Operator', 'Work Center', 'Start Time', 'End Time', 'Status', 'Completed Qty', 'Pending Qty', 'Remarks', 'Actions'].map(h => (
                      <th key={h} className="text-left px-3 py-2.5 font-semibold text-gray-500 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {operations.map(op => (
                    <tr key={op.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="px-3 py-3 text-gray-400 font-mono">{op.seq_no}</td>
                      <td className="px-3 py-3 font-medium text-gray-800 whitespace-nowrap">{op.operation_name}</td>
                      <td className="px-3 py-3 text-gray-600">{op.operator_name ?? '—'}</td>
                      <td className="px-3 py-3 text-gray-600">{op.work_center ?? '—'}</td>
                      <td className="px-3 py-3 text-gray-500 whitespace-nowrap">
                        {op.actual_start ? new Date(op.actual_start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                      <td className="px-3 py-3 text-gray-500 whitespace-nowrap">
                        {op.actual_end ? new Date(op.actual_end).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${OP_STATUS_COLORS[op.status] ?? 'bg-gray-100 text-gray-500'}`}>{op.status}</span>
                      </td>
                      <td className="px-3 py-3 text-green-600 font-medium">{op.completed_qty}</td>
                      <td className="px-3 py-3 text-orange-500">{op.pending_qty}</td>
                      <td className="px-3 py-3 text-gray-500 max-w-[120px] truncate">{op.remarks ?? '—'}</td>
                      <td className="px-3 py-3">
                        <div className="flex gap-1">
                          {op.status === 'Pending' && (
                            <button
                              onClick={() => handleStartOp(op)}
                              disabled={saving}
                              className="px-2 py-1 bg-blue-600 text-white rounded text-[10px] font-semibold hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap"
                            >
                              Start
                            </button>
                          )}
                          {op.status === 'In Progress' && (
                            <button
                              onClick={() => handleCompleteOp(op, op.planned_qty)}
                              disabled={saving}
                              className="px-2 py-1 bg-green-600 text-white rounded text-[10px] font-semibold hover:bg-green-700 disabled:opacity-40 whitespace-nowrap"
                            >
                              Complete
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setEditOp(op)
                              setOpForm({
                                seq_no: op.seq_no,
                                operation_code: op.operation_code,
                                operation_name: op.operation_name,
                                operator_name: op.operator_name ?? '',
                                work_center: op.work_center ?? '',
                                planned_qty: op.planned_qty,
                                completed_qty: op.completed_qty,
                                pending_qty: op.pending_qty,
                                actual_start: op.actual_start ?? '',
                                actual_end: op.actual_end ?? '',
                                remarks: op.remarks ?? '',
                              })
                            }}
                            className="px-2 py-1 border border-gray-200 text-gray-600 rounded text-[10px] hover:bg-gray-50"
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Operation Modal */}
      {(showForm || editOp) && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h2 className="text-base font-bold text-gray-900">{editOp ? 'Edit Operation' : 'Add Operation'}</h2>
              <button onClick={() => { setShowForm(false); setEditOp(null) }} className="text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {/* Quick select from defaults */}
              {!editOp && (
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Quick Select Operation</label>
                  <div className="flex flex-wrap gap-1">
                    {DEFAULT_OPERATIONS.map(op => (
                      <button
                        key={op}
                        onClick={() => setOpForm(f => ({ ...f, operation_name: op }))}
                        className={`px-2 py-1 rounded text-[10px] border transition-colors ${opForm.operation_name === op ? 'bg-indigo-600 text-white border-indigo-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {([
                { label: 'Seq No',          key: 'seq_no' as const,          type: 'number' },
                { label: 'Operation Code',  key: 'operation_code' as const,  type: 'text'   },
                { label: 'Operation Name',  key: 'operation_name' as const,  type: 'text'   },
                { label: 'Operator Name',   key: 'operator_name' as const,   type: 'text'   },
                { label: 'Work Center',     key: 'work_center' as const,     type: 'text'   },
                { label: 'Planned Qty',     key: 'planned_qty' as const,     type: 'number' },
                { label: 'Completed Qty',   key: 'completed_qty' as const,   type: 'number' },
                { label: 'Pending Qty',     key: 'pending_qty' as const,     type: 'number' },
              ] as const).map(({ label, key, type }) => (
                <div key={key}>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">{label}</label>
                  <input
                    type={type}
                    value={String(opForm[key])}
                    onChange={e => setOpForm(f => ({ ...f, [key]: type === 'number' ? parseFloat(e.target.value) || 0 : e.target.value }))}
                    className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-400"
                  />
                </div>
              ))}
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Remarks</label>
                <textarea
                  value={opForm.remarks}
                  onChange={e => setOpForm(f => ({ ...f, remarks: e.target.value }))}
                  rows={2}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-400 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-200">
              <button onClick={() => { setShowForm(false); setEditOp(null) }} className="px-4 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button
                onClick={editOp ? handleUpdateOp : handleCreateOp}
                disabled={saving || !opForm.operation_name}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded hover:bg-indigo-700 disabled:opacity-40 transition-colors"
              >
                {saving ? 'Saving...' : editOp ? 'Update' : 'Add Operation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Screen 5: Assembly Completion ───────────────────────────────────────────

function AssemblyCompletion({
  assembly,
  onBack,
  onStatusChange,
}: {
  assembly: Assembly
  onBack: () => void
  onStatusChange: (updated: Assembly) => void
}) {
  const [saving, setSaving] = useState(false)

  const { data: opsData } = useSWR(`/api/assembly/operations?assembly_order_id=${assembly.id}`, fetcher)
  const operations: AsmOperation[] = opsData?.operations ?? []

  const { data: matData } = useSWR(`/api/assembly/materials?assembly_order_id=${assembly.id}`, fetcher)
  const materials: AsmMaterial[] = matData?.materials ?? []

  const durationStr = duration(assembly.actual_start_date, assembly.actual_end_date)
  const totalIssued = materials.reduce((acc, m) => acc + m.issued_qty, 0)
  const isComplete = assembly.status === 'Completed'

  const handleSendToTesting = useCallback(async () => {
    setSaving(true)
    try {
      const r = await fetch('/api/assembly', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: assembly.id,
          status: 'Completed',
          actual_end_date: new Date().toISOString().split('T')[0],
        }),
      })
      const json = await r.json()
      if (json.assembly) onStatusChange(json.assembly)
    } finally {
      setSaving(false)
    }
  }, [assembly.id, onStatusChange])

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-5 py-3">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={onBack} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 transition-colors">
            <ChevronLeft className="w-4 h-4" /> {assembly.asm_number}
          </button>
          <span className="text-gray-300">/</span>
          <span className="text-xs font-semibold text-gray-700">Assembly Completion</span>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900">Assembly Completion</h2>
            <p className="text-xs text-gray-500">{assembly.asm_number} &middot; {assembly.component_name}</p>
          </div>
          {!isComplete && (
            <button
              onClick={handleSendToTesting}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 bg-green-600 text-white text-sm font-semibold rounded-lg hover:bg-green-700 disabled:opacity-40 transition-colors"
            >
              <Truck className="w-4 h-4" /> Send To Testing
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        <div className="max-w-3xl space-y-4">
          {/* Status banner */}
          <div className={`rounded-xl p-5 flex items-center gap-4 ${isComplete ? 'bg-green-50 border border-green-200' : 'bg-yellow-50 border border-yellow-200'}`}>
            {isComplete ? (
              <CheckCircle2 className="w-12 h-12 text-green-600 flex-shrink-0" />
            ) : (
              <Hourglass className="w-12 h-12 text-yellow-500 flex-shrink-0" />
            )}
            <div>
              <div className={`text-xl font-bold ${isComplete ? 'text-green-700' : 'text-yellow-700'}`}>
                {isComplete ? 'Assembly Completed' : 'Assembly In Progress'}
              </div>
              <div className={`text-sm mt-0.5 ${isComplete ? 'text-green-600' : 'text-yellow-600'}`}>
                {isComplete
                  ? `Completed on ${fmtDate(assembly.actual_end_date)}`
                  : 'Assembly is still in progress. Mark complete to send to testing.'}
              </div>
            </div>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Timer className="w-4 h-4 text-blue-500" />
                <span className="text-sm font-semibold text-gray-700">Assembly Duration</span>
              </div>
              <div className="text-3xl font-bold text-blue-600">{durationStr}</div>
              <div className="text-xs text-gray-500 mt-1">
                {fmtDate(assembly.actual_start_date)} → {fmtDate(assembly.actual_end_date)}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Package className="w-4 h-4 text-green-500" />
                <span className="text-sm font-semibold text-gray-700">Quantities</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <div className="text-xs text-gray-400">Assembly Qty</div>
                  <div className="text-lg font-bold text-gray-800">{assembly.assembly_qty}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Completed</div>
                  <div className="text-lg font-bold text-green-600">{assembly.completed_qty}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Rejected</div>
                  <div className="text-lg font-bold text-red-500">{assembly.rejected_qty}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Progress</div>
                  <div className="text-lg font-bold text-blue-600">{pct(assembly.completed_qty, assembly.assembly_qty)}%</div>
                </div>
              </div>
            </div>
          </div>

          {/* Material consumed */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <Box className="w-4 h-4 text-purple-500" />
              <span className="text-sm font-semibold text-gray-700">Material Consumed</span>
              <span className="ml-auto text-xs text-gray-500">{materials.length} items &middot; {totalIssued} units total</span>
            </div>
            {materials.length > 0 ? (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-100">
                    {['Component', 'Required', 'Issued', 'Consumed', 'Returned'].map(h => (
                      <th key={h} className="text-left pb-2 font-semibold text-gray-400 uppercase tracking-wide text-[10px]">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {materials.map(m => (
                    <tr key={m.id} className="border-b border-gray-50">
                      <td className="py-2 text-gray-800 font-medium">{m.component_name}</td>
                      <td className="py-2 text-gray-600">{m.required_qty}</td>
                      <td className="py-2 text-green-600 font-medium">{m.issued_qty}</td>
                      <td className="py-2 text-gray-700">{m.consumed_qty}</td>
                      <td className="py-2 text-orange-500">{m.returned_qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-gray-400">No materials recorded for this assembly.</p>
            )}
          </div>

          {/* Assigned operator */}
          {assembly.assigned_to && (
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Users className="w-4 h-4 text-gray-500" />
                <span className="text-sm font-semibold text-gray-700">Assembled By</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center text-gray-600 font-bold text-sm">
                  {assembly.assigned_to.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="text-sm font-semibold text-gray-800">{assembly.assigned_to}</div>
                  <div className="text-xs text-gray-500">Assembly Lead</div>
                </div>
              </div>
            </div>
          )}

          {/* Ready for testing notice */}
          <div className={`rounded-xl p-4 flex items-center gap-3 ${isComplete ? 'bg-green-50 border border-green-200' : 'bg-gray-50 border border-gray-200'}`}>
            <Truck className={`w-6 h-6 flex-shrink-0 ${isComplete ? 'text-green-600' : 'text-gray-400'}`} />
            <div>
              <div className={`text-sm font-semibold ${isComplete ? 'text-green-700' : 'text-gray-600'}`}>
                {isComplete ? 'Ready For Testing' : 'Awaiting Assembly Completion'}
              </div>
              <div className={`text-xs mt-0.5 ${isComplete ? 'text-green-600' : 'text-gray-400'}`}>
                {isComplete
                  ? 'This assembly order has been completed and is ready to move to testing.'
                  : 'Complete the assembly to send this order to testing.'}
              </div>
            </div>
            {isComplete && <Check className="w-5 h-5 text-green-600 ml-auto flex-shrink-0" />}
          </div>

          {!isComplete && (
            <button
              onClick={handleSendToTesting}
              disabled={saving}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-green-600 text-white text-sm font-bold rounded-xl hover:bg-green-700 disabled:opacity-40 transition-colors"
            >
              <Truck className="w-4 h-4" /> {saving ? 'Sending...' : 'Send To Testing'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Main Orchestrator ────────────────────────────────────────────────────────

export function AssemblyScreen() {
  const [view, setView] = useState<View>('list')
  const [selectedAssembly, setSelectedAssembly] = useState<Assembly | null>(null)

  const handleSelectOrder = useCallback((a: Assembly) => {
    setSelectedAssembly(a)
    setView('execution')
  }, [])

  const handleBack = useCallback(() => {
    setView('execution')
  }, [])

  const handleNavigate = useCallback((v: View) => {
    setView(v)
  }, [])

  const handleStatusChange = useCallback((updated: Assembly) => {
    setSelectedAssembly(updated)
  }, [])

  if (view === 'list' || !selectedAssembly) {
    return <AssemblyControlTower onSelectOrder={handleSelectOrder} />
  }

  if (view === 'execution') {
    return (
      <AssemblyOrderExecution
        assembly={selectedAssembly}
        onBack={() => setView('list')}
        onNavigate={handleNavigate}
        onStatusChange={handleStatusChange}
      />
    )
  }

  if (view === 'materials') {
    return (
      <AssemblyMaterialIssue
        assembly={selectedAssembly}
        onBack={handleBack}
      />
    )
  }

  if (view === 'progress') {
    return (
      <AssemblyProgress
        assembly={selectedAssembly}
        onBack={handleBack}
      />
    )
  }

  if (view === 'completion') {
    return (
      <AssemblyCompletion
        assembly={selectedAssembly}
        onBack={handleBack}
        onStatusChange={handleStatusChange}
      />
    )
  }

  return <AssemblyControlTower onSelectOrder={handleSelectOrder} />
}
