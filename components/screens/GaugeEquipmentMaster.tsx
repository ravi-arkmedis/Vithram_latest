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
  Gauge,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Ban,
  RefreshCw,
  Loader2,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Equipment {
  id: string
  code: string
  name: string
  make: string
  model: string
  serialNumber: string
  type: string
  uom: string
  range: string
  leastCount: string
  accuracy: string
  location: string
  calibrationFrequency: string
  lastCalibrationDate: string | null
  calibrationDueDate: string | null
  calibrationStandard: string
  status: 'Active' | 'Inactive' | 'Under Calibration' | 'Scrapped'
}

// ─── Map raw DB row → Equipment display shape ─────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(row: any): Equipment {
  return {
    id: row.id,
    code: row.equipment_code || '—',
    name: row.equipment_name || '—',
    make: row.make || '—',
    model: row.model || '—',
    serialNumber: row.serial_number || '—',
    type: row.equipment_type || '—',
    uom: row.uom || '—',
    range: row.range_value || '—',
    leastCount: row.least_count || '—',
    accuracy: row.accuracy_tolerance || '—',
    location: row.location || '—',
    calibrationFrequency: row.calibration_frequency || '—',
    lastCalibrationDate: row.last_calibration_date || null,
    calibrationDueDate: row.calibration_due_date || null,
    calibrationStandard: row.calibration_standard || '—',
    status: (row.status as Equipment['status']) || 'Active',
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return d }
}

function isOverdue(dueDate: string | null) {
  if (!dueDate) return false
  return new Date(dueDate).getTime() < Date.now()
}

function isDueSoon(dueDate: string | null) {
  if (!dueDate) return false
  const diffDays = (new Date(dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  return diffDays >= 0 && diffDays <= 30
}

function statusBadge(status: Equipment['status']) {
  if (status === 'Active')
    return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-green-100 text-green-700">Active</span>
  if (status === 'Under Calibration')
    return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-orange-100 text-orange-600">Under Calibration</span>
  if (status === 'Scrapped')
    return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-red-100 text-red-600">Scrapped</span>
  return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-500">Inactive</span>
}

function calibrationBadge(dueDate: string | null) {
  if (!dueDate) return <span className="text-slate-400">—</span>
  if (isOverdue(dueDate)) return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-red-100 text-red-600">Overdue</span>
  if (isDueSoon(dueDate)) return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-orange-100 text-orange-600">Due Soon</span>
  return <span className="px-2 py-0.5 text-xs font-semibold rounded bg-green-100 text-green-700">Valid</span>
}

// ─── Component ────────────────────────────────────────────────────────────────

export function GaugeEquipmentMaster() {
  const router = useRouter()

  const [equipmentList, setEquipmentList] = useState<Equipment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [calibFilter, setCalibFilter] = useState('All')

  // ── Fetch from DB ──────────────────────────────────────────────────────────

  const fetchEquipment = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/gauge-equipment')
      const json = await res.json()
      if (!res.ok) { setError(json.error ?? 'Failed to load.'); return }
      const mapped: Equipment[] = (json.equipment ?? []).map(mapRow)
      setEquipmentList(mapped)
    } catch {
      setError('Network error. Please refresh.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchEquipment() }, [fetchEquipment])

  // ── Actions ────────────────────────────────────────────────────────────────

  const handleDelete = useCallback(async (eq: Equipment) => {
    if (!confirm(`Delete "${eq.name}"? This cannot be undone.`)) return
    const res = await fetch(`/api/gauge-equipment?id=${eq.id}`, { method: 'DELETE' })
    if (res.ok) await fetchEquipment()
    else {
      const j = await res.json()
      alert(j.error ?? 'Failed to delete.')
    }
  }, [fetchEquipment])

  // ── Derived values ─────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    return equipmentList.filter(eq => {
      const matchSearch =
        !search ||
        eq.code.toLowerCase().includes(search.toLowerCase()) ||
        eq.name.toLowerCase().includes(search.toLowerCase()) ||
        eq.serialNumber.toLowerCase().includes(search.toLowerCase())
      const matchType = typeFilter === 'All' || eq.type === typeFilter
      const matchStatus = statusFilter === 'All' || eq.status === statusFilter
      const matchCalib =
        calibFilter === 'All' ||
        (calibFilter === 'Overdue' && isOverdue(eq.calibrationDueDate)) ||
        (calibFilter === 'Due Soon' && isDueSoon(eq.calibrationDueDate)) ||
        (calibFilter === 'Valid' && eq.calibrationDueDate && !isOverdue(eq.calibrationDueDate) && !isDueSoon(eq.calibrationDueDate))
      return matchSearch && matchType && matchStatus && matchCalib
    })
  }, [equipmentList, search, typeFilter, statusFilter, calibFilter])

  const totalCount = equipmentList.length
  const activeCount = equipmentList.filter(e => e.status === 'Active').length
  const overdueCount = equipmentList.filter(e => isOverdue(e.calibrationDueDate)).length
  const dueSoonCount = equipmentList.filter(e => isDueSoon(e.calibrationDueDate)).length
  const scrappedCount = equipmentList.filter(e => e.status === 'Scrapped').length

  const selectClass = 'border border-slate-300 rounded px-2 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white'

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-4 w-full">

      {/* ── Top action bar ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Gauge &amp; Inspection Equipment Master</h1>
          <p className="text-xs text-slate-500">Manage measurement &amp; test equipment, and track calibration status.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchEquipment}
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
            onClick={() => router.push('/dashboard/gauge-equipment-master/new')}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Add New Equipment
          </button>
        </div>
      </div>

      {/* ── Error banner ───────────────────────────────────────────────────── */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded px-4 py-2.5 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {error}
          <button onClick={fetchEquipment} className="ml-auto underline">Retry</button>
        </div>
      )}

      {/* ── Stat cards ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
            <Gauge className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Total Equipment</p>
            <p className="text-2xl font-bold text-blue-600 leading-tight">{totalCount}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="w-5 h-5 text-green-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Active</p>
            <p className="text-2xl font-bold text-green-600 leading-tight">{activeCount}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Calibration Overdue</p>
            <p className="text-2xl font-bold text-red-600 leading-tight">{overdueCount}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
            <Clock className="w-5 h-5 text-orange-500" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Due Soon (30 days)</p>
            <p className="text-2xl font-bold text-orange-500 leading-tight">{dueSoonCount}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0">
            <Ban className="w-5 h-5 text-slate-500" />
          </div>
          <div>
            <p className="text-xs text-slate-500 leading-tight">Scrapped</p>
            <p className="text-2xl font-bold text-slate-500 leading-tight">{scrappedCount}</p>
          </div>
        </div>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">

        {/* Filters row */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by code, name or serial no..."
              className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Type</span>
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className={selectClass}>
              {['All', 'Test Equipment', 'Measurement Equipment'].map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Status</span>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className={selectClass}>
              {['All', 'Active', 'Inactive', 'Under Calibration', 'Scrapped'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Calibration</span>
            <select value={calibFilter} onChange={e => setCalibFilter(e.target.value)} className={selectClass}>
              {['All', 'Overdue', 'Due Soon', 'Valid'].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-white border-b border-slate-200">
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Code</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Equipment Name</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Type</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Make / Model</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Range</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Location</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Calib. Due</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Calibration</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Status</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-700">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center">
                    <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading equipment…
                    </div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-xs text-slate-400 italic">
                    {equipmentList.length === 0
                      ? 'No equipment yet. Click "Add New Equipment" to get started.'
                      : 'No equipment matches your filters.'}
                  </td>
                </tr>
              ) : (
                filtered.map(eq => (
                  <tr
                    key={eq.id}
                    onClick={() => router.push(`/dashboard/gauge-equipment-master/${eq.id}`)}
                    className="border-b border-slate-100 cursor-pointer hover:bg-blue-50 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{eq.code}</td>
                    <td className="px-4 py-2.5 text-slate-700">{eq.name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{eq.type}</td>
                    <td className="px-4 py-2.5 text-slate-600">{eq.make} / {eq.model}</td>
                    <td className="px-4 py-2.5 text-slate-600">{eq.range}</td>
                    <td className="px-4 py-2.5 text-slate-600">{eq.location}</td>
                    <td className="px-4 py-2.5 text-slate-600">{fmtDate(eq.calibrationDueDate)}</td>
                    <td className="px-4 py-2.5">{calibrationBadge(eq.calibrationDueDate)}</td>
                    <td className="px-4 py-2.5">{statusBadge(eq.status)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={e => { e.stopPropagation(); router.push(`/dashboard/gauge-equipment-master/${eq.id}`) }}
                          className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-blue-600"
                          title="View details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); router.push(`/dashboard/gauge-equipment-master/${eq.id}/edit`) }}
                          className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-blue-600"
                          title="Edit"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); handleDelete(eq) }}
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
    </div>
  )
}
