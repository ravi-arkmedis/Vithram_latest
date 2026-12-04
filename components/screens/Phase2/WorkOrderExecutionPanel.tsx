'use client'

import React, { useState } from 'react'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import type { ShortCloseCheck, StageRow, WoExecution } from '@/lib/wo-execution'

export interface WoExecutionResponse {
  execution: WoExecution
  shortClose: ShortCloseCheck
  workOrder: { status: string; completed_qty: number; short_closed: boolean; closed_short_qty: number }
}

export type WoExecutionView = 'none' | 'ordered' | 'completed' | 'in_process' | 'pending' | 'close'

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ''))
const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'

function ModalShell({
  title, onClose, children, wide,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
  wide?: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`bg-white rounded shadow-lg w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} max-h-[85vh] flex flex-col`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

function Total({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="border border-gray-200 rounded px-3 py-2 min-w-[110px]">
      <p className="text-[11px] text-gray-500">{label}</p>
      <p className={`text-lg font-bold ${tone ?? 'text-gray-800'}`}>{fmt(value)}</p>
    </div>
  )
}

function StageTable({
  title, total, rows, columns,
}: {
  title: string
  total: number
  rows: StageRow[]
  columns: { header: string; cell: (r: StageRow) => React.ReactNode }[]
}) {
  return (
    <div className="border border-gray-200 rounded">
      <div className="px-3 py-2 text-xs font-semibold text-gray-700 flex justify-between bg-gray-50">
        <span>{title}</span>
        <span>{fmt(total)} Nos</span>
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-2 text-xs text-gray-400">Nothing at this stage.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-gray-500">
              <tr>
                {columns.map(c => <th key={c.header} className="text-left font-medium px-3 py-1.5">{c.header}</th>)}
                <th className="text-right font-medium px-3 py-1.5">Qty</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key} className="border-t border-gray-100">
                  {columns.map(c => <td key={c.header} className="px-3 py-1.5 text-gray-700">{c.cell(r)}</td>)}
                  <td className="px-3 py-1.5 text-right font-semibold text-gray-800">{fmt(r.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Warnings({ items }: { items: string[] }) {
  return (
    <>
      {items.map(w => (
        <div key={w} className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" /> <span>{w}</span>
        </div>
      ))}
    </>
  )
}

export function WorkOrderExecutionPanel({
  woId,
  woNumber,
  data,
  view,
  onViewChange,
  onChanged,
}: {
  woId: string
  woNumber: string
  data: WoExecutionResponse | null
  view: WoExecutionView
  onViewChange: (v: WoExecutionView) => void
  onChanged: () => void
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (view === 'none' || !data || !data.execution.applicable) return null

  const ex = data.execution
  const close = () => {
    if (busy) return
    setError(null)
    setReason('')
    onViewChange('none')
  }

  async function confirmClose() {
    if (!reason.trim()) {
      setError('Enter the Reason.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/work-orders/${woId}/close-short`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: reason.trim(),
          expected_status: data!.workOrder.status,
          expected_lines: ex.replacement_needs.map(n => ({ grn_line_item_id: n.grn_line_item_id, qty: n.qty })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json.error ?? 'Could not close the Work Order. Nothing was changed.')
        return
      }
      setReason('')
      onViewChange('none')
      onChanged()
    } catch {
      setError('Could not close the Work Order. Nothing was changed.')
    } finally {
      setBusy(false)
    }
  }

  if (view === 'ordered') {
    const inProcessTotal = ex.in_process.total
    const accounted = Math.round((ex.completed_qty + inProcessTotal + ex.pending_qty + ex.closed_short_qty) * 1000) / 1000
    return (
      <ModalShell title={`Qty Ordered - ${woNumber}`} onClose={close}>
        <div className="flex flex-wrap gap-2">
          <Total label="Qty Ordered (WO Qty)" value={ex.wo_qty} tone="text-gray-900" />
          <Total label="Qty Completed" value={ex.completed_qty} tone="text-green-600" />
          <Total label="Qty In Process" value={inProcessTotal} tone="text-blue-600" />
          <Total label="Qty Pending" value={ex.pending_qty} tone="text-orange-500" />
          {ex.short_closed && <Total label="Closed Short" value={ex.closed_short_qty} tone="text-red-600" />}
        </div>
        <p className="text-xs text-gray-500">
          Qty Ordered is the saved Work Order quantity. It is split into Completed, In Process, Pending
          {ex.short_closed ? ' and Closed Short' : ''}.
        </p>
        {Math.abs(accounted - ex.wo_qty) > 0.001 && (
          <Warnings items={[`The parts add up to ${fmt(accounted)}, not the Work Order Qty ${fmt(ex.wo_qty)}. Check the linked Job Order, GRN and QC records.`]} />
        )}
        <Warnings items={ex.warnings} />
        <div className="flex justify-end">
          <button onClick={close} className="px-3 py-1.5 text-xs border border-gray-300 rounded text-gray-700 hover:bg-gray-50">
            Close
          </button>
        </div>
      </ModalShell>
    )
  }

  if (view === 'completed') {
    const posted = Math.max(0, Math.round((ex.completed_qty - ex.ready_for_stores_qty) * 1000) / 1000)
    return (
      <ModalShell title={`Qty Completed - ${woNumber}`} onClose={close} wide>
        <div className="flex flex-wrap gap-2">
          <Total label="Qty Completed" value={ex.completed_qty} tone="text-green-600" />
          <Total label="Ready for Stores" value={ex.ready_for_stores_qty} />
          <Total label="Received into Stock" value={posted} />
        </div>
        <p className="text-xs text-gray-500">
          Only good output at the last operation counts. Ready for Stores is good output not yet received into stock.
        </p>
        <Warnings items={ex.warnings} />
        <StageTable
          title="Final Good Output" total={ex.completed_qty} rows={ex.completed_rows ?? []}
          columns={[
            { header: 'Final Operation', cell: r => r.operation },
            { header: 'JO No.', cell: r => r.jo_number ?? '-' },
            { header: 'GRN No.', cell: r => r.grn_number ?? '-' },
            { header: 'Component', cell: r => r.component ?? '-' },
          ]}
        />
        <div className="flex justify-end">
          <button onClick={close} className="px-3 py-1.5 text-xs border border-gray-300 rounded text-gray-700 hover:bg-gray-50">
            Close
          </button>
        </div>
      </ModalShell>
    )
  }

  if (view === 'in_process') {
    return (
      <ModalShell title={`Qty In Process - ${woNumber}`} onClose={close} wide>
        <div className="flex flex-wrap gap-2">
          <Total label="Qty In Process" value={ex.in_process.total} tone="text-blue-600" />
          <Total label="At Vendor" value={ex.in_process.at_vendor} />
          <Total label="Pending QC" value={ex.in_process.pending_qc} />
          <Total label="Rework Pending" value={ex.in_process.rework_pending} />
          <Total label="Ready for Next Process" value={ex.in_process.ready_next} />
        </div>
        <Warnings items={ex.warnings} />
        <StageTable
          title="At Vendor" total={ex.in_process.at_vendor} rows={ex.rows.at_vendor}
          columns={[
            { header: 'Operation', cell: r => r.operation },
            { header: 'JO No.', cell: r => r.jo_number ?? '-' },
            { header: 'Vendor', cell: r => r.vendor ?? '-' },
            { header: 'Sent Date', cell: r => fmtDate(r.sent_date) },
            { header: 'Rework Ref.', cell: r => r.rework_reference ?? '-' },
          ]}
        />
        <StageTable
          title="Pending QC" total={ex.in_process.pending_qc} rows={ex.rows.pending_qc}
          columns={[
            { header: 'Operation', cell: r => r.operation },
            { header: 'JO No.', cell: r => r.jo_number ?? '-' },
            { header: 'GRN No.', cell: r => r.grn_number ?? '-' },
          ]}
        />
        <StageTable
          title="Rework Pending" total={ex.in_process.rework_pending} rows={ex.rows.rework_pending}
          columns={[
            { header: 'Failed Operation', cell: r => r.operation },
            { header: 'JO No.', cell: r => r.jo_number ?? '-' },
            { header: 'Rejected GRN No.', cell: r => r.grn_number ?? '-' },
          ]}
        />
        <StageTable
          title="Ready for Next Process" total={ex.in_process.ready_next} rows={ex.rows.ready_next}
          columns={[
            { header: 'Completed Operation', cell: r => r.operation },
            { header: 'JO No.', cell: r => r.jo_number ?? '-' },
            { header: 'GRN No.', cell: r => r.grn_number ?? '-' },
            { header: 'Component', cell: r => r.component ?? '-' },
            { header: 'Next Operation', cell: r => r.next_operation ?? '-' },
          ]}
        />
        <div className="flex justify-end">
          <button onClick={close} className="px-3 py-1.5 text-xs border border-gray-300 rounded text-gray-700 hover:bg-gray-50">
            Close
          </button>
        </div>
      </ModalShell>
    )
  }

  if (view === 'pending') {
    return (
      <ModalShell title={`Qty Pending - ${woNumber}`} onClose={close}>
        <div className="flex flex-wrap gap-2">
          <Total label="Qty Pending" value={ex.pending_qty} tone="text-orange-500" />
          <Total label="Not Yet Started" value={ex.not_started_qty} />
          <Total label="Replacement Required" value={ex.replacement_required_qty} tone="text-red-600" />
        </div>
        <Warnings items={ex.warnings} />
        <div className="border border-gray-200 rounded">
          <div className="px-3 py-2 text-xs font-semibold text-gray-700 flex justify-between bg-gray-50">
            <span>Replacement Required</span>
            <span>{fmt(ex.replacement_required_qty)} Nos</span>
          </div>
          {ex.replacement_needs.length === 0 ? (
            <p className="px-3 py-2 text-xs text-gray-400">No outstanding replacement needs.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-gray-500">
                  <tr>
                    <th className="text-left font-medium px-3 py-1.5">Original JO No.</th>
                    <th className="text-left font-medium px-3 py-1.5">Rejected GRN No.</th>
                    <th className="text-left font-medium px-3 py-1.5">Component</th>
                    <th className="text-left font-medium px-3 py-1.5">QC Decision</th>
                    <th className="text-right font-medium px-3 py-1.5">Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {ex.replacement_needs.map(n => (
                    <tr key={n.grn_line_item_id} className="border-t border-gray-100">
                      <td className="px-3 py-1.5 text-gray-700">{n.source_jo_number ?? '-'}</td>
                      <td className="px-3 py-1.5 text-gray-700">{n.grn_number ?? '-'}</td>
                      <td className="px-3 py-1.5 text-gray-700">{[n.component_code, n.component_name].filter(Boolean).join(' - ') || '-'}</td>
                      <td className="px-3 py-1.5 text-gray-700">Non-reusable</td>
                      <td className="px-3 py-1.5 text-right font-semibold text-gray-800">{fmt(n.qty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="flex justify-end">
          <button onClick={close} className="px-3 py-1.5 text-xs border border-gray-300 rounded text-gray-700 hover:bg-gray-50">
            Close
          </button>
        </div>
      </ModalShell>
    )
  }

  return (
    <ModalShell title={`Close ${woNumber} Without Replacement`} onClose={close}>
      <div className="text-xs text-gray-700 space-y-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <span className="text-gray-500">Work Order</span><span className="font-semibold">{woNumber}</span>
          <span className="text-gray-500">WO Qty</span><span className="font-semibold">{fmt(ex.wo_qty)}</span>
          <span className="text-gray-500">Completed Qty</span><span className="font-semibold">{fmt(ex.completed_qty)}</span>
          <span className="text-gray-500">Closed Short Qty</span><span className="font-semibold">{fmt(ex.replacement_required_qty)}</span>
        </div>
        <p className="text-gray-500 pt-1">
          The Work Order will be marked Completed - Short Closed. No replacement Job Order will be created. This cannot be undone here.
        </p>
      </div>
      <div className="border border-gray-200 rounded overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="text-left font-medium px-3 py-1.5">Original JO No.</th>
              <th className="text-left font-medium px-3 py-1.5">Rejected GRN No.</th>
              <th className="text-left font-medium px-3 py-1.5">Component</th>
              <th className="text-right font-medium px-3 py-1.5">Qty</th>
            </tr>
          </thead>
          <tbody>
            {ex.replacement_needs.map(n => (
              <tr key={n.grn_line_item_id} className="border-t border-gray-100">
                <td className="px-3 py-1.5">{n.source_jo_number ?? '-'}</td>
                <td className="px-3 py-1.5">{n.grn_number ?? '-'}</td>
                <td className="px-3 py-1.5">{[n.component_code, n.component_name].filter(Boolean).join(' - ') || '-'}</td>
                <td className="px-3 py-1.5 text-right font-semibold">{fmt(n.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="block text-xs text-gray-600">
        Reason <span className="text-red-500">*</span>
        <textarea
          value={reason}
          onChange={e => setReason(e.target.value)}
          rows={3}
          className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm text-gray-800 focus:outline-none focus:border-blue-400"
        />
      </label>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={close} disabled={busy} className="px-3 py-1.5 text-xs border border-gray-300 rounded text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
        <button
          onClick={confirmClose}
          disabled={busy}
          className="px-3 py-1.5 text-xs bg-red-600 text-white rounded font-medium hover:bg-red-700 disabled:opacity-50 flex items-center gap-1.5"
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Confirm Close Without Replacement
        </button>
      </div>
    </ModalShell>
  )
}
