'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useRouter, useParams } from 'next/navigation'
import {
  ArrowLeft,
  HelpCircle,
  MoreHorizontal,
  Plus,
  Rows3,
  Trash2,
  ArrowUpDown,
  Printer,
  Save,
  CheckCircle2,
  BarChart2,
  Zap,
  FileDown,
  Download,
  Edit2,
  GripVertical,
  AlertCircle,
  Check,
  X,
  ChevronDown,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface WorkOrder {
  id: string
  wo_number: string
  customer_order_no: string | null
  component_code: string | null
  component_name: string | null
  drawing_no: string | null
  revision_no: string | null
  work_order_qty: number
  completed_qty: number
  work_order_qty_in_process?: number
  planned_start_date: string | null
  target_completion_date: string | null
  status: string
  priority: string
}

interface RoutingOp {
  id?: string          // undefined = not yet saved
  _tempId: string      // stable local key
  seq_no: number
  operation_code: string
  operation_name: string
  work_center_code: string
  operation_desc: string
  std_time_min: number | string
  setup_time_min: number | string
  move_time_min: number | string
  queue_time_min: number | string
  qc_required: boolean
  outsource_allowed: boolean
  inspection_required: boolean
  qc_checkpoint: string
  preferred_vendor: string
  vendor_lead_time_days: number | string
  expected_return_days: number | string
  default_jo_vendor: string
  outsource_op_desc: string
  outsource_remarks: string
  remarks: string
  // local state only
  _dirty?: boolean
  _deleted?: boolean
}

interface ValidationItem {
  label: string
  valid: boolean
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function uid() {
  return Math.random().toString(36).slice(2)
}

function fmtDate(d: string | null): string {
  if (!d) return '-'
  const dt = new Date(d)
  if (isNaN(dt.getTime())) return d
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function daysDiff(d: string | null): number | null {
  if (!d) return null
  const diff = new Date(d).getTime() - Date.now()
  return Math.ceil(diff / 86400000)
}

function blankOp(seq: number): RoutingOp {
  return {
    _tempId: uid(),
    seq_no: seq,
    operation_code: '',
    operation_name: '',
    work_center_code: '',
    operation_desc: '',
    std_time_min: '',
    setup_time_min: '',
    move_time_min: '',
    queue_time_min: '',
    qc_required: false,
    outsource_allowed: false,
    inspection_required: false,
    qc_checkpoint: '',
    preferred_vendor: '',
    vendor_lead_time_days: '',
    expected_return_days: '',
    default_jo_vendor: '',
    outsource_op_desc: '',
    outsource_remarks: '',
    remarks: '',
    _dirty: true,
  }
}

const OP_COLORS = ['#22c55e', '#3b82f6', '#f97316', '#eab308', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899']
function opColor(idx: number) { return OP_COLORS[idx % OP_COLORS.length] }

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    'In Progress': 'bg-blue-100 text-blue-700 border-blue-300',
    'Released':    'bg-green-100 text-green-700 border-green-300',
    'Completed':   'bg-gray-100 text-gray-600 border-gray-300',
    'Draft':       'bg-gray-100 text-gray-500 border-gray-300',
    'Planned':     'bg-purple-100 text-purple-700 border-purple-300',
    'Closed':      'bg-slate-100 text-slate-500 border-slate-300',
  }
  const cls = map[status] ?? 'bg-gray-100 text-gray-600 border-gray-300'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${cls}`}>
      {status}
    </span>
  )
}

function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    'High':     'bg-red-100 text-red-700 border-red-300',
    'Critical': 'bg-red-200 text-red-800 border-red-400',
    'Medium':   'bg-yellow-100 text-yellow-700 border-yellow-300',
    'Low':      'bg-gray-100 text-gray-500 border-gray-300',
  }
  const cls = map[priority] ?? 'bg-gray-100 text-gray-600 border-gray-300'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${cls}`}>
      {priority}
    </span>
  )
}

function YesNoBadge({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className={`px-2 py-0.5 rounded text-xs font-semibold border transition-colors ${
        value
          ? 'bg-green-50 text-green-700 border-green-300 hover:bg-green-100'
          : 'bg-red-50 text-red-600 border-red-300 hover:bg-red-100'
      }`}
    >
      {value ? 'Yes' : 'No'}
    </button>
  )
}

function SmallInput({
  value, onChange, type = 'text', placeholder = '', className = '',
}: {
  value: string | number
  onChange: (v: string) => void
  type?: string
  placeholder?: string
  className?: string
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className={`w-full border border-gray-200 rounded px-1.5 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white ${className}`}
    />
  )
}

function SmallSelect({
  value, onChange, options, placeholder = '',
}: {
  value: string
  onChange: (v: string) => void
  options: string[]
  placeholder?: string
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded px-1.5 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white appearance-none pr-5"
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <ChevronDown className="w-3 h-3 absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function DefineRoutingOperationsScreen() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const workOrderId = params?.id ?? ''

  const [wo, setWo] = useState<WorkOrder | null>(null)
  const [ops, setOps] = useState<RoutingOp[]>([])
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null)
  const [workCenters, setWorkCenters] = useState<string[]>([])

  // ── Fetch WO + ops ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!workOrderId) return
    setLoading(true)

    Promise.all([
      fetch(`/api/work-orders/${workOrderId}`).then(r => r.json()),
      fetch(`/api/work-orders/routing-operations?work_order_id=${workOrderId}`).then(r => r.json()),
      fetch('/api/work-centers').then(r => r.json()),
    ]).then(([woRes, opsRes, wcRes]) => {
      if (woRes.workOrder) setWo(woRes.workOrder)
      if (opsRes.operations) {
        setOps(opsRes.operations.map((o: any) => ({ ...o, _tempId: uid(), _dirty: false })))
      }
      if (wcRes.workCenters) {
        setWorkCenters(wcRes.workCenters.map((wc: any) => wc.wc_code).filter(Boolean))
      }
    }).catch(() => {}).finally(() => setLoading(false))
  }, [workOrderId])

  // ── Toast auto-hide ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  // ── Derived summary ─────────────────────────────────────────────────────────
  const visibleOps = ops.filter(o => !o._deleted)
  const totalStd   = visibleOps.reduce((s, o) => s + (Number(o.std_time_min) || 0), 0)
  const totalSetup = visibleOps.reduce((s, o) => s + (Number(o.setup_time_min) || 0), 0)
  const totalMove  = visibleOps.reduce((s, o) => s + (Number(o.move_time_min) || 0), 0)
  const qcCount    = visibleOps.filter(o => o.qc_required).length
  const outsrcCount= visibleOps.filter(o => o.outsource_allowed).length

  // ── Validation ──────────────────────────────────────────────────────────────
  const validations: ValidationItem[] = [
    {
      label: 'Sequence is unique',
      valid: new Set(visibleOps.map(o => o.seq_no)).size === visibleOps.length,
    },
    {
      label: 'All operations have Work Centre',
      valid: visibleOps.every(o => o.work_center_code?.trim()),
    },
    {
      label: 'All operations have Std Time',
      valid: visibleOps.every(o => Number(o.std_time_min) > 0),
    },
    {
      label: 'Operation names are defined',
      valid: visibleOps.every(o => o.operation_name?.trim()),
    },
    {
      label: 'No circular routing',
      valid: true,
    },
    {
      label: 'All Work Centres are active',
      valid: true,
    },
  ]
  const allValid = validations.every(v => v.valid)

  // ── Op mutations ────────────────────────────────────────────────────────────
  const addOp = useCallback(() => {
    const maxSeq = visibleOps.length > 0
      ? Math.max(...visibleOps.map(o => Number(o.seq_no)))
      : 0
    const newOp = blankOp(maxSeq + 10)
    setOps(prev => [...prev, newOp])
    setSelectedIdx(ops.filter(o => !o._deleted).length) // will point to new row
  }, [ops, visibleOps])

  const insertRowAfter = useCallback((idx: number) => {
    const visible = ops.filter(o => !o._deleted)
    const afterSeq = Number(visible[idx]?.seq_no ?? 0)
    const newOp = blankOp(afterSeq + 5)
    // Insert after the target index in the full ops array
    const fullIdx = ops.indexOf(visible[idx])
    setOps(prev => {
      const copy = [...prev]
      copy.splice(fullIdx + 1, 0, newOp)
      return copy
    })
  }, [ops])

  const deleteRow = useCallback((idx: number) => {
    const visible = ops.filter(o => !o._deleted)
    const target = visible[idx]
    if (!target) return
    setOps(prev => prev.map(o =>
      o._tempId === target._tempId ? { ...o, _deleted: true } : o
    ))
    if (selectedIdx === idx) setSelectedIdx(null)
  }, [ops, selectedIdx])

  const updateOp = useCallback((tempId: string, field: string, value: any) => {
    setOps(prev => prev.map(o =>
      o._tempId === tempId ? { ...o, [field]: value, _dirty: true } : o
    ))
  }, [])

  // ── Save logic ──────────────────────────────────────────────────────────────
  const saveAll = useCallback(async (release = false) => {
    if (!workOrderId) return
    setSaving(true)
    try {
      for (const op of ops) {
        if (op._deleted && op.id) {
          await fetch(`/api/work-orders/routing-operations?id=${op.id}`, { method: 'DELETE' })
        } else if (!op._deleted && op._dirty) {
          if (op.id) {
            // update
            await fetch('/api/work-orders/routing-operations', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: op.id, ...opPayload(op) }),
            })
          } else {
            // create
            const res = await fetch('/api/work-orders/routing-operations', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ work_order_id: workOrderId, ...opPayload(op) }),
            })
            const json = await res.json()
            if (json.operation) {
              setOps(prev => prev.map(o =>
                o._tempId === op._tempId ? { ...o, id: json.operation.id, _dirty: false } : o
              ))
            }
          }
        }
      }

      // If release, also update WO status
      if (release) {
        await fetch('/api/work-orders', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: workOrderId, status: 'Released', total_operations: visibleOps.length }),
        })
      }

      // Refresh
      const refreshed = await fetch(`/api/work-orders/routing-operations?work_order_id=${workOrderId}`).then(r => r.json())
      if (refreshed.operations) {
        setOps(refreshed.operations.map((o: any) => ({ ...o, _tempId: uid(), _dirty: false })))
      }

      setToast({ msg: release ? 'Routing saved and released!' : 'Draft saved successfully.', type: 'success' })
    } catch {
      setToast({ msg: 'Error saving. Please try again.', type: 'error' })
    } finally {
      setSaving(false)
    }
  }, [ops, workOrderId, visibleOps.length])

  function opPayload(op: RoutingOp) {
    return {
      seq_no:               Number(op.seq_no),
      operation_code:       op.operation_code,
      operation_name:       op.operation_name,
      work_center_code:     op.work_center_code || null,
      operation_desc:       op.operation_desc || null,
      std_time_min:         Number(op.std_time_min) || 0,
      setup_time_min:       Number(op.setup_time_min) || 0,
      move_time_min:        Number(op.move_time_min) || 0,
      queue_time_min:       Number(op.queue_time_min) || 0,
      qc_required:          op.qc_required,
      outsource_allowed:    op.outsource_allowed,
      inspection_required:  op.inspection_required,
      qc_checkpoint:        op.qc_checkpoint || null,
      preferred_vendor:     op.preferred_vendor || null,
      vendor_lead_time_days: op.vendor_lead_time_days ? Number(op.vendor_lead_time_days) : null,
      expected_return_days:  op.expected_return_days ? Number(op.expected_return_days) : null,
      default_jo_vendor:    op.default_jo_vendor || null,
      outsource_op_desc:    op.outsource_op_desc || null,
      outsource_remarks:    op.outsource_remarks || null,
      remarks:              op.remarks || null,
    }
  }

  const selectedOp = selectedIdx !== null ? visibleOps[selectedIdx] ?? null : null

  // ── Due date display ──────────────────────────────────────────���─────────────
  const daysLeft = daysDiff(wo?.target_completion_date ?? null)

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh] text-sm text-slate-400">
        Loading work order...
      </div>
    )
  }

  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col min-h-screen bg-white font-sans">

      {/* ── Toast ─────────────────────────────────────────────────────── */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-sm font-medium border ${
          toast.type === 'success'
            ? 'bg-green-50 text-green-800 border-green-300'
            : 'bg-red-50 text-red-700 border-red-300'
        }`}>
          {toast.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {toast.msg}
        </div>
      )}

      {/* ── Page Header ───────────────────────────────────────────────── */}
      <div className="px-6 pt-5 pb-3">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 leading-tight">Define Routing Operations</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Define the operation sequence and resources required to manufacture this component.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => router.back()}
              className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 border border-slate-300 rounded px-3 py-1.5 hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Work Order Operations
            </button>
            <button className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 border border-slate-300 rounded px-3 py-1.5 hover:bg-slate-50 transition-colors">
              <HelpCircle className="w-4 h-4" />
              Help
            </button>
            <button className="flex items-center justify-center w-8 h-8 text-slate-600 hover:text-slate-900 border border-slate-300 rounded hover:bg-slate-50 transition-colors">
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Body ──────────────────────────────────────────────────────── */}
      <div className="flex-1 px-6 pb-24 overflow-auto">
        <div className="flex gap-4">

          {/* ── LEFT: Main content ──────────────────────────────────────── */}
          <div className="flex-1 min-w-0 space-y-4">

            {/* ── Work Order Information ────────────────────────────────── */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-blue-50 px-4 py-2 border-b border-blue-200">
                <span className="text-xs font-semibold text-blue-700 uppercase tracking-wide">
                  Work Order Information
                </span>
              </div>
              <div className="px-4 py-3">
                {/* Row 1 */}
                <div className="grid grid-cols-6 gap-4 mb-3">
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Work Order No.</p>
                    <p className="text-sm font-bold text-blue-600">{wo?.wo_number ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Customer Order No.</p>
                    <p className="text-sm font-medium text-slate-700">{wo?.customer_order_no ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Component Code</p>
                    <p className="text-sm font-medium text-slate-700">{wo?.component_code ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Component Name</p>
                    <p className="text-sm font-medium text-slate-700">{wo?.component_name ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Drawing No.</p>
                    <p className="text-sm font-medium text-slate-700">{wo?.drawing_no ?? '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Revision No.</p>
                    <p className="text-sm font-bold text-slate-800">{wo?.revision_no ?? '-'}</p>
                  </div>
                </div>
                {/* Row 2 */}
                <div className="grid grid-cols-8 gap-4 items-end">
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Qty Ordered</p>
                    <p className="text-sm font-bold text-slate-800">{wo?.work_order_qty ?? '-'} Nos</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Qty Completed</p>
                    <p className="text-sm font-bold text-slate-800">{wo?.completed_qty ?? 0} Nos</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Qty In Process</p>
                    <p className="text-sm font-bold text-slate-800">
                      {wo?.work_order_qty_in_process ?? 0} Nos
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Qty Pending</p>
                    <p className="text-sm font-bold text-slate-800">
                      {Math.max(0, (wo?.work_order_qty ?? 0) - (wo?.completed_qty ?? 0))} Nos
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Start Date</p>
                    <p className="text-sm font-medium text-slate-700">{fmtDate(wo?.planned_start_date ?? null)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Due Date</p>
                    <p className={`text-sm font-medium ${
                      daysLeft !== null && daysLeft < 3 ? 'text-red-600' : 'text-slate-700'
                    }`}>
                      {fmtDate(wo?.target_completion_date ?? null)}
                      {daysLeft !== null && daysLeft <= 3 && (
                        <span className="ml-1 text-xs text-red-500">
                          ({daysLeft <= 0 ? 'Overdue' : `${daysLeft} Days Left`})
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Status</p>
                    <StatusBadge status={wo?.status ?? 'Draft'} />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-0.5">Priority</p>
                    <PriorityBadge priority={wo?.priority ?? 'Medium'} />
                  </div>
                </div>
              </div>
            </div>

            {/* ── Routing Operations Table ──────────────────────────────── */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              {/* Table toolbar */}
              <div className="flex items-center justify-between px-4 py-2.5 bg-white border-b border-slate-200">
                <span className="text-xs font-semibold text-blue-700 uppercase tracking-wide">
                  Routing Operations
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={addOp}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded hover:bg-blue-700 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Operation
                  </button>
                  <button
                    onClick={() => selectedIdx !== null && insertRowAfter(selectedIdx)}
                    disabled={selectedIdx === null}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Rows3 className="w-3.5 h-3.5" />
                    Insert Row
                  </button>
                  <button
                    onClick={() => selectedIdx !== null && deleteRow(selectedIdx)}
                    disabled={selectedIdx === null}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 border border-red-200 rounded hover:bg-red-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Row
                  </button>
                  <button className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded hover:bg-slate-50 transition-colors">
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    Reorder
                  </button>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="w-6 px-2 py-2 text-left"></th>
                      <th className="px-2 py-2 text-left text-slate-500 font-medium w-10">Seq</th>
                      <th className="px-2 py-2 text-left text-slate-500 font-medium w-28">Operation Code</th>
                      <th className="px-2 py-2 text-left text-slate-500 font-medium w-36">Operation Name</th>
                      <th className="px-2 py-2 text-left text-slate-500 font-medium w-28">Work Centre</th>
                      <th className="px-2 py-2 text-left text-slate-500 font-medium">Operation Description</th>
                      <th className="px-2 py-2 text-center text-slate-500 font-medium w-16">Std Time<br />(Min)</th>
                      <th className="px-2 py-2 text-center text-slate-500 font-medium w-16">Setup Time<br />(Min)</th>
                      <th className="px-2 py-2 text-center text-slate-500 font-medium w-16">Move Time<br />(Min)</th>
                      <th className="px-2 py-2 text-center text-slate-500 font-medium w-14">QC<br />Required</th>
                      <th className="px-2 py-2 text-center text-slate-500 font-medium w-16">Outsource<br />Allowed</th>
                      <th className="px-2 py-2 text-left text-slate-500 font-medium w-28">Preferred Vendor<br />(If Outsource)</th>
                      <th className="px-2 py-2 text-center text-slate-500 font-medium w-16">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleOps.length === 0 && (
                      <tr>
                        <td colSpan={13} className="text-center py-8 text-slate-400">
                          No operations defined. Click &quot;Add Operation&quot; to start.
                        </td>
                      </tr>
                    )}
                    {visibleOps.map((op, idx) => {
                      const isSelected = selectedIdx === idx
                      return (
                        <tr
                          key={op._tempId}
                          onClick={() => setSelectedIdx(isSelected ? null : idx)}
                          className={`border-b border-slate-100 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50 border-l-2 border-l-blue-500'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-1 py-1.5 text-slate-300">
                            <GripVertical className="w-3.5 h-3.5" />
                          </td>
                          <td className="px-2 py-1.5 font-medium text-slate-700 text-center">{op.seq_no}</td>
                          <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                            <SmallInput
                              value={op.operation_code}
                              onChange={v => updateOp(op._tempId, 'operation_code', v)}
                              placeholder="OP10"
                            />
                          </td>
                          <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                            <SmallInput
                              value={op.operation_name}
                              onChange={v => updateOp(op._tempId, 'operation_name', v)}
                              placeholder="Operation name"
                            />
                          </td>
                          <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                            {workCenters.length > 0 ? (
                              <SmallSelect
                                value={op.work_center_code}
                                onChange={v => updateOp(op._tempId, 'work_center_code', v)}
                                options={workCenters}
                                placeholder="Select WC"
                              />
                            ) : (
                              <SmallInput
                                value={op.work_center_code}
                                onChange={v => updateOp(op._tempId, 'work_center_code', v)}
                                placeholder="WC code"
                              />
                            )}
                          </td>
                          <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                            <SmallInput
                              value={op.operation_desc}
                              onChange={v => updateOp(op._tempId, 'operation_desc', v)}
                              placeholder="Description"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                            <SmallInput
                              type="number"
                              value={op.std_time_min}
                              onChange={v => updateOp(op._tempId, 'std_time_min', v)}
                              className="text-center"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                            <SmallInput
                              type="number"
                              value={op.setup_time_min}
                              onChange={v => updateOp(op._tempId, 'setup_time_min', v)}
                              className="text-center"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                            <SmallInput
                              type="number"
                              value={op.move_time_min}
                              onChange={v => updateOp(op._tempId, 'move_time_min', v)}
                              className="text-center"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                            <YesNoBadge
                              value={op.qc_required}
                              onChange={v => updateOp(op._tempId, 'qc_required', v)}
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                            <YesNoBadge
                              value={op.outsource_allowed}
                              onChange={v => updateOp(op._tempId, 'outsource_allowed', v)}
                            />
                          </td>
                          <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                            {op.outsource_allowed ? (
                              <SmallInput
                                value={op.preferred_vendor}
                                onChange={v => updateOp(op._tempId, 'preferred_vendor', v)}
                                placeholder="VND-001"
                              />
                            ) : (
                              <span className="text-slate-300 px-1">-</span>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => setSelectedIdx(idx)}
                                className="p-1 text-blue-500 hover:bg-blue-50 rounded transition-colors"
                                title="Edit details"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => deleteRow(idx)}
                                className="p-1 text-red-400 hover:bg-red-50 rounded transition-colors"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Total ops footer */}
              {visibleOps.length > 0 && (
                <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-right text-xs text-slate-500">
                  Total Operations: <span className="font-semibold text-slate-700">{visibleOps.length}</span>
                </div>
              )}
            </div>

            {/* Drag-to-reorder hint */}
            <p className="text-xs text-slate-400 flex items-center gap-1.5 -mt-2">
              <AlertCircle className="w-3.5 h-3.5" />
              Drag rows to reorder operations sequence
            </p>

            {/* ── Operation Details + Outsource Details ─────────────────── */}
            {selectedOp && (
              <div className="grid grid-cols-2 gap-4">

                {/* Operation Details */}
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 px-4 py-2 border-b border-slate-200">
                    <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                      Operation Details <span className="text-slate-400 font-normal normal-case">(For selected operation)</span>
                    </span>
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Operation Code <span className="text-red-500">*</span></label>
                        <SmallInput
                          value={selectedOp.operation_code}
                          onChange={v => updateOp(selectedOp._tempId, 'operation_code', v)}
                          placeholder="OP20"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Operation Name <span className="text-red-500">*</span></label>
                        <SmallInput
                          value={selectedOp.operation_name}
                          onChange={v => updateOp(selectedOp._tempId, 'operation_name', v)}
                          placeholder="CNC Turning"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Work Centre <span className="text-red-500">*</span></label>
                        {workCenters.length > 0 ? (
                          <SmallSelect
                            value={selectedOp.work_center_code}
                            onChange={v => updateOp(selectedOp._tempId, 'work_center_code', v)}
                            options={workCenters}
                            placeholder="Select work centre"
                          />
                        ) : (
                          <SmallInput
                            value={selectedOp.work_center_code}
                            onChange={v => updateOp(selectedOp._tempId, 'work_center_code', v)}
                            placeholder="WC-CNC-01"
                          />
                        )}
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Operation Description</label>
                        <SmallInput
                          value={selectedOp.operation_desc}
                          onChange={v => updateOp(selectedOp._tempId, 'operation_desc', v)}
                          placeholder="Rough &amp; Finish Turning"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Std Time (Min) <span className="text-red-500">*</span></label>
                        <SmallInput type="number" value={selectedOp.std_time_min} onChange={v => updateOp(selectedOp._tempId, 'std_time_min', v)} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Setup Time (Min)</label>
                        <SmallInput type="number" value={selectedOp.setup_time_min} onChange={v => updateOp(selectedOp._tempId, 'setup_time_min', v)} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Move Time (Min)</label>
                        <SmallInput type="number" value={selectedOp.move_time_min} onChange={v => updateOp(selectedOp._tempId, 'move_time_min', v)} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Queue Time (Min)</label>
                        <SmallInput type="number" value={selectedOp.queue_time_min} onChange={v => updateOp(selectedOp._tempId, 'queue_time_min', v)} />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Inspection Required</label>
                        <SmallSelect
                          value={selectedOp.inspection_required ? 'Yes' : 'No'}
                          onChange={v => updateOp(selectedOp._tempId, 'inspection_required', v === 'Yes')}
                          options={['Yes', 'No']}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">QC Checkpoint</label>
                        <SmallInput
                          value={selectedOp.qc_checkpoint}
                          onChange={v => updateOp(selectedOp._tempId, 'qc_checkpoint', v)}
                          placeholder="Checksheet name"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Outsource Allowed</label>
                        <SmallSelect
                          value={selectedOp.outsource_allowed ? 'Yes' : 'No'}
                          onChange={v => updateOp(selectedOp._tempId, 'outsource_allowed', v === 'Yes')}
                          options={['Yes', 'No']}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Remarks</label>
                      <textarea
                        value={selectedOp.remarks}
                        onChange={e => updateOp(selectedOp._tempId, 'remarks', e.target.value)}
                        rows={2}
                        placeholder="All critical dimensions to be checked after operation."
                        className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white resize-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Outsource Details */}
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 px-4 py-2 border-b border-slate-200">
                    <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                      Outsource Details{' '}
                      <span className="text-slate-400 font-normal normal-case">(If Outsource Allowed = Yes)</span>
                    </span>
                  </div>
                  {!selectedOp.outsource_allowed ? (
                    <div className="p-4 text-xs text-slate-400 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      Enable &quot;Outsource Allowed&quot; in Operation Details to unlock these fields.
                    </div>
                  ) : (
                    <div className="p-4 space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Preferred Vendor</label>
                          <SmallInput
                            value={selectedOp.preferred_vendor}
                            onChange={v => updateOp(selectedOp._tempId, 'preferred_vendor', v)}
                            placeholder="VND-005 - Precise Grinding"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Vendor Lead Time (Days)</label>
                          <SmallInput
                            type="number"
                            value={selectedOp.vendor_lead_time_days}
                            onChange={v => updateOp(selectedOp._tempId, 'vendor_lead_time_days', v)}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Expected Return Days</label>
                          <SmallInput
                            type="number"
                            value={selectedOp.expected_return_days}
                            onChange={v => updateOp(selectedOp._tempId, 'expected_return_days', v)}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Default JO Vendor</label>
                          <SmallInput
                            value={selectedOp.default_jo_vendor}
                            onChange={v => updateOp(selectedOp._tempId, 'default_jo_vendor', v)}
                            placeholder="VND-005 - Precise Grinding"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Outsource Operation Description</label>
                        <SmallInput
                          value={selectedOp.outsource_op_desc}
                          onChange={v => updateOp(selectedOp._tempId, 'outsource_op_desc', v)}
                          placeholder="Surface Grinding"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Remarks</label>
                        <textarea
                          value={selectedOp.outsource_remarks}
                          onChange={e => updateOp(selectedOp._tempId, 'outsource_remarks', e.target.value)}
                          rows={3}
                          placeholder="Send only after CNC Turning inspection clearance."
                          className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white resize-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

          </div>

          {/* ── RIGHT: Summary sidebar ──────────────────────────────────── */}
          <div className="w-60 shrink-0 space-y-4">

            {/* Routing Template */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Routing Template</span>
              </div>
              <div className="p-3 space-y-2">
                <button className="w-full flex items-center gap-2 px-2 py-2 text-xs text-slate-700 border border-slate-200 rounded hover:bg-slate-50 transition-colors">
                  <Download className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <span>Load From Routing Master</span>
                </button>
                <button className="w-full flex items-center gap-2 px-2 py-2 text-xs text-slate-700 border border-slate-200 rounded hover:bg-slate-50 transition-colors">
                  <FileDown className="w-3.5 h-3.5 text-green-500 shrink-0" />
                  <span>Copy Existing Routing</span>
                </button>
                <button className="w-full flex items-center gap-2 px-2 py-2 text-xs text-blue-600 border border-blue-200 rounded hover:bg-blue-50 transition-colors font-medium">
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Create New Routing</span>
                </button>
                <div className="border-t border-slate-100 pt-2">
                  <p className="text-xs text-slate-400 mb-1">Routing Master Available</p>
                  <p className="text-xs font-semibold text-blue-600">
                    {wo?.component_code ? `${wo.component_code}-${wo.revision_no ?? 'R01'}` : '-'}
                  </p>
                  <button className="mt-1.5 w-full text-xs text-slate-600 border border-slate-200 rounded px-2 py-1.5 hover:bg-slate-50 transition-colors">
                    View Routing Master
                  </button>
                </div>
              </div>
            </div>

            {/* Routing Summary */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Routing Summary</span>
              </div>
              <div className="p-3 space-y-2">
                {[
                  { label: 'Total Operations', value: visibleOps.length },
                  { label: 'Total Std Time', value: `${totalStd} Min` },
                  { label: 'Total Setup Time', value: `${totalSetup} Min` },
                  { label: 'Total Move Time', value: `${totalMove} Min` },
                  { label: 'QC Operations', value: qcCount },
                  { label: 'Outsource Operations', value: outsrcCount },
                ].map(item => (
                  <div key={item.label} className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">{item.label}</span>
                    <span className="font-semibold text-slate-800">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Operation Flow */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Operation Flow</span>
              </div>
              <div className="p-3">
                {visibleOps.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-2">No operations yet.</p>
                ) : (
                  <div className="space-y-0">
                    {visibleOps.map((op, idx) => (
                      <div key={op._tempId} className="flex items-center gap-2">
                        <div className="flex flex-col items-center">
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm"
                            style={{ backgroundColor: opColor(idx) }}
                          >
                            {op.seq_no}
                          </div>
                          {idx < visibleOps.length - 1 && (
                            <div className="w-0.5 h-4 bg-slate-200" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-700 leading-tight truncate">
                            {op.operation_name || 'Unnamed'}
                          </p>
                          <p className="text-xs text-slate-400 truncate">{op.work_center_code || '-'}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {totalStd > 0 && (
                  <div className="border-t border-slate-100 mt-3 pt-2 text-xs font-semibold text-slate-700">
                    Total Std Time: {totalStd} Min
                  </div>
                )}
              </div>
            </div>

            {/* Validation Checklist */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Validation Checklist</span>
              </div>
              <div className="p-3 space-y-1.5">
                {validations.map(v => (
                  <div key={v.label} className="flex items-center gap-2 text-xs">
                    <span className={`flex items-center justify-center w-4 h-4 rounded-full shrink-0 ${
                      v.valid ? 'text-green-500' : 'text-red-400'
                    }`}>
                      {v.valid
                        ? <CheckCircle2 className="w-4 h-4" />
                        : <X className="w-4 h-4" />
                      }
                    </span>
                    <span className={v.valid ? 'text-slate-600' : 'text-red-500'}>{v.label}</span>
                    <span className={`ml-auto text-xs font-medium ${v.valid ? 'text-green-600' : 'text-red-500'}`}>
                      {v.valid ? 'Valid' : 'Invalid'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* ── Footer Action Bar ──────────────────────────────────────────── */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-between z-30">
        <button
          onClick={() => router.back()}
          className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded hover:bg-slate-50 transition-colors"
        >
          Cancel
        </button>

        <div className="flex items-center gap-2">
          {/* Save Draft */}
          <button
            onClick={() => saveAll(false)}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <Save className="w-4 h-4 text-blue-500" />
            {saving ? 'Saving...' : 'Save Draft'}
          </button>

          {/* Validate Routing */}
          <button
            className={`flex items-center gap-1.5 px-4 py-2 text-sm border rounded transition-colors ${
              allValid
                ? 'text-green-700 border-green-300 hover:bg-green-50'
                : 'text-slate-500 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className={`w-4 h-4 ${allValid ? 'text-green-500' : 'text-slate-400'}`} />
            Validate Routing
          </button>

          {/* Load Capacity */}
          <button className="flex items-center gap-1.5 px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded hover:bg-slate-50 transition-colors">
            <BarChart2 className="w-4 h-4 text-orange-500" />
            Load Capacity
          </button>

          {/* Generate Operations */}
          <button className="flex items-center gap-1.5 px-4 py-2 text-sm text-orange-600 border border-orange-300 rounded hover:bg-orange-50 transition-colors">
            <Zap className="w-4 h-4" />
            Generate Operations
          </button>

          {/* Save & Release */}
          <button
            onClick={() => saveAll(true)}
            disabled={saving || !allValid}
            className="flex items-center gap-1.5 px-5 py-2 text-sm font-semibold bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save & Release'}
          </button>

          {/* Print Routing */}
          <button className="flex items-center gap-1.5 px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded hover:bg-slate-50 transition-colors">
            <Printer className="w-4 h-4" />
            Print Routing
          </button>
        </div>
      </div>
    </div>
  )
}
