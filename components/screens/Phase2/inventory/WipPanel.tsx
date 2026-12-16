'use client'

import React, { useEffect } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { OrderOriginLabel } from './OrderOriginLabel'
import type { OrderOrigin } from '@/lib/inventory/order-origin'
import { X, Loader2, AlertCircle } from 'lucide-react'
import { formatQty, getQtyRuleForUom } from '@/lib/inventory/item-rules'

type StageKey = 'at_vendor' | 'pending_qc' | 'rework_pending' | 'ready_next'

interface WipRow {
  key: string
  wo_id: string
  origin?: OrderOrigin | null
  wo_number: string | null
  operation: string
  jo_number: string | null
  vendor?: string | null
  sent_date?: string | null
  rework_reference?: string | null
  grn_number?: string | null
  next_operation?: string | null
  qty: number
}

interface WipResponse {
  item: { id: string; item_code: string; item_name: string; uom_abbr: string | null; uom_name: string | null }
  can_open_wo: boolean
  wip: { total: number; stages: Record<StageKey, { total: number; rows: WipRow[] }> }
}

const STAGES: { key: StageKey; title: string; operationLabel: string; empty: string }[] = [
  { key: 'at_vendor', title: 'At Vendor', operationLabel: 'Operation', empty: 'Nothing is currently with a vendor.' },
  { key: 'pending_qc', title: 'Pending QC', operationLabel: 'Operation', empty: 'Nothing is awaiting QC.' },
  { key: 'rework_pending', title: 'Rework Pending', operationLabel: 'Failed Operation', empty: 'No rework is waiting to be sent.' },
  { key: 'ready_next', title: 'Ready for Next Process', operationLabel: 'Completed Operation', empty: 'Nothing is waiting for its next operation.' },
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(value: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''))
  if (!m) return '—'
  return `${m[3]}-${MONTHS[Number(m[2]) - 1] ?? m[2]}-${m[1]}`
}

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Could not load Work In Progress')
  return json as WipResponse
}

interface Props {
  itemId: string
  onClose: () => void
}

export function WipPanel({ itemId, onClose }: Props) {
  const { data, error, isLoading } = useSWR(`/api/inventory/items/${itemId}/wip`, fetcher, {
    revalidateOnFocus: false,
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const item = data?.item
  const rule = getQtyRuleForUom(item?.uom_abbr ?? null, item?.uom_name ?? null)
  const fmt = (v: unknown) => formatQty(v, rule)
  const uom = item?.uom_abbr ?? item?.uom_name ?? ''
  const returnTo = `/dashboard/inventory-master?wip=${itemId}`

  const woCell = (r: WipRow) =>
    data?.can_open_wo && r.wo_number ? (
      <Link
        href={`/dashboard/work-order-operations?wo=${r.wo_id}&return_to=${encodeURIComponent(returnTo)}`}
        className="text-blue-600 hover:underline whitespace-nowrap"
      >
        {r.wo_number}
      </Link>
    ) : (
      <span className="text-gray-700 whitespace-nowrap">{r.wo_number ?? '—'}</span>
    )

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Work In Progress">
      <button type="button" aria-label="Close panel" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className="relative w-full max-w-5xl bg-white shadow-xl flex flex-col h-full">
        <header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-200">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">Work In Progress</h2>
            <dl className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-1 text-xs">
              <div>
                <dt className="text-gray-500">Item Code</dt>
                <dd className="font-medium text-gray-900">{item?.item_code ?? '—'}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-gray-500">Item Name</dt>
                <dd className="font-medium text-gray-900 truncate" title={item?.item_name}>{item?.item_name ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-gray-500">UOM</dt>
                <dd className="font-medium text-gray-900">{uom || '—'}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Total WIP</dt>
                <dd className="font-semibold text-gray-900">{data ? fmt(data.wip.total) : '—'}</dd>
              </div>
            </dl>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-gray-100 text-gray-500" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-gray-400 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading Work In Progress…
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error.message}
            </div>
          ) : data ? (
            STAGES.map(stage => {
              const section = data.wip.stages[stage.key]
              return (
                <section key={stage.key} aria-label={stage.title}>
                  <div className="flex items-baseline justify-between border-b border-gray-200 pb-1.5 mb-2">
                    <h3 className="text-sm font-semibold text-gray-900">{stage.title}</h3>
                    <span className="text-xs text-gray-500">
                      Total <span className="font-semibold text-gray-900">{fmt(section.total)}</span>
                    </span>
                  </div>
                  {section.rows.length === 0 ? (
                    <p className="text-xs text-gray-500 py-3">{stage.empty}</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-gray-500 border-b border-gray-100">
                          <th className="py-2 pr-2 font-semibold">WO Number</th>
                          <th className="py-2 pr-2 font-semibold">Order Source / Reference</th>
                          <th className="py-2 pr-2 font-semibold">{stage.operationLabel}</th>
                          <th className="py-2 pr-2 font-semibold">
                            {stage.key === 'ready_next' ? 'Source JO Number' : 'JO Number'}
                          </th>
                          {stage.key === 'at_vendor' && (
                            <>
                              <th className="py-2 pr-2 font-semibold">Vendor</th>
                              <th className="py-2 pr-2 font-semibold whitespace-nowrap">Sent Date</th>
                              <th className="py-2 pr-2 font-semibold">Rework Reference</th>
                            </>
                          )}
                          {stage.key !== 'at_vendor' && <th className="py-2 pr-2 font-semibold">GRN Number</th>}
                          {stage.key === 'ready_next' && <th className="py-2 pr-2 font-semibold">Next Operation</th>}
                          <th className="py-2 font-semibold text-right">Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {section.rows.map(r => (
                          <tr key={r.key} className="border-b border-gray-100">
                            <td className="py-2 pr-2">{woCell(r)}</td>
                            <td className="py-2 pr-2"><OrderOriginLabel origin={r.origin}/></td>
                            <td className="py-2 pr-2 text-gray-700">{r.operation}</td>
                            <td className="py-2 pr-2 text-gray-700">{r.jo_number ?? '—'}</td>
                            {stage.key === 'at_vendor' && (
                              <>
                                <td className="py-2 pr-2 text-gray-700">{r.vendor ?? '—'}</td>
                                <td className="py-2 pr-2 text-gray-700 whitespace-nowrap">{formatDate(r.sent_date)}</td>
                                <td className="py-2 pr-2 text-gray-700">{r.rework_reference ?? '—'}</td>
                              </>
                            )}
                            {stage.key !== 'at_vendor' && <td className="py-2 pr-2 text-gray-700">{r.grn_number ?? '—'}</td>}
                            {stage.key === 'ready_next' && <td className="py-2 pr-2 text-gray-700">{r.next_operation ?? '—'}</td>}
                            <td className="py-2 text-right font-medium text-gray-900">{fmt(r.qty)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
              )
            })
          ) : null}
        </div>
      </aside>
    </div>
  )
}
