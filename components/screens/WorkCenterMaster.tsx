'use client'

import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  Download,
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  Building2,
  Clock,
  TrendingUp,
  AlertTriangle,
  Activity,
  RefreshCw,
  Loader2,
} from 'lucide-react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ResponsiveContainer,
  LabelList,
} from 'recharts'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Machine {
  code: string
  name: string
  count: number
  status: 'Active' | 'Inactive'
}

interface WorkCenter {
  id: string
  code: string
  name: string
  department: string
  capacityPerShift: number
  shiftsPerDay: number
  capacityPerDay: number
  utilization: number
  status: 'Active' | 'Overloaded' | 'Inactive'
  supervisor: string
  location: string
  category: string
  workingDays: string
  createdOn: string
  createdBy: string
  lastUpdated: string
  machines: Machine[]
  notes: string
}

// ─── Map raw DB row → WorkCenter display shape ────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(row: any): WorkCenter {
  const capacityPerShift = Number(row.capacity_per_shift) || 0
  const shiftsPerDay = Number(row.num_shifts) || 1
  const capacityPerDay = Number(row.capacity_per_day) || capacityPerShift * shiftsPerDay

  // Derive utilization from capacity; default 0 if no tracking data yet
  const utilization = Number(row.utilization_pct) || 0

  // Derive status from record status field and utilization
  let status: WorkCenter['status'] = 'Active'
  if (row.status === 'Inactive' || row.status === 'inactive' || row.record_mode === 'draft') {
    status = 'Inactive'
  } else if (utilization >= 100) {
    status = 'Overloaded'
  }

  // Format dates
  const fmtDate = (d: string | null) => {
    if (!d) return '—'
    try {
      return new Date(d).toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false,
      })
    } catch { return d }
  }

  // Machine: single machine from section 4 if provided
  const machines: Machine[] = []
  if (row.machine_code && row.machine_name) {
    machines.push({
      code: row.machine_code,
      name: row.machine_name,
      count: 1,
      status: row.machine_status === 'Inactive' ? 'Inactive' : 'Active',
    })
  }

  const workingDays = row.working_days_per_week
    ? `${row.working_days_per_week} Days / Week`
    : '6 Days / Week'

  return {
    id: row.id,
    code: row.wc_code || '—',
    name: row.wc_name || '—',
    department: row.department || '—',
    capacityPerShift,
    shiftsPerDay,
    capacityPerDay,
    utilization,
    status,
    supervisor: row.supervisor || '—',
    location: row.location || '—',
    category: row.category || '—',
    workingDays,
    createdOn: fmtDate(row.created_at),
    createdBy: row.created_by_name || 'System',
    lastUpdated: fmtDate(row.updated_at),
    machines,
    notes: row.description || '',
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function utilizationColor(u: number) {
  if (u >= 100) return 'text-red-600 font-bold'
  if (u >= 80) return 'text-orange-500 font-bold'
  if (u >= 60) return 'text-green-600 font-bold'
  return 'text-blue-600 font-bold'
}

function barColor(u: number) {
  return u >= 100 ? '#ef4444' : '#22c55e'
}

function statusBadge(status: WorkCenter['status']) {
  if (status === 'Active')
    return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-green-100 text-green-700">Active</span>
  if (status === 'Overloaded')
    return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-red-100 text-red-600">Overloaded</span>
  return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-500">Inactive</span>
}

// ─── Component ────────────────────────────────────────────────────────────────

export function WorkCenterMaster() {
  const router = useRouter()

  const [workCenters, setWorkCenters] = useState<WorkCenter[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<WorkCenter | null>(null)
  const [search, setSearch] = useState('')
  const [deptFilter, setDeptFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [utilizationFilter, setUtilizationFilter] = useState('All')

  // ── Fetch from DB ──────────────────────────────────────────────────────────

  const fetchWorkCenters = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/work-centers')
      const json = await res.json()
      if (!res.ok) { setError(json.error ?? 'Failed to load.'); return }
      const mapped: WorkCenter[] = (json.workCenters ?? []).map(mapRow)
      setWorkCenters(mapped)
      // Auto-select first if nothing selected yet
      if (mapped.length > 0) setSelected(prev => prev ? (mapped.find(w => w.id === prev.id) ?? mapped[0]) : mapped[0])
    } catch {
      setError('Network error. Please refresh.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchWorkCenters() }, [fetchWorkCenters])

  // ── Actions ────────────────────────────────────────────────────────────────

  const handleDeactivate = useCallback(async (wc: WorkCenter) => {
    if (!confirm(`Deactivate "${wc.name}"?`)) return
    const res = await fetch('/api/work-centers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: wc.id, status: 'Inactive' }),
    })
    if (res.ok) await fetchWorkCenters()
    else {
      const j = await res.json()
      alert(j.error ?? 'Failed to deactivate.')
    }
  }, [fetchWorkCenters])

  const handleDelete = useCallback(async (wc: WorkCenter) => {
    if (!confirm(`Delete "${wc.name}"? This cannot be undone.`)) return
    const res = await fetch(`/api/work-centers?id=${wc.id}`, { method: 'DELETE' })
    if (res.ok) {
      setSelected(null)
      await fetchWorkCenters()
    } else {
      const j = await res.json()
      alert(j.error ?? 'Failed to delete.')
    }
  }, [fetchWorkCenters])

  // ── Derived values ─────────────────────────────────────────────────────────

  const departments = useMemo(
    () => ['All', ...Array.from(new Set(workCenters.map(w => w.department)))],
    [workCenters]
  )

  const filtered = useMemo(() => {
    return workCenters.filter(wc => {
      const matchSearch =
        !search ||
        wc.code.toLowerCase().includes(search.toLowerCase()) ||
        wc.name.toLowerCase().includes(search.toLowerCase())
      const matchDept = deptFilter === 'All' || wc.department === deptFilter
      const matchStatus = statusFilter === 'All' || wc.status === statusFilter
      const matchUtil =
        utilizationFilter === 'All' ||
        (utilizationFilter === 'High' && wc.utilization >= 80) ||
        (utilizationFilter === 'Medium' && wc.utilization >= 50 && wc.utilization < 80) ||
        (utilizationFilter === 'Low' && wc.utilization < 50)
      return matchSearch && matchDept && matchStatus && matchUtil
    })
  }, [workCenters, search, deptFilter, statusFilter, utilizationFilter])

  const totalCapacity = workCenters.reduce((s, w) => s + w.capacityPerDay, 0)
  const avgUtil = workCenters.length
    ? Math.round(workCenters.reduce((s, w) => s + w.utilization, 0) / workCenters.length)
    : 0
  const overloaded = workCenters.filter(w => w.status === 'Overloaded').length
  const underUtilized = workCenters.filter(w => w.utilization < 50).length

  const chartData = workCenters.map(w => ({ code: w.code, utilization: w.utilization }))

  const selectClass = 'border border-slate-300 rounded px-2 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white'

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-4 w-full">

      {/* ── Top action bar ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-end gap-2">
        <button
          onClick={fetchWorkCenters}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded text-sm text-slate-700 hover:bg-slate-50 font-medium disabled:opacity-50"
          title="Refresh"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <button className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded text-sm text-slate-700 hover:bg-slate-50 font-medium">
          <Download className="w-4 h-4" /> Export
        </button>
        <button
          onClick={() => router.push('/dashboard/work-center/new')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> Add New Work Centre
        </button>
      </div>

      {/* ── Error banner ───────────────────────────────────────────────────── */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded px-4 py-2.5 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {error}
          <button onClick={fetchWorkCenters} className="ml-auto underline">Retry</button>
        </div>
      )}

      {/* ── Stat cards ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
            <Building2 className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Total Work Centres</p>
            <p className="text-2xl font-bold text-blue-600 leading-tight">{workCenters.length}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
            <Clock className="w-5 h-5 text-green-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Total Capacity / Day</p>
            <p className="text-2xl font-bold text-green-600 leading-tight">{totalCapacity}.0 hrs</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
            <TrendingUp className="w-5 h-5 text-purple-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Average Utilization</p>
            <p className="text-2xl font-bold text-purple-600 leading-tight">{avgUtil}%</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-orange-500" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Overloaded Centres</p>
            <p className="text-2xl font-bold text-orange-500 leading-tight">{overloaded}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-cyan-100 flex items-center justify-center flex-shrink-0">
            <Activity className="w-5 h-5 text-cyan-500" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Under Utilized Centres</p>
            <p className="text-2xl font-bold text-cyan-500 leading-tight">{underUtilized}</p>
          </div>
        </div>
      </div>

      {/* ── Main body: table + detail panel ───────────────────────────────── */}
      <div className="flex gap-4 items-start">

        {/* LEFT: table */}
        <div className="flex-1 min-w-0 bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">

          {/* Filters row */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 flex-wrap">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search work centre..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">Department</span>
              <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} className={selectClass}>
                {departments.map(d => <option key={d}>{d}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">Status</span>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className={selectClass}>
                {['All', 'Active', 'Overloaded', 'Inactive'].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">Utilization</span>
              <select value={utilizationFilter} onChange={e => setUtilizationFilter(e.target.value)} className={selectClass}>
                {['All', 'High', 'Medium', 'Low'].map(u => <option key={u}>{u}</option>)}
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-white border-b border-slate-200">
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Code</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Work Centre Name</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Department</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Capacity / Shift</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Shifts / Day</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Capacity / Day</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Utilization</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Status</th>
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center">
                      <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading work centres…
                      </div>
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-xs text-slate-400 italic">
                      {workCenters.length === 0
                        ? 'No work centres yet. Click "Add New Work Centre" to get started.'
                        : 'No work centres match your filters.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map(wc => (
                    <tr
                      key={wc.id}
                      onClick={() => setSelected(wc)}
                      className={`border-b border-slate-100 cursor-pointer hover:bg-blue-50 transition-colors ${selected?.id === wc.id ? 'bg-blue-50' : ''}`}
                    >
                      <td className="px-4 py-2.5 font-semibold text-slate-800">{wc.code}</td>
                      <td className="px-4 py-2.5 text-slate-700">{wc.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">{wc.department}</td>
                      <td className="px-4 py-2.5 text-slate-600">{wc.capacityPerShift} hrs</td>
                      <td className="px-4 py-2.5 text-slate-600">{wc.shiftsPerDay}</td>
                      <td className="px-4 py-2.5 text-slate-600">{wc.capacityPerDay} hrs</td>
                      <td className={`px-4 py-2.5 ${utilizationColor(wc.utilization)}`}>{wc.utilization}%</td>
                      <td className="px-4 py-2.5">{statusBadge(wc.status)}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={e => { e.stopPropagation(); setSelected(wc) }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-blue-600"
                            title="View details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={e => { e.stopPropagation(); router.push(`/dashboard/work-center/${wc.id}/edit`) }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-blue-600"
                            title="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={e => { e.stopPropagation(); handleDelete(wc) }}
                            className="p-1 hover:bg-red-50 rounded text-slate-400 hover:text-red-600"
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
          <p className="px-4 py-2 text-xs text-slate-500">
            Showing 1 to {filtered.length} of {filtered.length} entries
          </p>
        </div>

        {/* RIGHT: detail panel */}
        {selected && (
          <div className="w-72 flex-shrink-0 bg-white border border-slate-200 rounded-lg shadow-sm">
            {/* Panel header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="text-sm font-bold text-slate-800">Work Centre Details</span>
              {statusBadge(selected.status)}
            </div>

            {/* Identity */}
            <div className="px-4 py-4 border-b border-slate-100 flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                <Building2 className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-base font-bold text-slate-900 leading-tight">{selected.code}</p>
                <p className="text-xs text-slate-500">{selected.name}</p>
              </div>
            </div>

            {/* Basic Information */}
            <div className="px-4 py-3 border-b border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-2">Basic Information</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                <div>
                  <p className="text-[10px] text-slate-400">Department</p>
                  <p className="text-xs font-medium text-slate-800">{selected.department}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Supervisor</p>
                  <p className="text-xs font-medium text-slate-800">{selected.supervisor}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Location</p>
                  <p className="text-xs font-medium text-slate-800">{selected.location}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Category</p>
                  <p className="text-xs font-medium text-slate-800">{selected.category}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Shifts / Day</p>
                  <p className="text-xs font-medium text-slate-800">{selected.shiftsPerDay}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Capacity / Shift</p>
                  <p className="text-xs font-medium text-slate-800">{selected.capacityPerShift} hrs</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Capacity / Day</p>
                  <p className="text-xs font-medium text-slate-800">{selected.capacityPerDay} hrs</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Working Days</p>
                  <p className="text-xs font-medium text-slate-800">{selected.workingDays}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Status</p>
                  {statusBadge(selected.status)}
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Created On</p>
                  <p className="text-xs font-medium text-slate-800">{selected.createdOn}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Created By</p>
                  <p className="text-xs font-medium text-slate-800">{selected.createdBy}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Last Updated</p>
                  <p className="text-xs font-medium text-slate-800">{selected.lastUpdated}</p>
                </div>
              </div>
            </div>

            {/* Machines */}
            <div className="px-4 py-3 border-b border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-2">Machines</p>
              {selected.machines.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No machines linked.</p>
              ) : (
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="pb-1 text-left text-slate-500 font-medium">Machine Code</th>
                      <th className="pb-1 text-left text-slate-500 font-medium">Machine Name</th>
                      <th className="pb-1 text-left text-slate-500 font-medium">Count</th>
                      <th className="pb-1 text-left text-slate-500 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.machines.map((m, i) => (
                      <tr key={i} className="border-b border-slate-50">
                        <td className="py-1.5 font-medium text-slate-700">{m.code}</td>
                        <td className="py-1.5 text-slate-600">{m.name}</td>
                        <td className="py-1.5 text-slate-600">{m.count}</td>
                        <td className="py-1.5">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            m.status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {m.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Notes */}
            <div className="px-4 py-3 border-b border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-1">Notes</p>
              <p className="text-xs text-slate-600 leading-relaxed">{selected.notes || '—'}</p>
            </div>

            {/* Action buttons */}
            <div className="px-4 py-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => router.push(`/dashboard/work-center/${selected.id}/edit`)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-300 rounded text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit Work Centre
              </button>
              <button
                onClick={() => handleDeactivate(selected)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 border border-red-300 rounded text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Activity className="w-3.5 h-3.5" /> Deactivate
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Utilization Overview chart ─────────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-bold text-slate-800">Utilization Overview</p>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>View:</span>
            <select className={selectClass}>
              <option>Utilization %</option>
              <option>Capacity hrs</option>
            </select>
          </div>
        </div>
        {chartData.length === 0 ? (
          <p className="text-xs text-slate-400 italic text-center py-8">No data to chart yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} margin={{ top: 20, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="code" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 150]} tickFormatter={v => `${v}%`} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                formatter={(value: any) => [`${value}%`, 'Utilization']}
                contentStyle={{ fontSize: 11, borderRadius: 6, border: '1px solid #e2e8f0' }}
              />
              <Bar dataKey="utilization" radius={[3, 3, 0, 0]} maxBarSize={32}>
                <LabelList
                  dataKey="utilization"
                  position="top"
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  formatter={(v: any) => `${v}%`}
                  style={{ fontSize: 10, fontWeight: 600, fill: '#475569' }}
                />
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={barColor(entry.utilization)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

    </div>
  )
}
