'use client'

import React, { useEffect } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { OrderOriginLabel } from './OrderOriginLabel'
import { X, Loader2, AlertCircle } from 'lucide-react'
import { formatQty, getQtyRuleForUom } from '@/lib/inventory/item-rules'

export type StageKey = 'on_order' | 'pending_qc' | 'ready_for_stores'

const STAGE_TITLES: Record<StageKey, string> = {
  on_order: 'On Order',
  pending_qc: 'Pending QC',
  ready_for_stores: 'Ready for Stores',
}

const EMPTY_MESSAGES: Record<StageKey, string> = {
  on_order: 'No outstanding PO deliveries for this Item.',
  pending_qc: 'No quantities awaiting QC for this Item.',
  ready_for_stores: 'No quantities ready for Stores for this Item.',
}

const TOTAL_LABELS: Record<StageKey, string> = {
  on_order: 'Total On Order',
  pending_qc: 'Total Pending QC',
  ready_for_stores: 'Total Ready for Stores',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(value: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''))
  if (!m) return '—'
  return `${m[3]}-${MONTHS[Number(m[2]) - 1] ?? m[2]}-${m[1]}`
}

interface StageRecordsResponse {
  item: { id: string; item_code: string; item_name: string; uom: string | null }
  stage: StageKey
  total: number
  records: any[]
  blocked_records?: any[]
}

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Could not load records')
  return json as StageRecordsResponse
}

interface Props {
  item: { id: string; item_code: string; item_name: string; uom_abbr: string | null; uom_name: string | null }
  stage: StageKey
  onClose: () => void
}

export function StageRecordsPanel({ item, stage, onClose }: Props) {
  const { data, error, isLoading } = useSWR(
    `/api/inventory/items/${item.id}/stage-records?stage=${stage}`,
    fetcher,
    { revalidateOnFocus: false },
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const rule = getQtyRuleForUom(item.uom_abbr, item.uom_name)
  const fmt = (v: unknown) => formatQty(v, rule)
  const uom = item.uom_abbr ?? item.uom_name ?? ''
  const records = data?.records ?? []
  const blockedRecords = data?.blocked_records ?? []
  // WO / JO / Operation columns appear only when this list contains Job Order returns, so PO-only lists look unchanged.
  const hasJo = stage !== 'on_order' && records.some(r => r.source_type === 'JO')

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`${STAGE_TITLES[stage]} records`}>
      <button type="button" aria-label="Close panel" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className={`relative w-full max-w-5xl bg-white shadow-xl flex flex-col h-full`}>
        <header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-200">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">{STAGE_TITLES[stage]}</h2>
            <dl className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-1 text-xs">
              <div>
                <dt className="text-gray-500">Item Code</dt>
                <dd className="font-medium text-gray-900">{item.item_code}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-gray-500">Item Name</dt>
                <dd className="font-medium text-gray-900 truncate" title={item.item_name}>{item.item_name}</dd>
              </div>
              <div>
                <dt className="text-gray-500">UOM</dt>
                <dd className="font-medium text-gray-900">{uom || '—'}</dd>
              </div>
              <div>
                <dt className="text-gray-500">{TOTAL_LABELS[stage]}</dt>
                <dd className="font-semibold text-gray-900">{data ? fmt(data.total) : '—'}</dd>
              </div>
            </dl>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-gray-100 text-gray-500" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-gray-400 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading records…
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error.message}
            </div>
          ) : records.length === 0 && blockedRecords.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-12">{EMPTY_MESSAGES[stage]}</p>
          ) : records.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-6">{EMPTY_MESSAGES[stage]}</p>
          ) : stage === 'on_order' ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-2 font-semibold">PO Number</th>
                  <th className="py-2 pr-2 font-semibold">Supplier</th>
                  <th className="py-2 pr-2 font-semibold">Order Source / Reference</th>
                  <th className="py-2 pr-2 font-semibold text-right">PO Quantity</th>
                  <th className="py-2 pr-2 font-semibold text-right">Total Received</th>
                  <th className="py-2 pr-2 font-semibold text-right">Remaining to Receive</th>
                  <th className="py-2 pr-2 font-semibold">Expected Delivery Date</th>
                  <th className="py-2 font-semibold">Delivery Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={`${r.po_id}-${i}`} className="border-b border-gray-100">
                    <td className="py-2 pr-2">
                      <Link href={`/dashboard/purchase-order/create?id=${r.po_id}`} className="text-blue-600 hover:underline">
                        {r.po_number}
                      </Link>
                    </td>
                    <td className="py-2 pr-2 text-gray-700">{r.supplier_name ?? '—'}</td>
                    <td className="py-2 pr-2"><OrderOriginLabel origin={r.origin}/></td>
                    <td className="py-2 pr-2 text-right text-gray-700">{fmt(r.ordered_qty)}</td>
                    <td className="py-2 pr-2 text-right text-gray-700">{fmt(r.received_qty)}</td>
                    <td className="py-2 pr-2 text-right font-medium text-gray-900">{fmt(r.remaining_qty)}</td>
                    <td className="py-2 pr-2 text-gray-700 whitespace-nowrap">{formatDate(r.expected_delivery_date)}</td>
                    <td className="py-2 text-gray-700 whitespace-nowrap">{r.delivery_status ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-2 font-semibold">GRN Number</th>
                  <th className="py-2 pr-2 font-semibold whitespace-nowrap">GRN Date</th>
                  <th className="py-2 pr-2 font-semibold">PO Number</th>
                  {hasJo && (
                    <>
                      <th className="py-2 pr-2 font-semibold">WO Number</th>
                      <th className="py-2 pr-2 font-semibold">JO Number</th>
                      <th className="py-2 pr-2 font-semibold">Operation</th>
                    </>
                  )}
                  <th className="py-2 pr-2 font-semibold">{hasJo ? 'Supplier / Vendor' : 'Supplier'}</th>
                  <th className="py-2 pr-2 font-semibold">Order Source / Reference</th>
                  {stage === 'ready_for_stores' && <th className="py-2 pr-2 font-semibold">QC Required</th>}
                  <th className="py-2 pr-2 font-semibold text-right">Received Qty</th>
                  <th className="py-2 pr-2 font-semibold text-right">Accepted Qty</th>
                  {stage === 'pending_qc' && <th className="py-2 pr-2 font-semibold text-right">Rejected Qty</th>}
                  <th className="py-2 pr-2 font-semibold text-right">{STAGE_TITLES[stage]}</th>
                  {stage === 'ready_for_stores' && (
                    <th className="py-2 pr-2 font-semibold text-right">Received into Stock Qty</th>
                  )}
                  {stage === 'pending_qc' && <th className="py-2 font-semibold">Open QC</th>}
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={`${r.grn_id}-${i}`} className="border-b border-gray-100">
                    <td className="py-2 pr-2">
                      <Link href={`/dashboard/grn?open=${r.grn_id}`} className="text-blue-600 hover:underline">
                        {r.grn_number}
                      </Link>
                    </td>
                    <td className="py-2 pr-2 text-gray-700 whitespace-nowrap">{formatDate(r.grn_date)}</td>
                    <td className="py-2 pr-2">
                      {r.po_id ? (
                        <Link href={`/dashboard/purchase-order/create?id=${r.po_id}`} className="text-blue-600 hover:underline">
                          {r.po_number ?? 'PO'}
                        </Link>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    {hasJo && (
                      <>
                        <td className="py-2 pr-2 text-gray-700 whitespace-nowrap">
                          {r.source_type === 'JO' && r.wo_number ? (
                            <Link href={`/dashboard/work-orders/${r.wo_id}`} className="text-blue-600 hover:underline">
                              {r.wo_number}
                            </Link>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-2 pr-2 text-gray-700 whitespace-nowrap">
                          {r.source_type === 'JO' && r.jo_number ? (
                            <>
                              <Link href={`/dashboard/job-order/${r.jo_id}`} className="text-blue-600 hover:underline">
                                {r.jo_number}
                              </Link>
                              {r.rework_reference && (
                                <div className="text-[11px] text-gray-500">Rework: {r.rework_reference}</div>
                              )}
                            </>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-2 pr-2 text-gray-700">
                          {r.source_type === 'JO' ? (r.operation ?? '—') : <span className="text-gray-400">—</span>}
                        </td>
                      </>
                    )}
                    <td className="py-2 pr-2 text-gray-700">{r.supplier_name ?? '—'}</td>
                    <td className="py-2 pr-2"><OrderOriginLabel origin={r.origin}/></td>
                    {stage === 'ready_for_stores' && (
                      <td className="py-2 pr-2 text-gray-700">
                        {r.qc_required === true ? 'Yes' : r.qc_required === false ? 'No' : '—'}
                      </td>
                    )}
                    <td className="py-2 pr-2 text-right text-gray-700">{fmt(r.received_qty)}</td>
                    <td className="py-2 pr-2 text-right text-gray-700">
                      {r.qc_required === true ? fmt(r.accepted_qty) : '—'}
                    </td>
                    {stage === 'pending_qc' && (
                      <td className="py-2 pr-2 text-right text-gray-700">{fmt(r.rejected_qty)}</td>
                    )}
                    <td className="py-2 pr-2 text-right font-medium text-gray-900">{fmt(r.stage_qty)}</td>
                    {stage === 'ready_for_stores' && (
                      <td className="py-2 pr-2 text-right text-gray-700">{fmt(r.stock_received_qty)}</td>
                    )}
                    {stage === 'pending_qc' && (
                      <td className="py-2">
                        <Link
                          href={`/dashboard/quality-inspection?open=${r.grn_id}`}
                          className="text-blue-600 hover:underline whitespace-nowrap"
                        >
                          Open QC
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {!isLoading && !error && blockedRecords.length > 0 && (
            <section className="mt-6 border border-amber-300 bg-amber-50 rounded p-3" aria-label="Blocked receipts needing resolution">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <AlertCircle className="w-4 h-4 shrink-0" /> Blocked: needs resolution ({blockedRecords.length})
              </h3>
              <p className="mt-1 text-xs text-amber-900">
                These saved receipts are not counted in Ready for Stores and cannot be received into stock until their
                Job Order / Work Order link is resolved. Nothing here has been posted.
              </p>
              <table className="mt-3 w-full text-xs">
                <thead>
                  <tr className="text-left text-amber-900 border-b border-amber-200">
                    <th className="py-2 pr-2 font-semibold">GRN Number</th>
                    <th className="py-2 pr-2 font-semibold">JO Number</th>
                    <th className="py-2 pr-2 font-semibold text-right">Cleared Qty</th>
                    <th className="py-2 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {blockedRecords.map((r, i) => (
                    <tr key={`${r.grn_id}-b-${i}`} className="border-b border-amber-100 align-top">
                      <td className="py-2 pr-2">
                        <Link href={`/dashboard/grn?open=${r.grn_id}`} className="text-blue-600 hover:underline">
                          {r.grn_number}
                        </Link>
                      </td>
                      <td className="py-2 pr-2 text-gray-700">{r.jo_number ?? '—'}</td>
                      <td className="py-2 pr-2 text-right text-gray-700">{fmt(r.stage_qty)}</td>
                      <td className="py-2 text-gray-700">{r.blocked_reason ?? 'Needs resolution'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      </aside>
    </div>
  )
}
