'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Gauge, Pencil, Trash2, ArrowLeft, Loader2, AlertCircle,
  IdCard, Ruler, ShieldCheck, ChevronRight,
} from 'lucide-react'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

function fmtDateTime(d: string | null) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false,
    })
  } catch { return d }
}

function fmtDate(d: string | null) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return d }
}

function val(v: unknown) {
  if (v === null || v === undefined || v === '') return '—'
  return String(v)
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

function StatusBadge({ status }: { status: string }) {
  if (status === 'Active')
    return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-green-100 text-green-700">Active</span>
  if (status === 'Under Calibration')
    return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-orange-100 text-orange-600">Under Calibration</span>
  if (status === 'Scrapped')
    return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-red-100 text-red-600">Scrapped</span>
  return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-500">Inactive</span>
}

function CalibrationBadge({ dueDate }: { dueDate: string | null }) {
  if (!dueDate) return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-500">Not Set</span>
  if (isOverdue(dueDate)) return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-red-100 text-red-600">Overdue</span>
  if (isDueSoon(dueDate)) return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-orange-100 text-orange-600">Due Soon</span>
  return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-green-100 text-green-700">Valid</span>
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-slate-100 bg-slate-50">
        <span className="text-slate-500">{icon}</span>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  )
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">{children}</div>
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-0.5">{label}</p>
      <p className="text-xs font-medium text-slate-800 leading-relaxed">{value ?? '—'}</p>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function GaugeEquipmentDetail({ id }: { id: string }) {
  const router = useRouter()
  const [row, setRow] = useState<Row | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    fetch(`/api/gauge-equipment/${id}`)
      .then(r => r.json())
      .then(j => {
        if (j.error) setError(j.error)
        else setRow(j.equipment)
      })
      .catch(() => setError('Failed to load equipment.'))
      .finally(() => setLoading(false))
  }, [id])

  const handleDelete = async () => {
    if (!confirm('Delete this equipment record? This cannot be undone.')) return
    setDeleting(true)
    const res = await fetch(`/api/gauge-equipment?id=${id}`, { method: 'DELETE' })
    if (res.ok) router.push('/dashboard/gauge-equipment-master')
    else {
      const j = await res.json()
      alert(j.error ?? 'Delete failed.')
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
      </div>
    )
  }

  if (error || !row) {
    return (
      <div className="flex flex-col items-center justify-center min-h-64 gap-3">
        <AlertCircle className="w-8 h-8 text-red-400" />
        <p className="text-sm text-slate-600">{error ?? 'Equipment not found.'}</p>
        <button onClick={() => router.back()} className="text-xs text-blue-600 hover:underline">Go back</button>
      </div>
    )
  }

  return (
    <div className="space-y-4">

      {/* ── Breadcrumb + actions ────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <button onClick={() => router.push('/dashboard/gauge-equipment-master')} className="hover:text-blue-600 flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Gauge & Equipment Master
          </button>
          <ChevronRight className="w-3 h-3" />
          <span className="font-medium text-slate-700">{row.equipment_code || 'Detail'}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => router.push(`/dashboard/gauge-equipment-master/${id}/edit`)}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-red-200 rounded text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Delete
          </button>
        </div>
      </div>

      {/* ── Identity card ───────────────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
          <Gauge className="w-6 h-6 text-blue-600" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-bold text-slate-900">{row.equipment_name || '—'}</h1>
            <StatusBadge status={row.status || 'Active'} />
            <CalibrationBadge dueDate={row.calibration_due_date} />
          </div>
          <div className="flex items-center gap-4 mt-1 flex-wrap">
            <span className="text-xs text-slate-500">Code: <span className="font-mono font-semibold text-slate-700">{row.equipment_code || '—'}</span></span>
            <span className="text-xs text-slate-500">Type: <span className="font-medium text-slate-700">{row.equipment_type || '—'}</span></span>
            {row.location && <span className="text-xs text-slate-500">Location: <span className="font-medium text-slate-700">{row.location}</span></span>}
          </div>
        </div>
        <div className="text-right text-xs text-slate-400 flex-shrink-0 hidden md:block">
          <p>Created: {fmtDateTime(row.created_at)}</p>
          <p>Updated: {fmtDateTime(row.updated_at)}</p>
        </div>
      </div>

      {/* ── Sections ─────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* 1. Identification & General Data */}
        <Section title="1. Identification & General Data" icon={<IdCard className="w-4 h-4" />}>
          <Grid>
            <Field label="Equipment Code" value={<span className="font-mono">{row.equipment_code || '—'}</span>} />
            <Field label="Equipment Name" value={val(row.equipment_name)} />
            <Field label="Make" value={val(row.make)} />
            <Field label="Model" value={val(row.model)} />
            <Field label="Serial Number" value={val(row.serial_number)} />
            <Field label="Type" value={val(row.equipment_type)} />
          </Grid>
        </Section>

        {/* 2. Technical Parameters */}
        <Section title="2. Technical Parameters" icon={<Ruler className="w-4 h-4" />}>
          <Grid>
            <Field label="UOM" value={val(row.uom)} />
            <Field label="Range" value={val(row.range_value)} />
            <Field label="Least Count / Resolution" value={val(row.least_count)} />
            <Field label="Accuracy / Tolerance" value={val(row.accuracy_tolerance)} />
            <Field label="Location / Department" value={val(row.location)} />
          </Grid>
        </Section>

        {/* 3. Calibration & Quality Control Parameters */}
        <Section title="3. Calibration & Quality Control Parameters" icon={<ShieldCheck className="w-4 h-4" />}>
          <Grid>
            <Field label="Calibration Frequency" value={val(row.calibration_frequency)} />
            <Field label="Last Calibration Date" value={fmtDate(row.last_calibration_date)} />
            <Field label="Calibration Due Date" value={fmtDate(row.calibration_due_date)} />
            <Field label="Calibration Status" value={<CalibrationBadge dueDate={row.calibration_due_date} />} />
            <Field label="Calibration Standard / Reference" value={val(row.calibration_standard)} />
            <Field label="Status" value={<StatusBadge status={row.status || 'Active'} />} />
          </Grid>
        </Section>

      </div>

      {/* ── Audit ────────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
        <h3 className="text-xs font-semibold text-slate-600 mb-3 uppercase tracking-wide">Audit Information</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Field label="Created On" value={fmtDateTime(row.created_at)} />
          <Field label="Last Updated On" value={fmtDateTime(row.updated_at)} />
        </div>
      </div>

    </div>
  )
}
