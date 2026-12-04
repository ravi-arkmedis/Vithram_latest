'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  Search,
  Plus,
  RotateCcw,
  GripVertical,
  Pencil,
  Trash2,
  List,
  Clock,
  Settings,
  ShieldCheck,
  Loader2,
  AlertCircle,
  RefreshCw,
  ChevronDown,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface DbComponentRouting {
  id: string
  routing_code: string
  component_code: string | null
  component_name: string | null
  component_category: string | null
  revision: string | null
  routing_desc: string | null
  effective_from: string | null
  effective_to: string | null
  status: string
  priority: string
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null
}

interface DbOperation {
  id: string
  routing_id: string
  seq_no: number
  operation_code: string
  operation_name: string
  work_center_code: string | null
  std_time_min: number
  setup_time_min: number
  qc_checkpoint: boolean
  outsource: boolean
  remarks: string | null
}

const TABS = ['Routing Operations', 'Routing Details', 'Documents', 'Revision History'] as const
type Tab = typeof TABS[number]

// ─── Helpers ──────────────────────────────────────────────────────────────────

const selClass =
  'border border-slate-300 rounded text-xs text-slate-700 px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 appearance-none pr-7'

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    Active:   'bg-green-100 text-green-700',
    Inactive: 'bg-slate-100 text-slate-500',
    Draft:    'bg-yellow-100 text-yellow-700',
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${map[status] ?? 'bg-slate-100 text-slate-500'}`}>
      {status}
    </span>
  )
}

function fmt(dateStr: string | null): string {
  if (!dateStr) return '-'
  try {
    return new Date(dateStr).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    })
  } catch { return dateStr }
}

function fmtDate(dateStr: string | null): string {
  if (!dateStr) return '-'
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
    })
  } catch { return dateStr }
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ComponentRoutingMasterScreen() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<Tab>('Routing Operations')

  // filter state
  const [componentCategory, setComponentCategory] = useState('All')
  const [componentSearch, setComponentSearch]   = useState('')
  const [routingStatus, setRoutingStatus]   = useState('All')
  const [revisionFilter, setRevisionFilter] = useState('All')

  // data state
  const [allRoutings, setAllRoutings] = useState<DbComponentRouting[]>([])
  const [loadingRoutings, setLoadingRoutings] = useState(true)
  const [routingsError, setRoutingsError]     = useState<string | null>(null)

  const [selectedRouting, setSelectedRouting] = useState<DbComponentRouting | null>(null)
  const [operations, setOperations]           = useState<DbOperation[]>([])
  const [loadingOps, setLoadingOps]           = useState(false)
  const [opsError, setOpsError]               = useState<string | null>(null)

  // reorder state
  const [reorderMode, setReorderMode]         = useState(false)
  const [savingOrder, setSavingOrder]         = useState(false)
  const dragIndex = useRef<number | null>(null)

  // ── Fetch all component routings ────────────────────────────────────────────
  const fetchRoutings = useCallback(async () => {
    setLoadingRoutings(true)
    setRoutingsError(null)
    try {
      const res  = await fetch('/api/component-routings')
      const json = await res.json()
      if (!res.ok) { setRoutingsError(json.error); return }
      setAllRoutings(json.routings ?? [])
    } catch {
      setRoutingsError('Failed to load component routings.')
    } finally {
      setLoadingRoutings(false)
    }
  }, [])

  useEffect(() => { fetchRoutings() }, [fetchRoutings])

  // ── Auto-select first routing once loaded ───────────────────────────────────
  useEffect(() => {
    if (allRoutings.length > 0 && !selectedRouting) {
      // A Work Order opens an exact routing revision via ?routing_id=; otherwise keep the default.
      const requestedId = new URLSearchParams(window.location.search).get('routing_id')
      const requested = requestedId ? allRoutings.find(r => r.id === requestedId) : undefined
      setSelectedRouting(requested ?? allRoutings[0])
    }
  }, [allRoutings, selectedRouting])

  // ── Fetch operations for selected routing ───────────────────────────────────
  const fetchOps = useCallback(async (routingId: string) => {
    setLoadingOps(true)
    setOpsError(null)
    try {
      const res  = await fetch(`/api/component-routings/${routingId}/operations`)
      const json = await res.json()
      if (!res.ok) { setOpsError(json.error); return }
      setOperations(json.operations ?? [])
    } catch {
      setOpsError('Failed to load operations.')
    } finally {
      setLoadingOps(false)
    }
  }, [])

  useEffect(() => {
    if (selectedRouting) fetchOps(selectedRouting.id)
    else setOperations([])
  }, [selectedRouting, fetchOps])

  // ── Derived / filter lists ──────────────────────────────────────────────────
  const categories = ['All', ...Array.from(new Set(allRoutings.map(r => r.component_category).filter(Boolean) as string[]))]
  const revisions   = ['All', ...Array.from(new Set(allRoutings.map(r => r.revision).filter(Boolean) as string[]))]

  const filteredRoutings = allRoutings.filter(r => {
    if (componentCategory !== 'All' && r.component_category !== componentCategory) return false
    if (routingStatus !== 'All' && r.status !== routingStatus) return false
    if (revisionFilter !== 'All' && r.revision !== revisionFilter) return false
    if (componentSearch) {
      const q = componentSearch.toLowerCase()
      if (!(r.component_code?.toLowerCase().includes(q) || r.component_name?.toLowerCase().includes(q))) return false
    }
    return true
  })

  // ── Stats ───────────────────────────────────────────────────────────────────
  const totalStdTime   = operations.reduce((s, o) => s + (o.std_time_min ?? 0), 0)
  const totalSetupTime = operations.reduce((s, o) => s + (o.setup_time_min ?? 0), 0)
  const qcCount        = operations.filter(o => o.qc_checkpoint).length

  // ── Drag-to-reorder ─────────────────────────────────────────────────────────
  const handleDragStart = (i: number) => { dragIndex.current = i }
  const handleDragOver  = (e: React.DragEvent, i: number) => {
    e.preventDefault()
    if (dragIndex.current === null || dragIndex.current === i) return
    const reordered = [...operations]
    const [moved] = reordered.splice(dragIndex.current, 1)
    reordered.splice(i, 0, moved)
    dragIndex.current = i
    setOperations(reordered)
  }
  const handleDragEnd = () => { dragIndex.current = null }

  const handleSaveOrder = async () => {
    if (!selectedRouting) return
    setSavingOrder(true)
    try {
      await Promise.all(
        operations.map((op, idx) =>
          fetch(`/api/component-routings/${selectedRouting.id}/operations`, {
            method:  'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ op_id: op.id, seq_no: (idx + 1) * 10 }),
          })
        )
      )
      await fetchOps(selectedRouting.id)
      setReorderMode(false)
    } catch {
      alert('Failed to save order. Please try again.')
    } finally {
      setSavingOrder(false)
    }
  }

  // ── Delete operation ────────────────────────────────────────────────────────
  const handleDeleteOp = async (op: DbOperation) => {
    if (!selectedRouting) return
    if (!confirm(`Delete operation "${op.operation_name}"?`)) return
    const res = await fetch(
      `/api/component-routings/${selectedRouting.id}/operations?op_id=${op.id}`,
      { method: 'DELETE' }
    )
    if (res.ok) {
      setOperations(prev => prev.filter(o => o.id !== op.id))
    } else {
      const json = await res.json()
      alert(json.error ?? 'Failed to delete operation.')
    }
  }

  // ── Reset filters ───────────────────────────────────────────────────────────
  const handleReset = () => {
    setComponentCategory('All')
    setComponentSearch('')
    setRoutingStatus('All')
    setRevisionFilter('All')
  }

  return (
    <div className="flex flex-col w-full min-h-screen bg-slate-50">

      {/* ── Filter Bar ─────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex items-end gap-4 flex-wrap">

          <button
            onClick={() => router.push('/dashboard/component-routing-master')}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <List className="w-3.5 h-3.5" /> All Routings
          </button>

          {/* Routing selector dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600">Select Routing</label>
            <div className="relative">
              {loadingRoutings ? (
                <div className="flex items-center gap-2 px-3 py-1.5 border border-slate-300 rounded text-xs text-slate-500 w-56 bg-white">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading routings…
                </div>
              ) : (
                <>
                  <select
                    value={selectedRouting?.id ?? ''}
                    onChange={e => {
                      const r = allRoutings.find(x => x.id === e.target.value) ?? null
                      setSelectedRouting(r)
                      setReorderMode(false)
                    }}
                    className={`${selClass} w-64`}
                  >
                    <option value="">— Select a routing —</option>
                    {filteredRoutings.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.routing_code} — {r.component_name ?? r.component_code ?? 'Unnamed'}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                </>
              )}
            </div>
          </div>

          {/* Component Category */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600">Component Category</label>
            <div className="relative">
              <select value={componentCategory} onChange={e => setComponentCategory(e.target.value)} className={selClass}>
                {categories.map(f => <option key={f}>{f}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>

          {/* Component Code / Name */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600">Component Code / Name</label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                value={componentSearch}
                onChange={e => setComponentSearch(e.target.value)}
                placeholder="Search component..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded text-xs text-slate-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-52"
              />
            </div>
          </div>

          {/* Routing Status */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600">Routing Status</label>
            <div className="relative">
              <select value={routingStatus} onChange={e => setRoutingStatus(e.target.value)} className={selClass}>
                <option>All</option>
                <option>Active</option>
                <option>Inactive</option>
                <option>Draft</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>

          {/* Revision */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600">Revision</label>
            <div className="relative">
              <select value={revisionFilter} onChange={e => setRevisionFilter(e.target.value)} className={selClass}>
                {revisions.map(r => <option key={r}>{r}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>

          <div className="flex-1" />

          <button
            onClick={fetchRoutings}
            className="p-1.5 border border-slate-300 rounded text-slate-500 hover:bg-slate-50"
            title="Refresh routings"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 px-4 py-1.5 border border-slate-300 rounded text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>

          <button
            onClick={() => router.push('/dashboard/component-routing-master/new')}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Create New Routing
          </button>
        </div>

        {/* Routings error */}
        {routingsError && (
          <div className="mt-3 flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {routingsError}
          </div>
        )}
      </div>

      {/* ── Selected Routing Info Strip ─────────────────────────────────────── */}
      {selectedRouting ? (
        <div className="bg-blue-50 border-b border-blue-100 px-6 py-3">
          <div className="flex items-center gap-10 flex-wrap">
            <div>
              <p className="text-[10px] text-slate-500 mb-0.5">Component Code</p>
              <p className="text-sm font-bold text-slate-900">{selectedRouting.component_code ?? '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500 mb-0.5">Component Name</p>
              <p className="text-sm font-bold text-slate-900">{selectedRouting.component_name ?? '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500 mb-0.5">Revision</p>
              <p className="text-sm font-semibold text-slate-900">{selectedRouting.revision ?? '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500 mb-0.5">Status</p>
              <StatusBadge status={selectedRouting.status} />
            </div>
            <div>
              <p className="text-[10px] text-slate-500 mb-0.5">Effective From</p>
              <p className="text-sm font-semibold text-slate-900">{fmtDate(selectedRouting.effective_from)}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500 mb-0.5">Created By</p>
              <p className="text-sm font-semibold text-slate-900">{selectedRouting.created_by ?? '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500 mb-0.5">Last Updated</p>
              <p className="text-sm font-semibold text-slate-900">{fmt(selectedRouting.updated_at)}</p>
            </div>
          </div>
        </div>
      ) : !loadingRoutings && (
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 text-sm text-slate-500 italic">
          {allRoutings.length === 0
            ? 'No component routings found. Create one to get started.'
            : 'Select a routing from the dropdown above to view details.'}
        </div>
      )}

      {/* ── Tabs ───────────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200 px-6">
        <div className="flex gap-0">
          {TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === tab
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab Content ────────────────────────────────────────────────────── */}
      <div className="flex-1 px-6 py-5">

        {activeTab === 'Routing Operations' && (
          <div className="flex gap-5 items-start">

            {/* LEFT — Operations table */}
            <div className="flex-1 min-w-0 bg-white border border-slate-200 rounded-lg shadow-sm">

              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-900">Operations</h2>
                <div className="flex items-center gap-2">
                  {reorderMode ? (
                    <>
                      <button
                        onClick={() => { setReorderMode(false); if (selectedRouting) fetchOps(selectedRouting.id) }}
                        className="px-3 py-1.5 border border-slate-300 rounded text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSaveOrder}
                        disabled={savingOrder}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold disabled:opacity-60"
                      >
                        {savingOrder ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GripVertical className="w-3.5 h-3.5" />}
                        Save Order
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => setReorderMode(true)}
                      disabled={!selectedRouting || operations.length < 2}
                      className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <GripVertical className="w-3.5 h-3.5" /> Reorder
                    </button>
                  )}
                  <button
                    onClick={() => selectedRouting && router.push(`/dashboard/component-routing-master/new?routing_id=${selectedRouting.id}`)}
                    disabled={!selectedRouting}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Operation
                  </button>
                </div>
              </div>

              {/* Ops error */}
              {opsError && (
                <div className="mx-4 mt-3 flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {opsError}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white">
                      <th className="w-8 px-2 py-2.5" />
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">Seq. No.</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">Operation Code</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">Operation Name</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">Work Centre</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">Std. Time (Min)</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">Setup Time (Min)</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">QC Checkpoint</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">Outsource Possible</th>
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingOps ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-8 text-center text-xs text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" />
                          Loading operations…
                        </td>
                      </tr>
                    ) : !selectedRouting ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-8 text-center text-xs text-slate-400 italic">
                          Select a routing to view its operations.
                        </td>
                      </tr>
                    ) : operations.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-10 text-center">
                          <div className="flex flex-col items-center gap-2 text-slate-400">
                            <svg className="w-12 h-12 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <rect x="9" y="2" width="6" height="4" rx="1" strokeWidth="1.5"/>
                              <path d="M9 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V4a2 2 0 00-2-2h-3" strokeWidth="1.5"/>
                              <path d="M9 12l2 2 4-4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                            <p className="text-sm font-medium text-slate-600">No operations added yet.</p>
                            <p className="text-xs text-slate-400">Click &apos;Add Operation&apos; to add operations to this routing.</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      operations.map((op, idx) => (
                        <tr
                          key={op.id}
                          draggable={reorderMode}
                          onDragStart={() => reorderMode && handleDragStart(idx)}
                          onDragOver={e => reorderMode && handleDragOver(e, idx)}
                          onDragEnd={handleDragEnd}
                          className={`border-b border-slate-100 hover:bg-blue-50 transition-colors ${reorderMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
                        >
                          <td className={`px-2 py-2.5 ${reorderMode ? 'text-slate-400' : 'text-slate-200'}`}>
                            <GripVertical className="w-4 h-4" />
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-700">{op.seq_no}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-800">{op.operation_code}</td>
                          <td className="px-3 py-2.5 text-slate-700">{op.operation_name}</td>
                          <td className="px-3 py-2.5 text-slate-600">{op.work_center_code ?? '-'}</td>
                          <td className="px-3 py-2.5 text-slate-700 font-medium">{op.std_time_min}</td>
                          <td className="px-3 py-2.5 text-slate-700 font-medium">{op.setup_time_min}</td>
                          <td className="px-3 py-2.5 text-slate-600">{op.qc_checkpoint ? 'Yes' : 'No'}</td>
                          <td className="px-3 py-2.5 text-slate-600">{op.outsource ? 'Yes' : 'No'}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => selectedRouting && router.push(`/dashboard/component-routing-master/new?routing_id=${selectedRouting.id}&op_id=${op.id}`)}
                                className="p-1 rounded hover:bg-blue-100 text-blue-600 transition-colors"
                                title="Edit"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteOp(op)}
                                className="p-1 rounded hover:bg-red-100 text-red-500 transition-colors"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Stat cards */}
              <div className="grid grid-cols-4 gap-3 p-4 border-t border-slate-200">
                <div className="flex items-center gap-3 bg-slate-50 rounded-lg px-4 py-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                    <List className="w-4 h-4 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 leading-tight">Total Operations</p>
                    <p className="text-xl font-bold text-slate-900 leading-tight">{operations.length}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 bg-slate-50 rounded-lg px-4 py-3">
                  <div className="w-9 h-9 rounded-lg bg-green-100 flex items-center justify-center flex-shrink-0">
                    <Clock className="w-4 h-4 text-green-600" />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 leading-tight">Total Std. Time</p>
                    <p className="text-xl font-bold text-slate-900 leading-tight">{totalStdTime} <span className="text-sm font-semibold">Min</span></p>
                  </div>
                </div>
                <div className="flex items-center gap-3 bg-slate-50 rounded-lg px-4 py-3">
                  <div className="w-9 h-9 rounded-lg bg-orange-100 flex items-center justify-center flex-shrink-0">
                    <Settings className="w-4 h-4 text-orange-500" />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 leading-tight">Total Setup Time</p>
                    <p className="text-xl font-bold text-slate-900 leading-tight">{totalSetupTime} <span className="text-sm font-semibold">Min</span></p>
                  </div>
                </div>
                <div className="flex items-center gap-3 bg-slate-50 rounded-lg px-4 py-3">
                  <div className="w-9 h-9 rounded-lg bg-purple-100 flex items-center justify-center flex-shrink-0">
                    <ShieldCheck className="w-4 h-4 text-purple-600" />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 leading-tight">QC Checkpoints</p>
                    <p className="text-xl font-bold text-slate-900 leading-tight">{qcCount}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT — Routing Information panel */}
            <div className="w-56 flex-shrink-0 bg-white border border-slate-200 rounded-lg shadow-sm p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Routing Information</h3>

              {selectedRouting ? (
                <div className="space-y-3">
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Routing Code</p>
                    <p className="text-xs font-semibold text-slate-800 break-all">{selectedRouting.routing_code}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Routing Description</p>
                    <p className="text-xs text-slate-700 leading-relaxed">{selectedRouting.routing_desc ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Effective From</p>
                    <p className="text-xs font-semibold text-slate-800">{fmtDate(selectedRouting.effective_from)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Effective To</p>
                    <p className="text-xs font-semibold text-slate-800">{fmtDate(selectedRouting.effective_to)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Status</p>
                    <StatusBadge status={selectedRouting.status} />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Created By</p>
                    <p className="text-xs font-semibold text-slate-800">{selectedRouting.created_by ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Created On</p>
                    <p className="text-xs font-semibold text-slate-800">{fmt(selectedRouting.created_at)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Last Updated By</p>
                    <p className="text-xs font-semibold text-slate-800">{selectedRouting.updated_by ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 mb-0.5">Last Updated On</p>
                    <p className="text-xs font-semibold text-slate-800">{fmt(selectedRouting.updated_at)}</p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">No routing selected.</p>
              )}
            </div>

          </div>
        )}

        {/* Other tabs — placeholder */}
        {activeTab !== 'Routing Operations' && (
          <div className="flex items-center justify-center h-64 bg-white border border-slate-200 rounded-lg shadow-sm">
            <p className="text-sm text-slate-400 italic">Content for &quot;{activeTab}&quot; coming soon.</p>
          </div>
        )}
      </div>

    </div>
  )
}
