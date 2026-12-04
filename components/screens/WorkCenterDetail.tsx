'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Building2, Pencil, Trash2, ArrowLeft, Loader2, AlertCircle,
  Clock, Settings, Wrench, ShieldCheck, DollarSign, Calendar,
  Activity, Factory, ChevronRight,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

function fmtDate(d: string | null) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false,
    })
  } catch { return d }
}

function val(v: unknown) {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  return String(v)
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'Active' || status === 'active')
    return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-green-100 text-green-700">Active</span>
  if (status === 'inactive' || status === 'Inactive')
    return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-500">Inactive</span>
  return <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-orange-100 text-orange-600">{status}</span>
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
  return <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-4">{children}</div>
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-0.5">{label}</p>
      <p className="text-xs font-medium text-slate-800 leading-relaxed">{value ?? '—'}</p>
    </div>
  )
}

function Toggle({ label, value }: { label: string; value: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className={`h-4 w-7 rounded-full flex items-center px-0.5 ${value ? 'bg-blue-500' : 'bg-slate-300'}`}>
        <div className={`h-3 w-3 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-3' : 'translate-x-0'}`} />
      </div>
      <span className="text-xs text-slate-600">{label}: <span className={`font-medium ${value ? 'text-blue-600' : 'text-slate-500'}`}>{value ? 'Yes' : 'No'}</span></span>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function WorkCenterDetail({ id }: { id: string }) {
  const router = useRouter()
  const [row, setRow] = useState<Row | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    fetch(`/api/work-centers/${id}`)
      .then(r => r.json())
      .then(j => {
        if (j.error) setError(j.error)
        else setRow(j.workCenter)
      })
      .catch(() => setError('Failed to load work centre.'))
      .finally(() => setLoading(false))
  }, [id])

  const handleDelete = async () => {
    if (!confirm('Delete this work centre? This cannot be undone.')) return
    setDeleting(true)
    const res = await fetch(`/api/work-centers?id=${id}`, { method: 'DELETE' })
    if (res.ok) router.push('/dashboard/work-center-master')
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
        <p className="text-sm text-slate-600">{error ?? 'Work centre not found.'}</p>
        <button onClick={() => router.back()} className="text-xs text-blue-600 hover:underline">Go back</button>
      </div>
    )
  }

  return (
    <div className="space-y-4">

      {/* ── Breadcrumb + actions ────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <button onClick={() => router.push('/dashboard/work-center-master')} className="hover:text-blue-600 flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Work Centre Master
          </button>
          <ChevronRight className="w-3 h-3" />
          <span className="font-medium text-slate-700">{row.wc_code || 'Detail'}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => router.push(`/dashboard/work-center/${id}/edit`)}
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
          <Building2 className="w-6 h-6 text-blue-600" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-bold text-slate-900">{row.wc_name || '—'}</h1>
            <StatusBadge status={row.status || 'Active'} />
            {row.record_mode === 'draft' && (
              <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-700">Draft</span>
            )}
          </div>
          <div className="flex items-center gap-4 mt-1 flex-wrap">
            <span className="text-xs text-slate-500">Code: <span className="font-mono font-semibold text-slate-700">{row.wc_code || '—'}</span></span>
            {row.short_name && <span className="text-xs text-slate-500">Short: <span className="font-medium text-slate-700">{row.short_name}</span></span>}
            {row.department && <span className="text-xs text-slate-500">Dept: <span className="font-medium text-slate-700">{row.department}</span></span>}
            {row.category && <span className="text-xs text-slate-500">Category: <span className="font-medium text-slate-700">{row.category}</span></span>}
          </div>
        </div>
        <div className="text-right text-xs text-slate-400 flex-shrink-0 hidden md:block">
          <p>Created: {fmtDate(row.created_at)}</p>
          <p>Updated: {fmtDate(row.updated_at)}</p>
        </div>
      </div>

      {/* ── Sections grid ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* 1. Basic Information */}
        <Section title="1. Basic Information" icon={<Building2 className="w-4 h-4" />}>
          <Grid>
            <Field label="WC Code" value={<span className="font-mono">{row.wc_code || '—'}</span>} />
            <Field label="Work Centre Name" value={val(row.wc_name)} />
            <Field label="Short Name" value={val(row.short_name)} />
            <Field label="Department" value={val(row.department)} />
            <Field label="Category" value={val(row.category)} />
            <Field label="Location" value={val(row.location)} />
            <Field label="Status" value={<StatusBadge status={row.status || 'Active'} />} />
            <Field label="Description" value={val(row.description)} />
          </Grid>
        </Section>

        {/* 2. Ownership */}
        <Section title="2. Ownership" icon={<Activity className="w-4 h-4" />}>
          <Grid>
            <Field label="Department Head" value={val(row.dept_head)} />
            <Field label="Supervisor" value={val(row.supervisor)} />
            <Field label="Shift Incharge" value={val(row.shift_incharge)} />
            <Field label="Primary Operator" value={val(row.primary_operator)} />
            <Field label="Backup Operator" value={val(row.backup_operator)} />
          </Grid>
        </Section>

        {/* 3. Capacity Planning */}
        <Section title="3. Capacity Planning" icon={<Clock className="w-4 h-4" />}>
          <Grid>
            <Field label="Capacity / Shift (hrs)" value={val(row.capacity_per_shift)} />
            <Field label="Number of Shifts" value={val(row.num_shifts)} />
            <Field label="Working Days / Week" value={val(row.working_days_per_week)} />
            <Field label="Capacity / Day" value={row.capacity_per_day != null ? `${row.capacity_per_day} hrs` : '—'} />
            <Field label="Monthly Capacity" value={val(row.monthly_capacity)} />
            <Field label="Efficiency Target (%)" value={val(row.efficiency_target)} />
            <Field label="OEE Target (%)" value={val(row.oee_target)} />
          </Grid>
        </Section>

        {/* 4. Machine Details */}
        <Section title="4. Machine Details" icon={<Factory className="w-4 h-4" />}>
          <Grid>
            <Field label="Machine Code" value={val(row.machine_code)} />
            <Field label="Machine Name" value={val(row.machine_name)} />
            <Field label="Machine Type" value={val(row.machine_type)} />
            <Field label="Make" value={val(row.make)} />
            <Field label="Model" value={val(row.model)} />
            <Field label="Serial Number" value={val(row.serial_number)} />
            <Field label="Installation Date" value={row.installation_date ? fmtDate(row.installation_date) : '—'} />
            <Field label="Machine Capacity" value={val(row.machine_capacity)} />
            <Field label="Machine Status" value={val(row.machine_status)} />
          </Grid>
        </Section>

        {/* 5. Operation Mapping */}
        <Section title="5. Operation Mapping" icon={<Settings className="w-4 h-4" />}>
          <div className="space-y-3">
            <Grid>
              <Field label="Allowed Operations" value={row.allowed_operations ? String(row.allowed_operations).split(',').map((s: string) => s.trim()).filter(Boolean).join(', ') : '—'} />
              <Field label="Supported Families" value={val(row.supported_families)} />
              <Field label="Supported Materials" value={val(row.supported_materials)} />
            </Grid>
            <div className="flex gap-6 mt-2">
              <Toggle label="Handle Critical Jobs" value={!!row.can_handle_critical} />
              <Toggle label="Handle Rework Jobs" value={!!row.can_handle_rework} />
            </div>
          </div>
        </Section>

        {/* 6. Costing */}
        <Section title="6. Costing" icon={<DollarSign className="w-4 h-4" />}>
          <Grid>
            <Field label="Machine Hour Rate (₹)" value={val(row.machine_hour_rate)} />
            <Field label="Labour Hour Rate (₹)" value={val(row.labour_hour_rate)} />
            <Field label="Setup Cost (₹)" value={val(row.setup_cost)} />
            <Field label="Power Cost / Hr (₹)" value={val(row.power_cost_per_hour)} />
            <Field label="Overhead Cost / Hr (₹)" value={val(row.overhead_cost_per_hour)} />
            <Field label="Outsource Benchmark (₹)" value={val(row.outsource_benchmark)} />
          </Grid>
        </Section>

        {/* 7. Scheduling Rules */}
        <Section title="7. Scheduling Rules" icon={<Activity className="w-4 h-4" />}>
          <div className="space-y-2">
            <Grid>
              <Field label="Max Concurrent Jobs" value={val(row.max_concurrent_jobs)} />
            </Grid>
            <div className="flex flex-wrap gap-4 mt-2">
              <Toggle label="Can Schedule" value={!!row.can_schedule} />
              <Toggle label="Allow Parallel" value={!!row.allow_parallel} />
              <Toggle label="Allow Overtime" value={!!row.allow_overtime} />
              <Toggle label="Allow Outsourcing" value={!!row.allow_outsourcing} />
              <Toggle label="Bottleneck" value={!!row.is_bottleneck} />
            </div>
          </div>
        </Section>

        {/* 8. Quality */}
        <Section title="8. Quality" icon={<ShieldCheck className="w-4 h-4" />}>
          <div className="space-y-2">
            <Grid>
              <Field label="Special Inspection" value={val(row.special_inspection)} />
              <Field label="Control Plan" value={val(row.control_plan)} />
            </Grid>
            <div className="flex flex-wrap gap-4 mt-2">
              <Toggle label="QC Checkpoint" value={!!row.qc_checkpoint} />
              <Toggle label="Inspection Equipment" value={!!row.inspection_equipment} />
              <Toggle label="Calibration Required" value={!!row.calibration_required} />
            </div>
          </div>
        </Section>

        {/* 9. Maintenance */}
        <Section title="9. Maintenance" icon={<Wrench className="w-4 h-4" />}>
          <Grid>
            <Field label="Preventive Maint." value={val(row.preventive_maint)} />
            <Field label="Frequency" value={val(row.maint_frequency)} />
            <Field label="Last Maint. Date" value={row.last_maint_date ? fmtDate(row.last_maint_date) : '—'} />
            <Field label="Next Maint. Date" value={row.next_maint_date ? fmtDate(row.next_maint_date) : '—'} />
            <Field label="AMC Available" value={val(row.amc_available)} />
            <Field label="Maintenance Vendor" value={val(row.maint_vendor)} />
          </Grid>
        </Section>

        {/* 10. Safety */}
        <Section title="10. Safety" icon={<ShieldCheck className="w-4 h-4" />}>
          <Grid>
            <Field label="PPE Required" value={val(row.ppe_required)} />
            <Field label="Safety SOP" value={val(row.safety_sop)} />
            <Field label="Special Process" value={val(row.special_process)} />
            <Field label="Certified Operator" value={val(row.certified_operator)} />
            <Field label="Risk Category" value={val(row.risk_category)} />
          </Grid>
        </Section>

        {/* 12. Integration Settings */}
        <Section title="12. Integration Settings" icon={<Settings className="w-4 h-4" />}>
          <div className="space-y-2">
            <Grid>
              <Field label="Default Department" value={val(row.default_dept)} />
              <Field label="Default Checklist" value={val(row.default_checklist)} />
            </Grid>
            <div className="flex flex-wrap gap-4 mt-2">
              <Toggle label="Auto Assign Supervisor" value={!!row.auto_assign_supervisor} />
              <Toggle label="Auto Maint. Alerts" value={!!row.auto_maint_alerts} />
              <Toggle label="Auto Calib. Alerts" value={!!row.auto_calib_alerts} />
            </div>
          </div>
        </Section>

      </div>

      {/* ── Audit ────────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
        <h3 className="text-xs font-semibold text-slate-600 mb-3 uppercase tracking-wide">Audit Information</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Field label="Created By" value={val(row.created_by_name || row.created_by)} />
          <Field label="Created On" value={fmtDate(row.created_at)} />
          <Field label="Last Updated By" value={val(row.updated_by_name || row.updated_by)} />
          <Field label="Last Updated On" value={fmtDate(row.updated_at)} />
        </div>
      </div>

    </div>
  )
}
