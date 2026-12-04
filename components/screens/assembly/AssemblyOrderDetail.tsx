'use client'

import React, { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import useSWR, { mutate as globalMutate } from 'swr'
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  ArrowLeft,
  Printer,
  FileText,
  MoreHorizontal,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  RefreshCw,
  Download,
  ChevronRight,
  PauseCircle,
  MessageSquarePlus,
  Paperclip,
  Send,
  Eye,
  Plus,
  Trash2,
  Play,
  CheckCheck,
  Search,
  X,
  FlaskConical,
} from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

// ── helpers ────────────────────────────────────────────────────────────────────
function fmt(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
function fmtDT(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}
function elapsed(start: string | null | undefined): string {
  if (!start) return '—'
  const ms = Date.now() - new Date(start).getTime()
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h ${m}m`
  return `${h}h ${m}m`
}
function priorityColor(p: string) {
  if (p === 'High') return 'bg-red-100 text-red-700 border-red-200'
  if (p === 'Medium') return 'bg-orange-100 text-orange-700 border-orange-200'
  return 'bg-blue-100 text-blue-700 border-blue-200'
}
function statusColor(s: string) {
  const m: Record<string, string> = {
    'Pending':              'bg-gray-100 text-gray-600',
    'Components Pending':   'bg-gray-100 text-gray-600',
    'Ready To Assemble':    'bg-green-100 text-green-700',
    'Waiting Components':   'bg-orange-100 text-orange-700',
    'Material Issued':      'bg-cyan-100 text-cyan-700',
    'Assembly In Progress': 'bg-blue-100 text-blue-700',
    'In Progress':          'bg-blue-100 text-blue-700',
    'Assembly Completed':   'bg-emerald-100 text-emerald-700',
    'Assembly Complete':    'bg-emerald-100 text-emerald-700',
    'Sent To Testing':      'bg-purple-100 text-purple-700',
    'Testing Pending':      'bg-purple-100 text-purple-700',
    'QC Pending':           'bg-purple-100 text-purple-700',
    'Ready For Dispatch':   'bg-teal-100 text-teal-700',
    'Completed':            'bg-green-100 text-green-700',
    'On Hold':              'bg-red-100 text-red-700',
  }
  return m[s] ?? 'bg-gray-100 text-gray-600'
}
function opStatusColor(s: string) {
  const m: Record<string, string> = {
    'Completed':   'bg-green-100 text-green-700',
    'In Progress': 'bg-blue-100 text-blue-700',
    'Not Started': 'bg-gray-100 text-gray-500',
    'Pending':     'bg-gray-100 text-gray-500',
    'On Hold':     'bg-red-100 text-red-700',
    'Skipped':     'bg-yellow-100 text-yellow-700',
  }
  return m[s] ?? 'bg-gray-100 text-gray-500'
}
function matStatusColor(s: string) {
  if (s === 'Issued') return 'bg-green-100 text-green-700'
  if (s === 'Partial') return 'bg-yellow-100 text-yellow-700'
  return 'bg-red-100 text-red-700'
}

// ── Workflow Stepper ─────────────────────────────────────────────────────────
const WORKFLOW_STEPS = [
  { num: 1, label: 'Components Ready' },
  { num: 2, label: 'Material Issued' },
  { num: 3, label: 'Assembly In Progress' },
  { num: 4, label: 'Assembly Complete' },
  { num: 5, label: 'Send to Testing' },
  { num: 6, label: 'Final QC' },
  { num: 7, label: 'Dispatch' },
]
function workflowStep(status: string): number {
  const m: Record<string, number> = {
    'Pending':             1,
    'Components Pending':  1,
    'Ready To Assemble':   1,
    'Waiting Components':  1,
    'Material Issued':     2,
    'Assembly In Progress': 3,
    'In Progress':         3,
    'Assembly Completed':  4,
    'Assembly Complete':   4,
    'Sent To Testing':     5,
    'Testing Pending':     5,
    'QC Pending':          6,
    'Ready For Dispatch':  7,
    'Completed':           7,
  }
  return m[status] ?? 1
}

// ── Sub-component: Material row status deriving ───────────────────────────────
function matRowStatus(mat: any): string {
  if (!mat.required_qty || mat.required_qty === 0) return 'Issued'
  if ((mat.issued_qty ?? 0) >= mat.required_qty) return 'Issued'
  if ((mat.issued_qty ?? 0) > 0) return 'Partial'
  return 'Pending'
}

// ── Types for operations tab ──────────────────────────────────────────────────
type OpEdit = {
  seq_no: string
  operation_name: string
  work_centre: string
  operator_name: string
  planned_start: string
  planned_qty: string
}

function emptyOpEdit(total: number): OpEdit {
  return { seq_no: String(total + 1), operation_name: '', work_centre: '', operator_name: '', planned_start: '', planned_qty: '' }
}

// ── Assembly Operations Tab — fully dynamic: add / edit / delete ──────────────
export function AssemblyOperationsTab({
  operations,
  orderId,
  asmNumber,
  onSaved,
  opStatusColor,
  fmt,
}: {
  operations: any[]
  orderId: string
  asmNumber: string
  onSaved: () => void
  opStatusColor: (s: string) => string
  fmt: (d: string | null | undefined) => string
}) {
  // Per-row edit state keyed by op.id
  const [edits, setEdits] = React.useState<Record<string, OpEdit>>({})
  const [saving, setSaving] = React.useState<Record<string, boolean>>({})
  const [saved,  setSaved]  = React.useState<Record<string, boolean>>({})
  const [deleting, setDeleting] = React.useState<Record<string, boolean>>({})
  const [deleteErr, setDeleteErr] = React.useState<Record<string, string>>({})

  // New row form state
  const [showAdd, setShowAdd] = React.useState(false)
  const [newOp,   setNewOp]   = React.useState<OpEdit>(emptyOpEdit(operations.length))
  const [adding,  setAdding]  = React.useState(false)
  const [addErr,  setAddErr]  = React.useState('')

  // Get the current edit values for an existing op (falls back to DB values)
  function getEdit(op: any): OpEdit {
    return edits[op.id] ?? {
      seq_no:         String(op.seq_no ?? ''),
      operation_name: op.operation_name ?? '',
      work_centre:    op.work_centre ?? op.work_center ?? '',
      operator_name:  op.operator_name ?? '',
      planned_start:  op.planned_start ? op.planned_start.slice(0, 10) : '',
      planned_qty:    String(op.planned_qty ?? ''),
    }
  }

  function setField(id: string, field: keyof OpEdit, value: string) {
    setEdits(prev => ({ ...prev, [id]: { ...getEdit({ id, ...prev[id] }), [field]: value } }))
    setSaved(prev => ({ ...prev, [id]: false }))
  }

  function isDirty(op: any) {
    const e = getEdit(op)
    return (
      e.seq_no         !== String(op.seq_no ?? '') ||
      e.operation_name !== (op.operation_name ?? '') ||
      e.work_centre    !== (op.work_centre ?? op.work_center ?? '') ||
      e.operator_name  !== (op.operator_name ?? '') ||
      e.planned_start  !== (op.planned_start ? op.planned_start.slice(0, 10) : '') ||
      e.planned_qty    !== String(op.planned_qty ?? '')
    )
  }

  async function saveOp(op: any) {
    const e = getEdit(op)
    if (!e.operation_name.trim()) return
    setSaving(prev => ({ ...prev, [op.id]: true }))
    try {
      await fetch('/api/assembly/operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id:             op.id,
          seq_no:         Number(e.seq_no) || op.seq_no,
          operation_name: e.operation_name.trim(),
          work_centre:    e.work_centre.trim() || null,
          operator_name:  e.operator_name.trim() || null,
          planned_start:  e.planned_start || null,
          planned_qty:    e.planned_qty ? Number(e.planned_qty) : null,
        }),
      })
      setSaved(prev => ({ ...prev, [op.id]: true }))
      onSaved()
    } finally {
      setSaving(prev => ({ ...prev, [op.id]: false }))
    }
  }

  async function deleteOp(op: any) {
    setDeleteErr(prev => ({ ...prev, [op.id]: '' }))
    setDeleting(prev => ({ ...prev, [op.id]: true }))
    try {
      const res = await fetch(`/api/assembly/operations?id=${op.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const j = await res.json()
        setDeleteErr(prev => ({ ...prev, [op.id]: j.error ?? 'Delete failed.' }))
      } else {
        onSaved()
      }
    } finally {
      setDeleting(prev => ({ ...prev, [op.id]: false }))
    }
  }

  async function addOp() {
    if (!newOp.operation_name.trim()) { setAddErr('Operation name is required.'); return }
    setAdding(true); setAddErr('')
    try {
      const res = await fetch('/api/assembly/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assembly_order_id: orderId,
          asm_number:        asmNumber,
          seq_no:            Number(newOp.seq_no) || operations.length + 1,
          operation_name:    newOp.operation_name.trim(),
          work_centre:       newOp.work_centre.trim() || null,
          operator_name:     newOp.operator_name.trim() || null,
          planned_start:     newOp.planned_start || null,
          planned_qty:       newOp.planned_qty ? Number(newOp.planned_qty) : null,
          status:            'Pending',
        }),
      })
      if (!res.ok) { const j = await res.json(); setAddErr(j.error ?? 'Failed to add operation.'); return }
      setNewOp(emptyOpEdit(operations.length + 1))
      setShowAdd(false)
      onSaved()
    } finally {
      setAdding(false)
    }
  }

  const inputCls = 'w-full border border-gray-200 rounded px-2 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400'

  return (
    <div className="space-y-4">
      <div className="bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 text-xs text-blue-700">
        Define the assembly operations for this order. Operations are specific to this assembly — not linked to WO routing. Add, edit, or remove operations as needed before starting assembly.
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-800">Assembly Operations</h3>
            <p className="text-xs text-gray-400 mt-0.5">{operations.length} operation{operations.length !== 1 ? 's' : ''} defined</p>
          </div>
          <button
            onClick={() => { setShowAdd(v => !v); setAddErr('') }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
          >
            <span className="text-base leading-none">+</span> Add Operation
          </button>
        </div>

        {/* Add-new-row form */}
        {showAdd && (
          <div className="px-4 py-3 bg-blue-50 border-b border-blue-100">
            <p className="text-xs font-semibold text-blue-800 mb-2">New Operation</p>
            <div className="grid grid-cols-6 gap-2 items-end">
              <div>
                <label className="block text-[10px] text-gray-500 mb-0.5">Seq No</label>
                <input type="number" min={1} value={newOp.seq_no} onChange={e => setNewOp(p => ({ ...p, seq_no: e.target.value }))} className={inputCls} />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] text-gray-500 mb-0.5">Operation Name <span className="text-red-500">*</span></label>
                <input type="text" value={newOp.operation_name} onChange={e => setNewOp(p => ({ ...p, operation_name: e.target.value }))} placeholder="e.g. Base Assembly" className={inputCls} />
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-0.5">Work Centre</label>
                <input type="text" value={newOp.work_centre} onChange={e => setNewOp(p => ({ ...p, work_centre: e.target.value }))} placeholder="WC-01" className={inputCls} />
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-0.5">Operator</label>
                <input type="text" value={newOp.operator_name} onChange={e => setNewOp(p => ({ ...p, operator_name: e.target.value }))} placeholder="Name" className={inputCls} />
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-0.5">Planned Start</label>
                <input type="date" value={newOp.planned_start} onChange={e => setNewOp(p => ({ ...p, planned_start: e.target.value }))} className={inputCls} />
              </div>
            </div>
            {addErr && <p className="text-red-600 text-xs mt-1.5">{addErr}</p>}
            <div className="flex gap-2 mt-2">
              <button onClick={addOp} disabled={adding} className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors">
                {adding ? 'Saving...' : 'Save Operation'}
              </button>
              <button onClick={() => { setShowAdd(false); setAddErr('') }} className="px-3 py-1.5 rounded border border-gray-300 text-gray-600 text-xs hover:bg-gray-50 transition-colors">
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Operations table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-3 py-3 text-left font-semibold text-gray-600 w-14">Seq</th>
                <th className="px-3 py-3 text-left font-semibold text-gray-600">Operation Name</th>
                <th className="px-3 py-3 text-left font-semibold text-gray-600 w-32">Work Centre</th>
                <th className="px-3 py-3 text-left font-semibold text-gray-600 w-36">Operator</th>
                <th className="px-3 py-3 text-center font-semibold text-gray-600 w-28">Planned Start</th>
                <th className="px-3 py-3 text-center font-semibold text-gray-600 w-24">Actual Start</th>
                <th className="px-3 py-3 text-center font-semibold text-gray-600 w-24">Actual End</th>
                <th className="px-3 py-3 text-center font-semibold text-gray-600 w-20">Qty Done</th>
                <th className="px-3 py-3 text-center font-semibold text-gray-600 w-24">Status</th>
                <th className="px-3 py-3 text-center font-semibold text-gray-600 w-20">Actions</th>
              </tr>
            </thead>
            <tbody>
              {operations.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-gray-400">
                    No operations defined yet. Click <strong>Add Operation</strong> to define the assembly steps for this order.
                  </td>
                </tr>
              ) : (
                operations.map((op: any, i: number) => {
                  const e = getEdit(op)
                  const dirty   = isDirty(op)
                  const isSaving  = saving[op.id]
                  const isSaved   = saved[op.id] && !dirty
                  const isDeleting = deleting[op.id]
                  const started   = ['In Progress', 'Completed'].includes(op.status)
                  return (
                    <React.Fragment key={op.id ?? i}>
                      <tr className="border-b border-gray-50 hover:bg-gray-50/60">
                        {/* Seq No — editable unless started */}
                        <td className="px-3 py-2">
                          {started ? (
                            <span className="text-blue-600 font-bold">{String(op.seq_no ?? i + 1).padStart(2, '0')}</span>
                          ) : (
                            <input type="number" min={1} value={e.seq_no} onChange={ev => setField(op.id, 'seq_no', ev.target.value)} className={`${inputCls} w-14`} />
                          )}
                        </td>

                        {/* Operation Name — editable unless started */}
                        <td className="px-3 py-2">
                          {started ? (
                            <span className="font-medium text-gray-800">{op.operation_name}</span>
                          ) : (
                            <input type="text" value={e.operation_name} onChange={ev => setField(op.id, 'operation_name', ev.target.value)} className={inputCls} />
                          )}
                        </td>

                        {/* Work Centre — always editable */}
                        <td className="px-3 py-2">
                          <input type="text" value={e.work_centre} onChange={ev => setField(op.id, 'work_centre', ev.target.value)} placeholder="WC-01" className={inputCls} />
                        </td>

                        {/* Operator — always editable */}
                        <td className="px-3 py-2">
                          <input type="text" value={e.operator_name} onChange={ev => setField(op.id, 'operator_name', ev.target.value)} placeholder="Name" className={inputCls} />
                        </td>

                        {/* Planned Start — editable unless started */}
                        <td className="px-3 py-2">
                          {started ? (
                            <span className="text-gray-500">{fmt(op.planned_start)}</span>
                          ) : (
                            <input type="date" value={e.planned_start} onChange={ev => setField(op.id, 'planned_start', ev.target.value)} className={inputCls} />
                          )}
                        </td>

                        <td className="px-3 py-2.5 text-center text-gray-500">
                          {op.actual_start ? new Date(op.actual_start).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-center text-gray-500">
                          {op.actual_end ? new Date(op.actual_end).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-center text-gray-700">{op.completed_qty ?? 0}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded ${opStatusColor(op.status)}`}>{op.status ?? 'Pending'}</span>
                        </td>

                        {/* Actions: Save + Delete */}
                        <td className="px-3 py-2 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {isSaved ? (
                              <span className="text-green-600 font-semibold text-[10px]">Saved</span>
                            ) : (
                              <button
                                onClick={() => saveOp(op)}
                                disabled={isSaving || !dirty}
                                title="Save changes"
                                className="px-2 py-1 rounded text-[10px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                              >
                                {isSaving ? '...' : 'Save'}
                              </button>
                            )}
                            {!started && (
                              <button
                                onClick={() => deleteOp(op)}
                                disabled={isDeleting}
                                title="Delete operation"
                                className="px-2 py-1 rounded text-[10px] font-semibold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 disabled:opacity-40 transition-colors"
                              >
                                {isDeleting ? '...' : 'Del'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {deleteErr[op.id] && (
                        <tr>
                          <td colSpan={10} className="px-4 py-1.5 text-red-600 text-xs bg-red-50">{deleteErr[op.id]}</td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Shared Item Picker Modal ──────────────────────────────────────────────────
function ItemPickerModal({
  onPick,
  onClose,
  alreadyAdded,
}: {
  onPick: (item: any) => void
  onClose: () => void
  alreadyAdded: string[]
}) {
  const [search, setSearch] = React.useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const { data, isLoading } = useSWR(
    `/api/inventory/items?search=${encodeURIComponent(search)}&page_size=60`,
    fetcher,
    { revalidateOnFocus: false },
  )
  const items: any[] = data?.items ?? []

  React.useEffect(() => { inputRef.current?.focus() }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div>
            <h3 className="text-base font-semibold text-gray-900">Select from Inventory</h3>
            <p className="text-xs text-gray-500 mt-0.5">Search and pick a real inventory item</p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 py-3 border-b border-gray-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by item code or name..."
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-gray-400">
              <RefreshCw className="w-4 h-4 animate-spin mr-2" /> Loading items...
            </div>
          ) : items.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm">No items found{search ? ` for "${search}"` : ''}</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-gray-50 sticky top-0 border-b border-gray-200">
                <tr>
                  {['Item Code', 'Item Name', 'Category', 'Stock', 'UOM', 'Location', ''].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((item: any) => {
                  const taken = alreadyAdded.includes(item.item_code)
                  return (
                    <tr key={item.id} className={taken ? 'opacity-50' : 'hover:bg-blue-50/40'}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-blue-700">{item.item_code}</td>
                      <td className="px-4 py-2.5 font-medium text-gray-900">{item.item_name}</td>
                      <td className="px-4 py-2.5 text-gray-500">{item.item_category ?? item.category_name ?? '—'}</td>
                      <td className="px-4 py-2.5 text-center font-semibold">{item.current_stock ?? 0}</td>
                      <td className="px-4 py-2.5 text-gray-500">{item.uom ?? item.uom_abbreviation ?? '—'}</td>
                      <td className="px-4 py-2.5 text-gray-500">{item.store_location ?? '—'}</td>
                      <td className="px-4 py-2.5">
                        <button
                          disabled={taken}
                          onClick={() => onPick(item)}
                          className="px-3 py-1 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {taken ? 'Added' : 'Select'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Component Checklist Tab — full CRUD ───────────────────────────────────────
function ChecklistTab({ orderId, asmNumber, customerOrderId }: { orderId: string; asmNumber: string; customerOrderId: string }) {
  const { data, mutate } = useSWR(`/api/assembly/materials?assembly_order_id=${orderId}`, fetcher)
  const materials: any[] = data?.materials ?? []

  // Fetch BOM items from the linked customer order to pre-populate when no materials have been added yet
  const { data: bomData } = useSWR(
    customerOrderId ? `/api/bom?order_id=${customerOrderId}` : null,
    fetcher
  )
  const bomItems: any[] = bomData?.items ?? []
  const showBomFallback = materials.length === 0 && bomItems.length > 0
  const [showPicker, setShowPicker] = React.useState(false)
  const [saving, setSaving] = React.useState<Record<string, boolean>>({})
  const [deleting, setDeleting] = React.useState<Record<string, boolean>>({})
  const [edits, setEdits] = React.useState<Record<string, { required_qty: number; reserved_qty: number }>>({})
  const [adding, setAdding] = React.useState(false)
  const [msg, setMsg] = React.useState('')

  const inp = 'w-16 px-1.5 py-1 border border-gray-200 rounded text-xs text-center focus:outline-none focus:ring-1 focus:ring-blue-500'

  function getEdit(m: any) {
    return edits[m.id] ?? { required_qty: m.required_qty ?? 0, reserved_qty: m.reserved_qty ?? 0 }
  }
  function patch(id: string, field: string, value: number) {
    setEdits(p => ({ ...p, [id]: { ...getEdit({ id, ...p[id] }), [field]: value } }))
  }

  async function saveRow(m: any) {
    const e = getEdit(m)
    setSaving(p => ({ ...p, [m.id]: true }))
    try {
      await fetch('/api/assembly/material-issue', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: m.id, required_qty: e.required_qty, reserved_qty: e.reserved_qty }),
      })
      setEdits(p => { const n = { ...p }; delete n[m.id]; return n })
      mutate()
    } finally { setSaving(p => ({ ...p, [m.id]: false })) }
  }

  async function deleteRow(id: string) {
    setDeleting(p => ({ ...p, [id]: true }))
    try {
      await fetch(`/api/assembly/material-issue?id=${id}`, { method: 'DELETE' })
      mutate()
    } finally { setDeleting(p => ({ ...p, [id]: false })) }
  }

  async function addItem(item: any) {
    setAdding(true)
    setShowPicker(false)
    try {
      await fetch('/api/assembly/material-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assembly_order_id: orderId,
          asm_number:        asmNumber,
          lines: [{
            component_code:   item.item_code,
            component_name:   item.item_name,
            specification:    item.item_description ?? '',
            required_qty:     1,
            reserved_qty:     0,
            available_qty:    item.current_stock ?? 0,
            issue_qty:        0,
            uom:              item.uom ?? 'Nos',
            storage_location: item.store_location ?? '',
            line_status:      'Pending',
          }],
        }),
      })
      mutate()
      setMsg('Component added.')
      setTimeout(() => setMsg(''), 2500)
    } finally { setAdding(false) }
  }

  return (
    <div className="space-y-3">
      {msg && <div className="px-4 py-2 rounded bg-green-50 border border-green-200 text-xs text-green-700 font-medium">{msg}</div>}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-800">Component Checklist</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {showBomFallback
                ? `${bomItems.length} component${bomItems.length !== 1 ? 's' : ''} from BOM`
                : `${materials.length} component${materials.length !== 1 ? 's' : ''}`}
            </p>
          </div>
          <button
            onClick={() => setShowPicker(true)}
            disabled={adding}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" /> Add Component
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {['#', 'Code', 'Component', 'Required Qty', 'Reserved Qty', 'Issued Qty', 'Balance', 'Available', 'Status', 'Actions'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left font-semibold text-gray-600 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {materials.length === 0 && !showBomFallback ? (
                <tr><td colSpan={10} className="px-4 py-10 text-center text-gray-400">No components yet. Click <strong>Add Component</strong> to pick from inventory.</td></tr>
              ) : showBomFallback ? (
                <>
                  <tr>
                    <td colSpan={10} className="px-4 py-2 bg-blue-50 border-b border-blue-100">
                      <p className="text-xs text-blue-600 font-medium">BOM items from the linked customer order — add components above to start tracking quantities.</p>
                    </td>
                  </tr>
                  {bomItems.map((b: any, i: number) => (
                    <tr key={b.id ?? i} className="border-b border-gray-50 hover:bg-gray-50/60 opacity-80">
                      <td className="px-3 py-2.5 text-gray-400">{i + 1}</td>
                      <td className="px-3 py-2.5 font-mono text-blue-600 text-[11px]">{b.item_code || '—'}</td>
                      <td className="px-3 py-2.5 font-medium text-gray-800">{b.item_name || '—'}</td>
                      <td className="px-3 py-2.5 text-center text-gray-700">{b.required_qty ?? b.qty_required ?? '—'}</td>
                      <td className="px-3 py-2.5 text-center text-gray-400">—</td>
                      <td className="px-3 py-2.5 text-center text-gray-400">—</td>
                      <td className="px-3 py-2.5 text-center text-gray-400">—</td>
                      <td className="px-3 py-2.5 text-center text-gray-700">{b.available_qty ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex text-[10px] font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-500">Pending</span>
                      </td>
                      <td className="px-3 py-2.5 text-gray-300 text-[10px]">—</td>
                    </tr>
                  ))}
                </>
              ) : materials.map((m: any, i: number) => {
                const e = getEdit(m)
                const isDirty = e.required_qty !== (m.required_qty ?? 0) || e.reserved_qty !== (m.reserved_qty ?? 0)
                const status = matRowStatus(m)
                return (
                  <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                    <td className="px-3 py-2.5 text-gray-400">{i + 1}</td>
                    <td className="px-3 py-2.5 font-mono text-blue-600 text-[11px]">{m.component_code || '—'}</td>
                    <td className="px-3 py-2.5 font-medium text-gray-800">{m.component_name}</td>
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.required_qty}
                        onChange={ev => patch(m.id, 'required_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.reserved_qty}
                        onChange={ev => patch(m.id, 'reserved_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    <td className="px-3 py-2.5 text-center text-gray-700">{m.issued_qty ?? 0}</td>
                    <td className="px-3 py-2.5 text-center text-gray-700">{(m.issued_qty ?? 0) - (m.consumed_qty ?? 0)}</td>
                    <td className="px-3 py-2.5 text-center text-gray-700">{m.available_qty ?? 0}</td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded ${matStatusColor(status)}`}>{status}</span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => saveRow(m)} disabled={saving[m.id] || !isDirty}
                          className="px-2 py-1 rounded text-[10px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors">
                          {saving[m.id] ? '...' : 'Save'}
                        </button>
                        <button onClick={() => deleteRow(m.id)} disabled={deleting[m.id]}
                          className="p-1 rounded text-red-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors">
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
      </div>
      {showPicker && (
        <ItemPickerModal
          onPick={addItem}
          onClose={() => setShowPicker(false)}
          alreadyAdded={materials.map((m: any) => m.component_code).filter(Boolean)}
        />
      )}
    </div>
  )
}

// ── Material Issue Tab — full CRUD ────────────────────────────────────────────
function MaterialIssueTab({ orderId, asmNumber }: { orderId: string; asmNumber: string }) {
  const { data, mutate } = useSWR(`/api/assembly/materials?assembly_order_id=${orderId}`, fetcher)
  const materials: any[] = data?.materials ?? []
  const [showPicker, setShowPicker] = React.useState(false)
  const [edits, setEdits] = React.useState<Record<string, { issued_qty: number; consumed_qty: number; returned_qty: number }>>({})
  const [saving, setSaving] = React.useState<Record<string, boolean>>({})
  const [deleting, setDeleting] = React.useState<Record<string, boolean>>({})
  const [adding, setAdding] = React.useState(false)
  const [msg, setMsg] = React.useState('')

  const inp = 'w-16 px-1.5 py-1 border border-gray-200 rounded text-xs text-center focus:outline-none focus:ring-1 focus:ring-blue-500'

  function getEdit(m: any) {
    return edits[m.id] ?? { issued_qty: m.issued_qty ?? 0, consumed_qty: m.consumed_qty ?? 0, returned_qty: m.returned_qty ?? 0 }
  }
  function patch(id: string, field: string, value: number) {
    setEdits(p => ({ ...p, [id]: { ...getEdit({ id, ...p[id] }), [field]: value } }))
  }

  async function saveRow(m: any) {
    const e = getEdit(m)
    setSaving(p => ({ ...p, [m.id]: true }))
    try {
      await fetch('/api/assembly/material-issue', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: m.id, issued_qty: e.issued_qty, consumed_qty: e.consumed_qty, returned_qty: e.returned_qty }),
      })
      setEdits(p => { const n = { ...p }; delete n[m.id]; return n })
      mutate()
    } finally { setSaving(p => ({ ...p, [m.id]: false })) }
  }

  async function deleteRow(id: string) {
    setDeleting(p => ({ ...p, [id]: true }))
    try {
      await fetch(`/api/assembly/material-issue?id=${id}`, { method: 'DELETE' })
      mutate()
    } finally { setDeleting(p => ({ ...p, [id]: false })) }
  }

  async function addItem(item: any) {
    setAdding(true)
    setShowPicker(false)
    try {
      await fetch('/api/assembly/material-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assembly_order_id: orderId,
          asm_number: asmNumber,
          lines: [{
            component_code:   item.item_code,
            component_name:   item.item_name,
            required_qty:     1,
            reserved_qty:     0,
            available_qty:    item.current_stock ?? 0,
            issue_qty:        0,
            uom:              item.uom ?? 'Nos',
            storage_location: item.store_location ?? '',
            line_status:      'Pending',
          }],
        }),
      })
      mutate()
      setMsg('Material line added.')
      setTimeout(() => setMsg(''), 2500)
    } finally { setAdding(false) }
  }

  return (
    <div className="space-y-3">
      {msg && <div className="px-4 py-2 rounded bg-green-50 border border-green-200 text-xs text-green-700 font-medium">{msg}</div>}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-800">Material Issue Log</h3>
            <p className="text-xs text-gray-400 mt-0.5">{materials.length} record{materials.length !== 1 ? 's' : ''}</p>
          </div>
          <button
            onClick={() => setShowPicker(true)}
            disabled={adding}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" /> Add Line
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {['Component', 'Code', 'Required', 'Issued', 'Consumed', 'Returned', 'UOM', 'Type', 'Date', 'Status', 'Actions'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left font-semibold text-gray-600 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {materials.length === 0 ? (
                <tr><td colSpan={11} className="px-4 py-10 text-center text-gray-400">No material issue records. Click <strong>Add Line</strong> to add from inventory.</td></tr>
              ) : materials.map((m: any) => {
                const e = getEdit(m)
                const isDirty = e.issued_qty !== (m.issued_qty ?? 0) || e.consumed_qty !== (m.consumed_qty ?? 0) || e.returned_qty !== (m.returned_qty ?? 0)
                const status = matRowStatus(m)
                return (
                  <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                    <td className="px-3 py-2.5 font-medium text-gray-800 max-w-[140px] truncate">{m.component_name}</td>
                    <td className="px-3 py-2.5 font-mono text-blue-600 text-[11px]">{m.component_code || '—'}</td>
                    <td className="px-3 py-2.5 text-center text-gray-700">{m.required_qty ?? 0}</td>
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.issued_qty}
                        onChange={ev => patch(m.id, 'issued_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.consumed_qty}
                        onChange={ev => patch(m.id, 'consumed_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.returned_qty}
                        onChange={ev => patch(m.id, 'returned_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    <td className="px-3 py-2.5 text-gray-500">{m.uom ?? 'Nos'}</td>
                    <td className="px-3 py-2.5">
                      <span className="text-[10px] px-2 py-0.5 rounded bg-gray-100 text-gray-600">{m.transaction_type ?? 'Issue'}</span>
                    </td>
                    <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">{m.issue_date ? fmt(m.issue_date) : '—'}</td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded ${matStatusColor(status)}`}>{status}</span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => saveRow(m)} disabled={saving[m.id] || !isDirty}
                          className="px-2 py-1 rounded text-[10px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors">
                          {saving[m.id] ? '...' : 'Save'}
                        </button>
                        <button onClick={() => deleteRow(m.id)} disabled={deleting[m.id]}
                          className="p-1 rounded text-red-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors">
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
      </div>
      {showPicker && (
        <ItemPickerModal
          onPick={addItem}
          onClose={() => setShowPicker(false)}
          alreadyAdded={materials.map((m: any) => m.component_code).filter(Boolean)}
        />
      )}
    </div>
  )
}

// ── Progress Tracking Tab — inline Start / Complete / Hold + qty editing ──────
function ProgressTrackingTab({ orderId, assemblyQty }: { orderId: string; assemblyQty: number }) {
  const swrKey = `/api/assembly/progress?assembly_order_id=${orderId}`
  const { data, mutate } = useSWR(swrKey, fetcher, { refreshInterval: 20000 })
  const operations: any[] = data?.operations ?? []
  const order: any = data?.order ?? null

  const [qtyEdits, setQtyEdits] = React.useState<Record<string, { completed_qty: number; rejected_qty: number; rework_qty: number; notes: string }>>({})
  const [saving, setSaving] = React.useState<string | null>(null)
  const [actioning, setActioning] = React.useState<string | null>(null)
  const [msg, setMsg] = React.useState('')

  function getQtyEdit(op: any) {
    return qtyEdits[op.id] ?? {
      completed_qty: op.completed_qty ?? 0,
      rejected_qty:  op.rejected_qty  ?? 0,
      rework_qty:    op.rework_qty    ?? 0,
      notes:         op.operation_notes ?? '',
    }
  }
  function patchQty(op: any, field: string, value: any) {
    setQtyEdits(p => ({ ...p, [op.id]: { ...getQtyEdit(op), [field]: value } }))
  }
  function isDirty(op: any) {
    const e = qtyEdits[op.id]
    if (!e) return false
    return e.completed_qty !== (op.completed_qty ?? 0) ||
           e.rejected_qty  !== (op.rejected_qty  ?? 0) ||
           e.rework_qty    !== (op.rework_qty    ?? 0) ||
           e.notes         !== (op.operation_notes ?? '')
  }

  async function saveQty(op: any) {
    const e = qtyEdits[op.id]
    if (!e) return
    setSaving(op.id)
    try {
      await fetch('/api/assembly/operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: op.id, completed_qty: e.completed_qty, rejected_qty: e.rejected_qty, rework_qty: e.rework_qty, operation_notes: e.notes }),
      })
      setQtyEdits(p => { const n = { ...p }; delete n[op.id]; return n })
      mutate()
      setMsg('Saved!')
    } finally {
      setSaving(null)
      setTimeout(() => setMsg(''), 2000)
    }
  }

  async function action(op: any, act: 'start' | 'complete' | 'hold') {
    setActioning(op.id)
    try {
      const now = new Date().toISOString()
      const fields: any = {}
      if (act === 'start')    { fields.status = 'In Progress'; fields.actual_start = now }
      if (act === 'complete') { fields.status = 'Completed';   fields.actual_end   = now; fields.completed_qty = assemblyQty }
      if (act === 'hold')     { fields.status = 'On Hold' }
      await fetch('/api/assembly/operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: op.id, ...fields }),
      })
      // If all ops complete, advance order status
      if (act === 'complete') {
        const remaining = operations.filter(o => o.id !== op.id && o.status !== 'Completed')
        if (remaining.length === 0) {
          await fetch('/api/assembly/progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assembly_order_id: orderId, action: 'mark_complete' }),
          })
        } else {
          await fetch('/api/assembly/progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assembly_order_id: orderId, action: 'start' }),
          })
        }
      }
      mutate()
      setMsg(act === 'start' ? 'Operation started!' : act === 'complete' ? 'Marked complete!' : 'Put on hold.')
    } finally {
      setActioning(null)
      setTimeout(() => setMsg(''), 3000)
    }
  }

  const totalOps   = operations.length
  const completed  = operations.filter(o => o.status === 'Completed').length
  const inProgress = operations.filter(o => o.status === 'In Progress').length
  const pending    = operations.filter(o => ['Pending', 'Not Started'].includes(o.status)).length
  const pct        = totalOps > 0 ? Math.round((completed / totalOps) * 100) : 0

  const inp = 'w-16 px-1.5 py-1 border border-gray-200 rounded text-xs text-center focus:outline-none focus:ring-1 focus:ring-blue-500'

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: 'Total Operations', value: totalOps,   color: 'text-gray-800' },
          { label: 'Completed',        value: completed,  color: 'text-green-600' },
          { label: 'In Progress',      value: inProgress, color: 'text-blue-600' },
          { label: 'Pending',          value: pending,    color: 'text-yellow-600' },
        ].map(s => (
          <div key={s.label} className="bg-white border border-gray-200 rounded-lg p-4">
            <p className="text-xs text-gray-500">{s.label}</p>
            <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Progress bar */}
      <div className="bg-white border border-gray-200 rounded-lg px-5 py-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-semibold text-gray-800">Overall Progress</span>
          <span className="text-sm font-bold text-blue-600">{pct}%</span>
        </div>
        <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
          <div className="h-full bg-blue-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
        </div>
        {order && <p className="text-xs text-gray-400 mt-1.5">Status: <span className="font-semibold text-gray-700">{order.status}</span></p>}
      </div>

      {/* Feedback */}
      {msg && (
        <div className="px-4 py-2 rounded bg-green-50 border border-green-200 text-xs text-green-700 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5" /> {msg}
        </div>
      )}

      {/* Operations table with inline actions */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-800">Operations</h3>
          <p className="text-xs text-gray-400 mt-0.5">Start, complete, or put operations on hold. Edit qty and notes directly.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {['Seq', 'Operation', 'Operator', 'Actual Start', 'Actual End', 'Done Qty', 'Rejected', 'Rework', 'Notes', 'Status', 'Actions'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left font-semibold text-gray-600 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {operations.length === 0 ? (
                <tr><td colSpan={11} className="px-4 py-10 text-center text-gray-400">No operations defined. Add them in the Assembly Operations tab.</td></tr>
              ) : operations.map((op: any, i: number) => {
                const e       = getQtyEdit(op)
                const dirty   = isDirty(op)
                const isSaving = saving === op.id
                const isAct   = actioning === op.id
                const isPending    = ['Pending', 'Not Started'].includes(op.status)
                const isInProgress = op.status === 'In Progress'
                const isCompleted  = op.status === 'Completed'
                return (
                  <tr key={op.id ?? i} className="border-b border-gray-50 hover:bg-gray-50/60">
                    <td className="px-3 py-2.5 font-bold text-blue-600">{String(op.seq_no ?? i + 1).padStart(2, '0')}</td>
                    <td className="px-3 py-2.5 font-medium text-gray-800 max-w-[160px]">{op.operation_name}</td>
                    <td className="px-3 py-2.5 text-gray-600">{op.operator_name || '—'}</td>
                    <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">
                      {op.actual_start ? new Date(op.actual_start).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">
                      {op.actual_end ? new Date(op.actual_end).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                    {/* Done Qty */}
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.completed_qty}
                        onChange={ev => patchQty(op, 'completed_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    {/* Rejected Qty */}
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.rejected_qty}
                        onChange={ev => patchQty(op, 'rejected_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    {/* Rework Qty */}
                    <td className="px-3 py-2">
                      <input type="number" min={0} value={e.rework_qty}
                        onChange={ev => patchQty(op, 'rework_qty', Number(ev.target.value))}
                        className={inp} />
                    </td>
                    {/* Notes */}
                    <td className="px-3 py-2">
                      <input type="text" value={e.notes}
                        onChange={ev => patchQty(op, 'notes', ev.target.value)}
                        placeholder="Notes..."
                        className="w-32 px-2 py-1 border border-gray-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-500" />
                    </td>
                    {/* Status */}
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded ${opStatusColor(op.status ?? 'Pending')}`}>
                        {op.status ?? 'Pending'}
                      </span>
                    </td>
                    {/* Actions */}
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1 flex-wrap">
                        {isPending && (
                          <button onClick={() => action(op, 'start')} disabled={isAct}
                            className="flex items-center gap-1 px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap">
                            <Play className="w-2.5 h-2.5" /> Start
                          </button>
                        )}
                        {isInProgress && (
                          <button onClick={() => action(op, 'complete')} disabled={isAct}
                            className="flex items-center gap-1 px-2 py-1 rounded bg-green-600 text-white text-[10px] font-semibold hover:bg-green-700 disabled:opacity-50 whitespace-nowrap">
                            <CheckCheck className="w-2.5 h-2.5" /> Done
                          </button>
                        )}
                        {isInProgress && (
                          <button onClick={() => action(op, 'hold')} disabled={isAct}
                            className="flex items-center gap-1 px-2 py-1 rounded bg-orange-500 text-white text-[10px] font-semibold hover:bg-orange-600 disabled:opacity-50 whitespace-nowrap">
                            <PauseCircle className="w-2.5 h-2.5" /> Hold
                          </button>
                        )}
                        {dirty && (
                          <button onClick={() => saveQty(op)} disabled={isSaving}
                            className="flex items-center gap-1 px-2 py-1 rounded bg-gray-700 text-white text-[10px] font-semibold hover:bg-gray-800 disabled:opacity-50 whitespace-nowrap">
                            {isSaving ? <RefreshCw className="w-2.5 h-2.5 animate-spin" /> : <CheckCircle2 className="w-2.5 h-2.5" />} Save
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────
interface Props {
  orderId: string
  onBack: () => void
}

export default function AssemblyOrderDetail({ orderId, onBack }: Props) {
  const router = useRouter()
  const [advancing, setAdvancing] = useState(false)

  async function advanceStatus(newStatus: string) {
    setAdvancing(true)
    try {
      await fetch('/api/assembly', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: orderId, status: newStatus }),
      })
      mutate()
    } finally {
      setAdvancing(false)
    }
  }

  const { data, error, isLoading, mutate } = useSWR(
    `/api/assembly/${orderId}`,
    fetcher,
    { refreshInterval: 30000 }
  )

  const order      = data?.order
  const operations = data?.operations ?? []
  const materials  = data?.materials  ?? []

  async function sendToTesting() {
    if (!order) return
    setAdvancing(true)
    try {
      const testRes = await fetch('/api/testing-qc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assembly_order_id: orderId,
          asm_number:        order.asm_number,
          customer_name:     order.customer_name,
          pump_model:        order.pump_model,
          component_name:    order.component_name,
          assembly_qty:      order.assembly_qty ?? 1,
          priority:          order.priority ?? 'Medium',
          delivery_date:     order.delivery_date,
          test_type:         'Hydro + Performance',
        }),
      })
      const testJson = await testRes.json()
      if (!testRes.ok) {
        alert(`Failed to create testing order: ${testJson.error}`)
        return
      }
      // Update assembly order status to "Sent To Testing"
      await fetch(`/api/assembly/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Sent To Testing' }),
      })
      mutate()
      router.push('/dashboard/testing-qc')
    } finally {
      setAdvancing(false)
    }
  }

  // ── Progress stats ──────────────────────────────────────────────────────────
  const opCompleted   = operations.filter((o: any) => o.status === 'Completed').length
  const opInProgress  = operations.filter((o: any) => o.status === 'In Progress').length
  const opPending     = operations.filter((o: any) => ['Pending', 'Not Started'].includes(o.status)).length
  const opNotStarted  = operations.filter((o: any) => o.status === 'Not Started' || o.status === 'Pending').length
  const opRejected    = 0
  const opRework      = 0
  const totalOps      = operations.length

  const progressPct = totalOps > 0 ? Math.round((opCompleted / totalOps) * 100) : (order?.progress_pct ?? 0)

  const donutData = [
    { name: 'Completed',   value: opCompleted,  color: '#22c55e' },
    { name: 'In Progress', value: opInProgress,  color: '#3b82f6' },
    { name: 'Pending',     value: opPending,     color: '#f59e0b' },
    { name: 'Not Started', value: 0,             color: '#d1d5db' },
  ].filter(d => d.value > 0)

  // Material issue summary
  const matFullyIssued   = materials.filter((m: any) => matRowStatus(m) === 'Issued').length
  const matPartialIssued = materials.filter((m: any) => matRowStatus(m) === 'Partial').length
  const matPending       = materials.filter((m: any) => matRowStatus(m) === 'Pending').length
  const matTotal         = materials.length
  const matPct           = matTotal > 0 ? Math.round(((matFullyIssued + matPartialIssued * 0.5) / matTotal) * 100) : 0

  const matDonutData = [
    { name: 'Fully Issued',    value: matFullyIssued,   color: '#22c55e' },
    { name: 'Partially Issued',value: matPartialIssued, color: '#3b82f6' },
    { name: 'Pending',         value: matPending,       color: '#e5e7eb' },
  ].filter(d => d.value > 0)

  const currentStep = order ? workflowStep(order.status) : 1

  // ── Sub-components list (from sub_components JSONB or material issues) ───────
  const rawSubComponents = order?.sub_components
  const subComponents: any[] = Array.isArray(rawSubComponents) && rawSubComponents.length > 0
    ? rawSubComponents
    : materials.map((m: any) => ({
        component_name: m.component_name,
        component_code: m.component_code,
        qty_required:   m.required_qty ?? 0,
        qty_reserved:   m.reserved_qty ?? 0,
        qty_issued:     m.issued_qty   ?? 0,
        balance:        (m.issued_qty ?? 0) - (m.consumed_qty ?? 0),
        status:         matRowStatus(m),
      }))

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    )
  }
  if (error || !order) {
    return (
      <div className="p-6 text-center text-red-600">
        Failed to load assembly order.{' '}
        <button className="underline" onClick={() => mutate()}>Retry</button>
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">

      {/* ── TOP HEADER ─────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <span className="text-gray-300">/</span>
            <h1 className="text-base font-semibold text-gray-800">Assembly Order Details</h1>
          </div>
          <div className="flex items-center gap-2">
            {/* Contextual next-step button based on current order status */}
            {order && ['Pending', 'Components Pending', 'Ready To Assemble'].includes(order.status) && (
              <Button
                size="sm"
                disabled={advancing}
                onClick={() => router.push(`/dashboard/assembly/material-issue/${order.id}`)}
                className="gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white"
              >
                <Send className="w-3.5 h-3.5" /> Issue Materials
              </Button>
            )}
            {order && order.status === 'Material Issued' && (
              <Button
                size="sm"
                disabled={advancing}
                onClick={() => router.push(`/dashboard/assembly/assembly-progress/${order.id}`)}
                className="gap-1.5 text-xs bg-green-600 hover:bg-green-700 text-white"
              >
                <Eye className="w-3.5 h-3.5" /> Start Assembly Progress
              </Button>
            )}
            {order && ['Assembly In Progress', 'In Progress'].includes(order.status) && (
              <Button
                size="sm"
                disabled={advancing}
                onClick={() => router.push(`/dashboard/assembly/assembly-progress/${order.id}`)}
                className="gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white"
              >
                <Eye className="w-3.5 h-3.5" /> View Progress
              </Button>
            )}
            {order && ['Assembly Completed', 'Assembly Complete'].includes(order.status) && (
              <Button
                size="sm"
                disabled={advancing}
                onClick={() => router.push(`/dashboard/assembly/assembly-completion/${order.id}`)}
                className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> View Completion
              </Button>
            )}
            {order && ['Assembly Completed', 'Assembly Complete', 'Sent To Testing'].includes(order.status) && (
              <Button
                size="sm"
                disabled={advancing || order.status === 'Sent To Testing'}
                onClick={sendToTesting}
                className="gap-1.5 text-xs bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-60"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                {order.status === 'Sent To Testing' ? 'Sent to Testing' : 'Send to Testing'}
              </Button>
            )}
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <FileText className="w-3.5 h-3.5" /> Documents
            </Button>
            <Button variant="outline" size="sm" className="px-2">
              <MoreHorizontal className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-1 gap-0">
        {/* ── MAIN CONTENT ───────────────────────────────────────────────────── */}
        <div className="flex-1 overflow-auto">

          {/* ── Order Header Card ───────────────────────────────────────────── */}
          <div className="bg-white border-b border-gray-200 px-6 py-5">
            <div className="grid grid-cols-5 gap-6">
              {/* Col 1 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Assembly Order No</p>
                  <p className="text-sm font-bold text-blue-600">{order.asm_number}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Customer</p>
                  <p className="text-sm font-semibold text-blue-600">{order.customer_name || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Customer Order</p>
                  <p className="text-sm font-semibold text-blue-600">{order.customer_order_no || order.order_number || '—'}</p>
                </div>
              </div>
              {/* Col 2 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Product / Pump Model</p>
                  <p className="text-sm font-semibold text-gray-800">{order.pump_model || order.component_name || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Quantity</p>
                  <p className="text-sm font-semibold text-gray-800">{order.assembly_qty ?? '—'} Nos</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">UOM</p>
                  <p className="text-sm text-gray-700">{order.uom || 'Nos'}</p>
                </div>
              </div>
              {/* Col 3 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Priority</p>
                  <span className={`inline-flex text-xs font-semibold px-2.5 py-0.5 rounded border ${priorityColor(order.priority ?? 'Medium')}`}>
                    {order.priority ?? 'Medium'}
                  </span>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Delivery Date</p>
                  <p className="text-sm text-gray-800">{fmt(order.delivery_date || order.planned_end_date)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Status</p>
                  <span className={`inline-flex text-xs font-semibold px-2.5 py-0.5 rounded ${statusColor(order.status)}`}>
                    {order.status}
                  </span>
                </div>
              </div>
              {/* Col 4 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Assigned Team</p>
                  <p className="text-sm font-semibold text-gray-800">{order.team_assigned || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Team Leader</p>
                  <p className="text-sm text-gray-800">{order.assigned_to || '���'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Start Date &amp; Time</p>
                  <p className="text-sm text-gray-800">{fmtDT(order.actual_start_date || order.planned_start_date)}</p>
                </div>
              </div>
              {/* Col 5 — pump image placeholder */}
              <div className="flex items-center justify-center">
                <div className="w-28 h-24 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/image-yMWeWluMwZZwwz1rLx3HMSiWWD2sLW.png"
                    alt="Pump model"
                    className="w-full h-full object-contain rounded-lg opacity-30"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* ── Tabs ────────────────────────────────────────────────────────── */}
          <div className="bg-white border-b border-gray-200 px-6">
            <Tabs defaultValue="overview">
              <TabsList className="bg-transparent p-0 h-auto gap-0 border-b-0">
                {[
                  { value: 'overview',     label: 'Overview' },
                  { value: 'checklist',    label: 'Component Checklist' },
                  { value: 'material',     label: 'Material Issue' },
                  { value: 'operations',   label: 'Assembly Operations' },
                  { value: 'progress',     label: 'Progress Tracking' },
                  { value: 'documents',    label: 'Documents' },
                  { value: 'remarks',      label: 'Remarks' },
                  { value: 'history',      label: 'History' },
                ].map(t => (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-blue-600 data-[state=active]:text-blue-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none text-xs font-medium text-gray-500 px-4 py-3 hover:text-gray-700"
                  >
                    {t.label}
                  </TabsTrigger>
                ))}
              </TabsList>

              {/* ── OVERVIEW TAB ─────────────────────────────────────────────── */}
              <TabsContent value="overview" className="p-0 mt-0">
                <div className="p-6 space-y-6">

                  {/* Row 1: Component Checklist + Assembly Operations */}
                  <div className="grid grid-cols-2 gap-6">

                    {/* Component Checklist */}
                    <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                      <div className="px-4 py-3 border-b border-gray-100">
                        <h3 className="text-sm font-semibold text-gray-800">Component Checklist</h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-gray-50 border-b border-gray-100">
                              <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Component</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Required Qty</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Reserved Qty</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Issued Qty</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Balance</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {subComponents.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-3 py-6 text-center text-gray-400">No components found</td>
                              </tr>
                            ) : (
                              subComponents.slice(0, 10).map((c: any, i: number) => {
                                const st = c.status ?? matRowStatus(c)
                                return (
                                  <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                                    <td className="px-3 py-2.5 text-gray-800 font-medium">{c.component_name}</td>
                                    <td className="px-3 py-2.5 text-center text-gray-700">{c.qty_required ?? c.required_qty ?? 0}</td>
                                    <td className="px-3 py-2.5 text-center text-gray-700">{c.qty_reserved ?? c.reserved_qty ?? 0}</td>
                                    <td className="px-3 py-2.5 text-center text-gray-700">{c.qty_issued ?? c.issued_qty ?? 0}</td>
                                    <td className="px-3 py-2.5 text-center text-gray-700">{c.balance ?? c.balance_qty ?? 0}</td>
                                    <td className="px-3 py-2.5 text-center">
                                      <span className={`inline-flex text-xs font-semibold px-2 py-0.5 rounded ${matStatusColor(st)}`}>{st}</span>
                                    </td>
                                  </tr>
                                )
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                      {subComponents.length > 10 && (
                        <div className="px-4 py-2.5 border-t border-gray-100">
                          <button className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                            View full component list <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Assembly Operations */}
                    <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                      <div className="px-4 py-3 border-b border-gray-100">
                        <h3 className="text-sm font-semibold text-gray-800">Assembly Operations</h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-gray-50 border-b border-gray-100">
                              <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Op No</th>
                              <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Operation Name</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Work Centre</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Operator</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Start Time</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">End Time</th>
                              <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {operations.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="px-3 py-6 text-center text-gray-400">No operations found</td>
                              </tr>
                            ) : (
                              operations.map((op: any, i: number) => (
                                <tr key={op.id ?? i} className="border-b border-gray-50 hover:bg-gray-50">
                                  <td className="px-3 py-2.5 text-blue-600 font-semibold">{String(op.seq_no ?? i + 1).padStart(2, '0')}</td>
                                  <td className="px-3 py-2.5 text-gray-800">{op.operation_name}</td>
                                  <td className="px-3 py-2.5 text-center text-gray-600">{op.work_centre || '—'}</td>
                                  <td className="px-3 py-2.5 text-center text-gray-600">{op.operator_name || '—'}</td>
                                  <td className="px-3 py-2.5 text-center text-gray-500">
                                    {op.actual_start ? new Date(op.actual_start).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                                  </td>
                                  <td className="px-3 py-2.5 text-center text-gray-500">
                                    {op.actual_end ? new Date(op.actual_end).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    <span className={`inline-flex text-xs font-semibold px-2 py-0.5 rounded ${opStatusColor(op.status)}`}>{op.status}</span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                      {operations.length > 0 && (
                        <div className="px-4 py-2.5 border-t border-gray-100">
                          <button className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                            View routing &amp; operations <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Row 2: Material Issue Summary + Operator & Team + Notes + Attachments */}
                  <div className="grid grid-cols-4 gap-6">

                    {/* Material Issue Summary */}
                    <div className="bg-white border border-gray-200 rounded-lg p-4">
                      <h3 className="text-sm font-semibold text-gray-800 mb-3">Material Issue Summary</h3>
                      <div className="flex items-center gap-4">
                        <div className="relative w-20 h-20 flex-shrink-0">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={matDonutData.length ? matDonutData : [{ name: 'empty', value: 1, color: '#e5e7eb' }]}
                                cx="50%" cy="50%" innerRadius={26} outerRadius={36}
                                dataKey="value" strokeWidth={0}
                              >
                                {(matDonutData.length ? matDonutData : [{ color: '#e5e7eb' }]).map((entry: any, index: number) => (
                                  <Cell key={index} fill={entry.color} />
                                ))}
                              </Pie>
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className="text-sm font-bold text-gray-800">{matPct}%</span>
                            <span className="text-[9px] text-gray-500">Issued</span>
                          </div>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0" />
                            <span className="text-gray-600">Fully Issued</span>
                            <span className="ml-auto font-semibold text-gray-800">{matFullyIssued} items</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-blue-500 flex-shrink-0" />
                            <span className="text-gray-600">Partially Issued</span>
                            <span className="ml-auto font-semibold text-gray-800">{matPartialIssued} items</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-gray-300 flex-shrink-0" />
                            <span className="text-gray-600">Pending</span>
                            <span className="ml-auto font-semibold text-gray-800">{matPending} items</span>
                          </div>
                        </div>
                      </div>
                      <button className="mt-3 text-xs text-blue-600 hover:underline flex items-center gap-1">
                        View Material Issue <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Operator & Team */}
                    <div className="bg-white border border-gray-200 rounded-lg p-4">
                      <h3 className="text-sm font-semibold text-gray-800 mb-3">Operator &amp; Team</h3>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-gray-500">Team Leader</span>
                          <span className="font-semibold text-gray-800">{order.assigned_to || '—'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Operators</span>
                          <span className="font-semibold text-gray-800 text-right max-w-[130px]">
                            {operations.filter((o: any) => o.operator_name).map((o: any) => o.operator_name).filter((v: string, i: number, a: string[]) => a.indexOf(v) === i).join(', ') || '—'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Total Man Hours</span>
                          <span className="font-semibold text-gray-800">—</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Shift</span>
                          <span className="font-semibold text-gray-800">General Shift (Day)</span>
                        </div>
                      </div>
                    </div>

                    {/* Notes & Remarks */}
                    <div className="bg-white border border-gray-200 rounded-lg p-4">
                      <h3 className="text-sm font-semibold text-gray-800 mb-3">Notes &amp; Remarks</h3>
                      {order.remarks ? (
                        <p className="text-xs text-gray-700 leading-relaxed">{order.remarks}</p>
                      ) : (
                        <p className="text-xs text-gray-400 italic">No remarks added yet.</p>
                      )}
                      <button className="mt-3 text-xs text-blue-600 hover:underline flex items-center gap-1">
                        View all remarks <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Attachments */}
                    <div className="bg-white border border-gray-200 rounded-lg p-4">
                      <h3 className="text-sm font-semibold text-gray-800 mb-3">Attachments</h3>
                      <div className="space-y-2">
                        {[
                          { name: 'Assembly Drawing SP-50.pdf', size: '2.4 MB' },
                          { name: 'Torque Specification Sheet.pdf', size: '1.8 MB' },
                          { name: 'Motor Datasheet.pdf', size: '2.0 MB' },
                          { name: 'Seal Installation Guide.pdf', size: '1.6 MB' },
                        ].map((f, i) => (
                          <div key={i} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <FileText className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />
                              <span className="text-xs text-gray-700 truncate">{f.name}</span>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-[10px] text-gray-400">{f.size}</span>
                              <button className="text-gray-400 hover:text-gray-600">
                                <Download className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <button className="mt-3 text-xs text-blue-600 hover:underline flex items-center gap-1">
                        View all documents <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Workflow Stepper */}
                  <div className="bg-white border border-gray-200 rounded-lg px-6 py-4">
                    <div className="flex items-center justify-between">
                      {WORKFLOW_STEPS.map((step, i) => {
                        const done    = step.num < currentStep
                        const active  = step.num === currentStep
                        const pending = step.num > currentStep
                        return (
                          <React.Fragment key={step.num}>
                            <div className="flex flex-col items-center gap-1.5 min-w-0">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 flex-shrink-0 ${
                                done    ? 'bg-green-500 border-green-500' :
                                active  ? 'bg-white border-blue-500' :
                                          'bg-white border-gray-300'
                              }`}>
                                {done ? (
                                  <CheckCircle2 className="w-4 h-4 text-white" />
                                ) : (
                                  <span className={`text-xs font-bold ${active ? 'text-blue-500' : 'text-gray-400'}`}>{step.num}</span>
                                )}
                              </div>
                              <span className={`text-[10px] font-medium text-center leading-tight ${
                                done    ? 'text-green-600' :
                                active  ? 'text-blue-600' :
                                          'text-gray-400'
                              }`}>{step.label}</span>
                            </div>
                            {i < WORKFLOW_STEPS.length - 1 && (
                              <div className={`flex-1 h-0.5 mb-5 mx-1 ${done ? 'bg-green-400' : 'bg-gray-200'}`} />
                            )}
                          </React.Fragment>
                        )
                      })}
                    </div>
                  </div>

                </div>
              </TabsContent>

              {/* ── COMPONENT CHECKLIST TAB ─────────────────────────────────── */}
              <TabsContent value="checklist" className="p-6">
                <ChecklistTab orderId={orderId} asmNumber={order?.asm_number ?? ''} customerOrderId={order?.order_id ?? ''} />
              </TabsContent>

              {/* ── MATERIAL ISSUE TAB ──────────────────────────────────────── */}
              <TabsContent value="material" className="p-6">
                <MaterialIssueTab orderId={orderId} asmNumber={order?.asm_number ?? ''} />
              </TabsContent>

              {/* ── ASSEMBLY OPERATIONS TAB ───��─────────────────────────────── */}
              <TabsContent value="operations" className="p-6">
                <AssemblyOperationsTab
                  operations={operations}
                  orderId={orderId}
                  asmNumber={order?.asm_number ?? ''}
                  onSaved={mutate}
                  opStatusColor={opStatusColor}
                  fmt={fmt}
                />
              </TabsContent>

              {/* ── PROGRESS TRACKING TAB ────────────────────────────────────── */}
              <TabsContent value="progress" className="p-6">
                <ProgressTrackingTab orderId={orderId} assemblyQty={order?.assembly_qty ?? 1} />
              </TabsContent>

              {/* ── DOCUMENTS TAB ───────────────────────────────────────────── */}
              <TabsContent value="documents" className="p-6">
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <h3 className="text-sm font-semibold text-gray-800 mb-4">Assembly Documents</h3>
                  <div className="space-y-3">
                    {[
                      { name: 'Assembly Drawing SP-50.pdf', size: '2.4 MB', type: 'Drawing' },
                      { name: 'Torque Specification Sheet.pdf', size: '1.8 MB', type: 'Spec' },
                      { name: 'Motor Datasheet.pdf', size: '2.0 MB', type: 'Datasheet' },
                      { name: 'Seal Installation Guide.pdf', size: '1.6 MB', type: 'Guide' },
                    ].map((f, i) => (
                      <div key={i} className="flex items-center justify-between p-3 border border-gray-100 rounded-lg hover:bg-gray-50">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-red-100 rounded flex items-center justify-center">
                            <FileText className="w-4 h-4 text-red-500" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-gray-800">{f.name}</p>
                            <p className="text-xs text-gray-400">{f.size} · {f.type}</p>
                          </div>
                        </div>
                        <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                          <Download className="w-3.5 h-3.5" /> Download
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </TabsContent>

              {/* ── REMARKS TAB ─────────────────────────────────────────────── */}
              <TabsContent value="remarks" className="p-6">
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <h3 className="text-sm font-semibold text-gray-800 mb-4">Remarks &amp; Notes</h3>
                  {order.remarks ? (
                    <div className="p-4 bg-gray-50 rounded-lg text-sm text-gray-700 leading-relaxed mb-4">
                      {order.remarks}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400 italic mb-4">No remarks added yet.</p>
                  )}
                  <div className="border border-gray-200 rounded-lg p-3">
                    <textarea
                      className="w-full text-sm text-gray-700 resize-none outline-none bg-transparent placeholder:text-gray-400"
                      rows={3}
                      placeholder="Add a remark..."
                    />
                    <div className="flex justify-end mt-2">
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white text-xs gap-1.5">
                        <MessageSquarePlus className="w-3.5 h-3.5" /> Add Remark
                      </Button>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* ── HISTORY TAB ─────────────────────────────────────────────── */}
              <TabsContent value="history" className="p-6">
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <h3 className="text-sm font-semibold text-gray-800 mb-4">Activity History</h3>
                  <div className="space-y-4">
                    {[
                      { time: fmtDT(order.actual_start_date || order.planned_start_date), action: 'Assembly order created', by: order.assigned_to || 'System' },
                      { time: fmtDT(order.updated_at), action: `Status updated to: ${order.status}`, by: order.assigned_to || 'System' },
                    ].map((h, i) => (
                      <div key={i} className="flex gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 flex-shrink-0" />
                        <div>
                          <p className="text-sm text-gray-800">{h.action}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{h.time} · by {h.by}</p>
                        </div>
                      </div>
                    ))}
                    {operations.map((op: any, i: number) => op.actual_start && (
                      <div key={`op-${i}`} className="flex gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-green-500 mt-1.5 flex-shrink-0" />
                        <div>
                          <p className="text-sm text-gray-800">Operation &apos;{op.operation_name}&apos; {op.status === 'Completed' ? 'completed' : 'started'}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{fmtDT(op.actual_start)} · by {op.operator_name || 'Operator'}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </TabsContent>

            </Tabs>
          </div>

        </div>

        {/* ── RIGHT PANEL ────────────────────────────────────────────────────── */}
        <div className="w-72 flex-shrink-0 bg-white border-l border-gray-200 overflow-y-auto">
          <div className="p-5 space-y-6">

            {/* Assembly Progress */}
            <div>
              <h3 className="text-sm font-semibold text-gray-800 mb-4">Assembly Progress</h3>
              <div className="flex items-center justify-center mb-4">
                <div className="relative w-32 h-32">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: 'done', value: progressPct, color: '#22c55e' },
                          { name: 'rest', value: 100 - progressPct, color: '#e5e7eb' },
                        ]}
                        cx="50%" cy="50%" innerRadius={44} outerRadius={56}
                        startAngle={90} endAngle={-270}
                        dataKey="value" strokeWidth={0}
                      >
                        <Cell fill="#22c55e" />
                        <Cell fill="#e5e7eb" />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-xl font-bold text-gray-800">{progressPct}%</span>
                    <span className="text-[10px] text-gray-500">Completed</span>
                  </div>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                {[
                  { label: 'Completed',   value: opCompleted,  color: 'bg-green-500', suffix: `(${opCompleted} Nos)` },
                  { label: 'In Progress', value: opInProgress,  color: 'bg-blue-500',  suffix: `(${opInProgress} Nos)` },
                  { label: 'Pending',     value: opPending,     color: 'bg-yellow-400',suffix: `(${opPending} Nos)` },
                  { label: 'Not Started', value: 0,             color: 'bg-gray-300',  suffix: '(0 Nos)' },
                ].map(row => (
                  <div key={row.label} className="flex items-center gap-2">
                    <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${row.color}`} />
                    <span className="text-gray-600 flex-1">{row.label}</span>
                    <span className="font-semibold text-gray-700">{row.suffix}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t border-gray-100 space-y-2.5 text-xs">
                {[
                  { label: 'Completed Qty',   icon: <CheckCircle2 className="w-4 h-4 text-green-500" />, value: `${order.completed_qty ?? 0} Nos` },
                  { label: 'In Progress Qty', icon: <Clock className="w-4 h-4 text-blue-500" />,        value: `${opInProgress} Nos` },
                  { label: 'Pending Qty',     icon: <AlertCircle className="w-4 h-4 text-yellow-500" />,value: `${opPending} Nos` },
                  { label: 'Rejected Qty',    icon: <XCircle className="w-4 h-4 text-red-500" />,       value: `${order.rejected_qty ?? 0} Nos` },
                  { label: 'Rework Qty',      icon: <RefreshCw className="w-4 h-4 text-orange-500" />,  value: '0 Nos' },
                ].map(row => (
                  <div key={row.label} className="flex items-center gap-2">
                    {row.icon}
                    <span className="text-gray-600 flex-1">{row.label}</span>
                    <span className="font-semibold text-gray-800">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Timeline */}
            <div className="border-t border-gray-100 pt-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-3">Timeline</h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-500">Assembly Started</span>
                  <span className="font-semibold text-gray-700">{fmt(order.actual_start_date || order.planned_start_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Elapsed Time</span>
                  <span className="font-semibold text-gray-700">{elapsed(order.actual_start_date || order.planned_start_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Estimated Completion</span>
                  <span className="font-semibold text-gray-700">{fmt(order.planned_end_date || order.delivery_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Time Remaining</span>
                  <span className="font-semibold text-orange-600">
                    {(order.planned_end_date || order.delivery_date)
                      ? (() => {
                          const ms = new Date(order.planned_end_date || order.delivery_date).getTime() - Date.now()
                          if (ms < 0) return 'Overdue'
                          const d = Math.floor(ms / 86400000)
                          const h = Math.floor((ms % 86400000) / 3600000)
                          const m = Math.floor((ms % 3600000) / 60000)
                          return `${d}d ${h}h ${m}m`
                        })()
                      : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="border-t border-gray-100 pt-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-3">Quick Actions</h3>
              <div className="space-y-2">
                <Button variant="outline" size="sm" className="w-full justify-start gap-2 text-xs border-orange-200 text-orange-700 hover:bg-orange-50">
                  <PauseCircle className="w-4 h-4" /> Hold Assembly
                </Button>
                <Button variant="outline" size="sm" className="w-full justify-start gap-2 text-xs">
                  <MessageSquarePlus className="w-4 h-4" /> Add Remark
                </Button>
                <Button variant="outline" size="sm" className="w-full justify-start gap-2 text-xs">
                  <Paperclip className="w-4 h-4" /> Attach Document
                </Button>
              </div>
              <Button
                className="w-full mt-3 bg-green-600 hover:bg-green-700 text-white text-sm gap-2"
                size="sm"
              >
                <Send className="w-4 h-4" /> Send to Testing
              </Button>
            </div>

          </div>
        </div>

      </div>
    </div>
  )
}
