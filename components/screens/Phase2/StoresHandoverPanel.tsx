'use client'

import React, { useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { PackageCheck, Undo2 } from 'lucide-react'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || 'Request failed')
  return json
}

const qty = (n: number | string | null | undefined) =>
  n === null || n === undefined || n === '' || !Number.isFinite(Number(n)) ? '—' : String(Number(Number(n).toFixed(3)))

const newRequestKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

type ReturnRow = { id: string; quantity: number; status: 'Submitted' | 'Accepted'; submitted_by_name: string | null; submitted_at: string }

type IssueRow = {
  id: string
  wo_number: string | null
  item_code: string | null
  item_name: string | null
  uom: string | null
  heat_no: string | null
  quantity: number
  confirmed_by_name: string | null
  confirmed_at: string
  source: { grn_number: string | null; receipt_date: string | null; supplier_name: string | null; heat_no: string | null } | null
  accepted_return_qty: number
  pending_return_qty: number
  outstanding_reserved_qty: number
  returnable_qty: number
  returns: ReturnRow[]
}

type SourceRow = {
  id: string
  grn_number: string | null
  receipt_date: string | null
  supplier_name: string | null
  heat_no: string | null
  uom: string | null
  available_qty: number
}

type WoRow = { wo_id: string; wo_number: string; component_name: string | null; status: string | null; is_current: boolean }

function ModalShell({ title, subtitle, children, onClose }: { title: string; subtitle: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-5">
        <h3 className="text-sm font-bold text-gray-900 mb-1">{title}</h3>
        <p className="text-xs text-gray-500 mb-4">{subtitle}</p>
        {children}
        <button onClick={onClose} className="sr-only">Close</button>
      </div>
    </div>
  )
}

// Stores confirms physical handover of stock from ONE receipt source to ONE Work Order.
export function ConfirmHandoverModal({
  item,
  onClose,
  onDone,
}: {
  item: { id: string; item_code: string; item_name: string; uom: string }
  onClose: () => void
  onDone: () => void
}) {
  const requestKey = useRef(newRequestKey())
  const [sourceId, setSourceId] = useState('')
  const [woId, setWoId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: srcData, error: srcError } = useSWR<{ sources: SourceRow[] }>(
    `/api/inventory/items/${item.id}/stock-sources`, fetcher)
  const { data: woData, error: woError } = useSWR<{ rows: WoRow[] }>(
    '/api/work-orders/list?page_size=1000', fetcher)

  const sources = (srcData?.sources ?? []).filter(s => Number(s.available_qty) > 0)
  const workOrders = (woData?.rows ?? []).filter(
    r => r.is_current && ['Released', 'Work in Progress'].includes(r.status ?? ''))
  const selected = sources.find(s => s.id === sourceId)
  const qtyNum = Number(quantity)
  const valid = !!selected && !!woId && Number.isFinite(qtyNum) && qtyNum > 0 && qtyNum <= Number(selected.available_qty)

  const submit = async () => {
    if (!valid || saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/inventory/material-issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stock_source_id: sourceId,
          work_order_id: woId,
          quantity: qtyNum,
          request_key: requestKey.current,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'The handover could not be confirmed.')
      onDone()
    } catch (e: any) {
      setError(e?.message ?? 'The handover could not be confirmed.')
    } finally {
      setSaving(false)
    }
  }

  const loadError = srcError?.message || woError?.message

  return (
    <ModalShell
      title="Confirm Handover to Production"
      subtitle={`${item.item_code} — ${item.item_name}. Current Stock does not change; Reserved increases and Available decreases.`}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-gray-700" htmlFor="ho-source">Receipt source</label>
          <select id="ho-source" value={sourceId} onChange={e => setSourceId(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
            <option value="">{srcData ? (sources.length ? 'Select a receipt' : 'No receipt source has available stock') : 'Loading...'}</option>
            {sources.map(s => (
              <option key={s.id} value={s.id}>
                {`${s.grn_number ?? 'GRN'} · ${s.receipt_date ?? 'no date'} · ${s.supplier_name ?? 'no supplier'} · Heat ${s.heat_no ?? '—'} · Avail ${qty(s.available_qty)} ${s.uom ?? ''}`}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-gray-700" htmlFor="ho-wo">Work Order</label>
          <select id="ho-wo" value={woId} onChange={e => setWoId(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
            <option value="">{woData ? (workOrders.length ? 'Select a Work Order' : 'No Released or In-Progress Work Orders') : 'Loading...'}</option>
            {workOrders.map(w => (
              <option key={w.wo_id} value={w.wo_id}>{`${w.wo_number} · ${w.component_name ?? '—'} · ${w.status}`}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-gray-700" htmlFor="ho-qty">Quantity handed over ({selected?.uom ?? item.uom})</label>
          <input id="ho-qty" type="number" min="0" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
          {selected && qtyNum > Number(selected.available_qty) && (
            <p className="text-[11px] text-red-600 mt-1">Only {qty(selected.available_qty)} is available from this receipt.</p>
          )}
        </div>
        {(error || loadError) && <p className="text-xs text-red-600" role="alert">{error || loadError}</p>}
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50">Cancel</button>
        <button onClick={submit} disabled={!valid || saving}
          className="px-4 py-2 text-sm rounded text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40">
          {saving ? 'Confirming...' : 'Confirm Handover'}
        </button>
      </div>
    </ModalShell>
  )
}

function SubmitReturnModal({ issue, onClose, onDone }: { issue: IssueRow; onClose: () => void; onDone: () => void }) {
  const requestKey = useRef(newRequestKey())
  const [quantity, setQuantity] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const qtyNum = Number(quantity)
  const valid = Number.isFinite(qtyNum) && qtyNum > 0 && qtyNum <= issue.returnable_qty

  const submit = async () => {
    if (!valid || saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/inventory/material-returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issue_id: issue.id, quantity: qtyNum, request_key: requestKey.current }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'The return could not be submitted.')
      onDone()
    } catch (e: any) {
      setError(e?.message ?? 'The return could not be submitted.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell
      title="Submit Unused-Material Return"
      subtitle={`${issue.item_code} — ${issue.wo_number}. Stock is unchanged until Stores accepts the return; the quantity stays reserved.`}
      onClose={onClose}
    >
      <label className="text-xs font-medium text-gray-700" htmlFor="ret-qty">
        Return quantity ({issue.uom ?? ''}) — up to {qty(issue.returnable_qty)}
      </label>
      <input id="ret-qty" type="number" min="0" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)}
        className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
      {error && <p className="text-xs text-red-600 mt-2" role="alert">{error}</p>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50">Cancel</button>
        <button onClick={submit} disabled={!valid || saving}
          className="px-4 py-2 text-sm rounded text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40">
          {saving ? 'Submitting...' : 'Submit Return'}
        </button>
      </div>
    </ModalShell>
  )
}

export default function StoresHandoverPanel({ search, onStockChanged }: { search: string; onStockChanged: () => void }) {
  const { data, error, isLoading, mutate } = useSWR<{ issues: IssueRow[] }>('/api/inventory/material-issues', fetcher, { refreshInterval: 30000 })
  const [returnFor, setReturnFor] = useState<IssueRow | null>(null)
  const [acceptingId, setAcceptingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const issues = useMemo(() => {
    const term = search.trim().toLowerCase()
    const all = data?.issues ?? []
    if (!term) return all
    return all.filter(i =>
      [i.item_code, i.item_name, i.wo_number, i.source?.grn_number, i.heat_no]
        .some(v => v && String(v).toLowerCase().includes(term)))
  }, [data, search])

  const acceptReturn = async (returnId: string) => {
    if (acceptingId) return
    setAcceptingId(returnId)
    setActionError(null)
    try {
      const res = await fetch(`/api/inventory/material-returns/${returnId}/accept`, { method: 'POST' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'The return could not be accepted.')
      await mutate()
      onStockChanged()
    } catch (e: any) {
      setActionError(e?.message ?? 'The return could not be accepted.')
    } finally {
      setAcceptingId(null)
    }
  }

  const headers = ['Confirmed', 'WO', 'Item', 'Receipt Source', 'Heat No', 'Issued', 'Returned', 'Pending Return', 'Outstanding Reserved', 'Actions']

  return (
    <div>
      {(error || actionError) && (
        <p className="px-4 py-2 text-xs text-red-600 bg-red-50 border-b border-red-100" role="alert">
          {actionError || (error as Error).message}
        </p>
      )}
      <table className="w-full text-xs border-collapse">
        <thead className="bg-gray-100 sticky top-0 z-10">
          <tr>
            {headers.map(h => (
              <th key={h} className="text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!isLoading && !error && issues.length === 0 && (
            <tr>
              <td colSpan={headers.length} className="text-center py-12 text-gray-400">
                <PackageCheck className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p>No handovers confirmed yet. Use Handover on a Stock Levels row to confirm one.</p>
              </td>
            </tr>
          )}
          {issues.map(i => (
            <tr key={i.id} className="border-b border-gray-100 align-top hover:bg-gray-50">
              <td className="px-3 py-2 text-gray-500">
                <div>{new Date(i.confirmed_at).toLocaleDateString()}</div>
                <div className="text-gray-400">{i.confirmed_by_name ?? '—'}</div>
              </td>
              <td className="px-3 py-2 font-mono text-gray-700">{i.wo_number ?? '—'}</td>
              <td className="px-3 py-2">
                <div className="font-medium text-gray-900">{i.item_name ?? '—'}</div>
                <div className="text-gray-400 font-mono">{i.item_code ?? '—'}</div>
              </td>
              <td className="px-3 py-2 text-gray-600">
                <div className="font-mono">{i.source?.grn_number ?? '—'}</div>
                <div className="text-gray-400">{i.source?.receipt_date ?? '—'} · {i.source?.supplier_name ?? '—'}</div>
              </td>
              <td className="px-3 py-2 text-gray-600">{i.heat_no ?? '—'}</td>
              <td className="px-3 py-2 font-bold text-gray-900">{qty(i.quantity)} <span className="font-normal text-gray-400">{i.uom}</span></td>
              <td className="px-3 py-2 text-gray-600">{qty(i.accepted_return_qty)}</td>
              <td className="px-3 py-2 text-amber-700">{qty(i.pending_return_qty)}</td>
              <td className="px-3 py-2 font-bold text-gray-900">{qty(i.outstanding_reserved_qty)}</td>
              <td className="px-3 py-2">
                <div className="flex flex-col gap-1 items-start">
                  {i.returnable_qty > 0 && (
                    <button onClick={() => setReturnFor(i)}
                      className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium border border-blue-400 text-blue-600 rounded hover:bg-blue-50">
                      <Undo2 className="w-3 h-3" /> Submit Return
                    </button>
                  )}
                  {i.returns.filter(r => r.status === 'Submitted').map(r => (
                    <button key={r.id} onClick={() => acceptReturn(r.id)} disabled={acceptingId !== null}
                      className="px-2 py-0.5 text-[10px] font-medium rounded bg-green-600 text-white hover:bg-green-700 disabled:opacity-40">
                      {acceptingId === r.id ? 'Accepting...' : `Accept Return (${qty(r.quantity)})`}
                    </button>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {returnFor && (
        <SubmitReturnModal
          issue={returnFor}
          onClose={() => setReturnFor(null)}
          onDone={async () => { setReturnFor(null); await mutate() }}
        />
      )}
    </div>
  )
}
