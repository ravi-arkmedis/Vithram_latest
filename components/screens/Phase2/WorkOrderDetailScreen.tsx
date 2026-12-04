'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  ArrowLeft, Pencil, Save, X, RefreshCw, Download,
  Loader2, AlertCircle, CheckCircle2, FileArchive,
} from 'lucide-react'
import { downloadElementAsPdf } from '@/lib/download-pdf'

const fetcher = (url: string) => fetch(url).then(r => r.json())

const STATUS_COLORS: Record<string, string> = {
  Draft: 'bg-gray-100 text-gray-600',
  Planned: 'bg-blue-100 text-blue-700',
  'Ready For Release': 'bg-cyan-100 text-cyan-700',
  Released: 'bg-indigo-100 text-indigo-700',
  'In Process': 'bg-orange-100 text-orange-700',
  'QC Inspection': 'bg-purple-100 text-purple-700',
  Completed: 'bg-green-100 text-green-700',
  Closed: 'bg-slate-100 text-slate-600',
  'On Hold': 'bg-yellow-100 text-yellow-700',
  Cancelled: 'bg-red-100 text-red-700',
  Rejected: 'bg-rose-100 text-rose-700',
}

const STATUS_OPTIONS = ['Draft', 'Planned', 'Released', 'In Process', 'Completed', 'Closed', 'On Hold', 'Cancelled']
const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Critical']

function fmtDate(d?: string | null) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return d
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] text-gray-500 mb-0.5">{label}</div>
      <div className="text-sm text-gray-800 font-medium">{children}</div>
    </div>
  )
}

function EditInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full border border-gray-200 rounded px-2.5 py-1.5 text-sm text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 ${props.className ?? ''}`}
    />
  )
}

function EditSelect({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }) {
  return (
    <select
      {...props}
      className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-sm text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
    >
      {children}
    </select>
  )
}

export function WorkOrderDetailScreen({ id }: { id: string }) {
  const router = useRouter()
  const printRef = useRef<HTMLDivElement>(null)

  const { data, error, isLoading, mutate } = useSWR<{ workOrder: any }>(
    `/api/work-orders/${id}`,
    fetcher,
  )
  const wo = data?.workOrder

  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Editable local form state, seeded from the fetched work order
  const [form, setForm] = useState<any>(null)
  useEffect(() => {
    if (wo && !form) setForm(wo)
  }, [wo, form])

  function field(key: string, value: any) {
    setForm((f: any) => ({ ...f, [key]: value }))
  }

  async function handleSave(nextStatus?: string) {
    if (!form) return
    setSaving(true)
    setMsg(null)
    try {
      const body = {
        id,
        status: nextStatus ?? form.status,
        priority: form.priority,
        component_code: form.component_code,
        component_name: form.component_name,
        component_category: form.component_category,
        drawing_no: form.drawing_no,
        revision_no: form.revision_no,
        uom: form.uom,
        make_buy: form.make_buy,
        qc_required: form.qc_required,
        qc_status: form.qc_status,
        required_qty: Number(form.required_qty) || 0,
        available_qty: Number(form.available_qty) || 0,
        shortage_qty: Number(form.shortage_qty) || 0,
        work_order_qty: Number(form.work_order_qty) || 0,
        completed_qty: Number(form.completed_qty) || 0,
        rejected_qty: Number(form.rejected_qty) || 0,
        planned_start_date: form.planned_start_date || null,
        target_completion_date: form.target_completion_date || null,
        notes: form.notes || null,
      }
      const res = await fetch('/api/work-orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setMsg({ type: 'success', text: nextStatus === 'Draft' ? 'Saved as draft.' : 'Work order saved.' })
      setEditing(false)
      mutate()
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message ?? 'Failed to save work order.' })
    } finally {
      setSaving(false)
    }
  }

  async function handleRetrieve() {
    setMsg(null)
    await mutate()
    setMsg({ type: 'success', text: 'Latest data retrieved.' })
    setTimeout(() => setMsg(null), 2000)
  }

  async function handleDownloadPdf() {
    if (!printRef.current || !wo) return
    setDownloading(true)
    try {
      await downloadElementAsPdf(printRef.current, `${wo.wo_number || 'work-order'}.pdf`)
    } finally {
      setDownloading(false)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-sm text-gray-400">
        <RefreshCw size={18} className="animate-spin mr-2" />
        Loading work order...
      </div>
    )
  }

  if (error || !wo) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-3 text-sm text-gray-500">
        <AlertCircle size={24} className="text-red-400" />
        Work order not found.
        <Link href="/dashboard/work-orders" className="text-blue-600 hover:underline">
          Back to Work Orders
        </Link>
      </div>
    )
  }

  const operations: any[] = Array.isArray(wo.operations) ? wo.operations : []
  const balanceQty = (form?.work_order_qty ?? wo.work_order_qty ?? 0) - (form?.completed_qty ?? wo.completed_qty ?? 0) - (form?.rejected_qty ?? wo.rejected_qty ?? 0)

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 sticky top-0 z-10">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/work-orders"
              className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 transition-colors"
            >
              <ArrowLeft size={14} />
              Back
            </Link>
            <div className="h-5 w-px bg-gray-200" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-gray-900">{wo.wo_number || '—'}</h1>
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[wo.status] ?? 'bg-gray-100 text-gray-600'}`}>
                  {wo.status}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {wo.component_name || '—'} &middot; WO Date: {fmtDate(wo.wo_date)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleRetrieve}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-xs text-gray-700 bg-white hover:bg-gray-50 transition-colors font-medium"
            >
              <RefreshCw size={13} />
              Retrieve
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-xs text-gray-700 bg-white hover:bg-gray-50 transition-colors font-medium disabled:opacity-60"
            >
              {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              Download PDF
            </button>
            {!editing ? (
              <button
                onClick={() => setEditing(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                <Pencil size={13} />
                Edit
              </button>
            ) : (
              <>
                <button
                  onClick={() => { setForm(wo); setEditing(false); setMsg(null) }}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-xs text-gray-700 bg-white hover:bg-gray-50 transition-colors font-medium"
                >
                  <X size={13} />
                  Cancel
                </button>
                <button
                  onClick={() => handleSave('Draft')}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-xs text-gray-700 bg-white hover:bg-gray-50 transition-colors font-medium disabled:opacity-60"
                >
                  <FileArchive size={13} />
                  Save as Draft
                </button>
                <button
                  onClick={() => handleSave()}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-green-600 text-white hover:bg-green-700 transition-colors disabled:opacity-60"
                >
                  {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  Save
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {msg && (
        <div className={`mx-6 mt-3 flex items-center gap-2 text-xs rounded-lg px-4 py-2 border ${msg.type === 'success'
            ? 'bg-green-50 text-green-700 border-green-200'
            : 'bg-red-50 text-red-700 border-red-200'
          }`}>
          {msg.type === 'success' ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
          {msg.text}
        </div>
      )}

      {/* Printable content */}
      <div className="p-6">
        <div ref={printRef} className="bg-white rounded-lg border border-gray-200 p-6 space-y-5">
          {/* Print header */}
          <div className="flex items-center justify-between border-b border-gray-200 pb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Work Order — {wo.wo_number}</h2>
              <p className="text-xs text-gray-500 mt-0.5">WO Date: {fmtDate(wo.wo_date)}</p>
            </div>
            <span className={`inline-flex items-center px-3 py-1 rounded text-xs font-semibold ${STATUS_COLORS[wo.status] ?? 'bg-gray-100 text-gray-600'}`}>
              {wo.status}
            </span>
          </div>

          {/* Work Order Information */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Work Order Information</div>
            <div className="grid grid-cols-4 gap-4">
              <Row label="WO Number">{wo.wo_number || '—'}</Row>
              <Row label="WO Date">{fmtDate(wo.wo_date)}</Row>
              <Row label="Status">
                {editing ? (
                  <EditSelect value={form.status} onChange={e => field('status', e.target.value)}>
                    {STATUS_OPTIONS.map(s => <option key={s}>{s}</option>)}
                  </EditSelect>
                ) : wo.status}
              </Row>
              <Row label="Priority">
                {editing ? (
                  <EditSelect value={form.priority} onChange={e => field('priority', e.target.value)}>
                    {PRIORITY_OPTIONS.map(p => <option key={p}>{p}</option>)}
                  </EditSelect>
                ) : wo.priority}
              </Row>
            </div>
          </div>

          {/* Source Information */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Source Information</div>
            <div className="grid grid-cols-4 gap-4">
              <Row label="Source Type">{wo.source_type || '—'}</Row>
              <Row label="Customer Order No.">{wo.customer_order_no || '—'}</Row>
              <Row label="Customer Name">{wo.customer_name || '—'}</Row>
              <Row label="BOM Line No.">{wo.bom_line_no || '—'}</Row>
              {wo.creation_reason ? (
                <div className="col-span-4">
                  <Row label="Reason for Creating Work Order">{wo.creation_reason}</Row>
                </div>
              ) : null}
            </div>
          </div>

          {/* Component Information */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Component Information</div>
            <div className="grid grid-cols-4 gap-4">
              <Row label="Component Code">
                {editing ? <EditInput value={form.component_code ?? ''} onChange={e => field('component_code', e.target.value)} /> : (wo.component_code || '—')}
              </Row>
              <Row label="Component Name">
                {editing ? <EditInput value={form.component_name ?? ''} onChange={e => field('component_name', e.target.value)} /> : (wo.component_name || '—')}
              </Row>
              <Row label="Category">
                {editing ? <EditInput value={form.component_category ?? ''} onChange={e => field('component_category', e.target.value)} /> : (wo.component_category || '—')}
              </Row>
              <Row label="UOM">
                {editing ? <EditInput value={form.uom ?? ''} onChange={e => field('uom', e.target.value)} /> : (wo.uom || '—')}
              </Row>
              <Row label="Drawing No.">
                {editing ? <EditInput value={form.drawing_no ?? ''} onChange={e => field('drawing_no', e.target.value)} /> : (wo.drawing_no || '—')}
              </Row>
              <Row label="Revision No.">
                {editing ? <EditInput value={form.revision_no ?? ''} onChange={e => field('revision_no', e.target.value)} /> : (wo.revision_no || '—')}
              </Row>
              <Row label="Make / Buy">{wo.make_buy || '—'}</Row>
              <Row label="QC Status">
                {editing ? <EditInput value={form.qc_status ?? ''} onChange={e => field('qc_status', e.target.value)} /> : (wo.qc_status || '—')}
              </Row>
            </div>
          </div>

          {/* Quantity Information */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Quantity Information</div>
            <div className="grid grid-cols-4 gap-4">
              <Row label="Required Qty">
                {editing ? <EditInput type="number" value={form.required_qty ?? 0} onChange={e => field('required_qty', e.target.value)} /> : `${wo.required_qty ?? 0} ${wo.uom ?? ''}`}
              </Row>
              <Row label="Work Order Qty">
                {editing ? <EditInput type="number" value={form.work_order_qty ?? 0} onChange={e => field('work_order_qty', e.target.value)} /> : `${wo.work_order_qty ?? 0} ${wo.uom ?? ''}`}
              </Row>
              <Row label="Completed Qty">
                {editing ? <EditInput type="number" value={form.completed_qty ?? 0} onChange={e => field('completed_qty', e.target.value)} /> : `${wo.completed_qty ?? 0} ${wo.uom ?? ''}`}
              </Row>
              <Row label="Rejected Qty">
                {editing ? <EditInput type="number" value={form.rejected_qty ?? 0} onChange={e => field('rejected_qty', e.target.value)} /> : `${wo.rejected_qty ?? 0} ${wo.uom ?? ''}`}
              </Row>
            </div>
            <div className="mt-2">
              <Row label="Balance Qty">
                <span className={balanceQty > 0 ? 'text-orange-600' : 'text-gray-600'}>
                  {balanceQty} {wo.uom ?? ''}
                </span>
              </Row>
            </div>
          </div>

          {/* Routing Information */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Routing Information</div>
            <div className="grid grid-cols-4 gap-4">
              <Row label="Routing Code">{wo.routing_code || '—'}</Row>
              <Row label="Routing Name">{wo.routing_name || '—'}</Row>
              <Row label="Revision">{wo.routing_revision || '—'}</Row>
              <Row label="Total Operations">{wo.total_operations ?? 0}</Row>
            </div>
          </div>

          {/* Planning Details */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Planning Details</div>
            <div className="grid grid-cols-4 gap-4">
              <Row label="Planned Start Date">
                {editing ? <EditInput type="date" value={form.planned_start_date ?? ''} onChange={e => field('planned_start_date', e.target.value)} /> : fmtDate(wo.planned_start_date)}
              </Row>
              <Row label="Target Completion Date">
                {editing ? <EditInput type="date" value={form.target_completion_date ?? ''} onChange={e => field('target_completion_date', e.target.value)} /> : fmtDate(wo.target_completion_date)}
              </Row>
              <Row label="Estimated Hours">{Number(wo.estimated_hours ?? 0).toFixed(2)} Hrs</Row>
            </div>
          </div>

          {/* Vendor / Supplier */}
          {(wo.party_name || wo.party_code) && (
            <div>
              <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Vendor / Supplier</div>
              <div className="grid grid-cols-4 gap-4">
                <Row label="Name">{wo.party_name || '—'}</Row>
                <Row label="Code">{wo.party_code || '—'}</Row>
                <Row label="Type">{wo.party_type === 'vendor' ? 'Vendor' : wo.party_type === 'supplier' ? 'Supplier' : '—'}</Row>
                <Row label="Contact">{wo.party_contact_person || '—'}</Row>
              </div>
            </div>
          )}

          {/* Routing Operations */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Routing Operations</div>
            {operations.length === 0 ? (
              <div className="text-xs text-gray-400 py-6 text-center border border-dashed border-gray-200 rounded-lg">
                No operations recorded for this work order.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      {['Seq', 'Op Code', 'Op Name', 'Work Centre', 'Std Time (Hrs)', 'Setup (Min)', 'Inspection', 'Status'].map(h => (
                        <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold text-gray-600 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...operations].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)).map((op, idx) => (
                      <tr key={op._id ?? idx} className="border-b border-gray-100">
                        <td className="px-3 py-2 text-gray-700 font-medium">{op.seq}</td>
                        <td className="px-3 py-2 font-medium text-blue-600">{op.op_code}</td>
                        <td className="px-3 py-2 text-gray-800">{op.op_name}</td>
                        <td className="px-3 py-2 text-gray-700">{op.wc_code || '—'}</td>
                        <td className="px-3 py-2 text-gray-700">{parseFloat(op.std_time) ? parseFloat(op.std_time).toFixed(2) : '0.00'}</td>
                        <td className="px-3 py-2 text-gray-700">{op.setup_time ?? '0'}</td>
                        <td className="px-3 py-2 text-gray-700">{op.inspection ? 'Yes' : 'No'}</td>
                        <td className="px-3 py-2">
                          <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-[11px] font-medium">{op.status ?? 'Pending'}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wide mb-2">Notes</div>
            {editing ? (
              <textarea
                value={form.notes ?? ''}
                onChange={e => field('notes', e.target.value)}
                rows={3}
                className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-sm text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            ) : (
              <p className="text-sm text-gray-700">{wo.notes || '—'}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
