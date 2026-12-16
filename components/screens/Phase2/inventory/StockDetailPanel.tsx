'use client'

import React, { useEffect } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { OrderOriginLabel } from './OrderOriginLabel'
import type { OrderOrigin } from '@/lib/inventory/order-origin'
import { X, Loader2, AlertCircle, AlertTriangle } from 'lucide-react'
import { formatQty, getQtyRuleForUom } from '@/lib/inventory/item-rules'

export type StockScope = 'available' | 'reserved' | 'current'

const TITLES: Record<StockScope, string> = {
  available: 'Available Stock',
  reserved: 'Reserved Stock',
  current: 'Current Stock',
}

const EMPTY_MESSAGES: Record<StockScope, string> = {
  available: 'No receipt sources have a positive Available Qty for this Item.',
  reserved: 'No Work Orders or Customer Orders hold a reservation for this Item.',
  current: 'No receipt sources have a positive Current Qty for this Item.',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(value: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''))
  if (!m) return '—'
  return `${m[3]}-${MONTHS[Number(m[2]) - 1] ?? m[2]}-${m[1]}`
}

interface ReceiptRecord {
  key: string
  grn_id: string | null
  grn_number: string | null
  reference: string | null
  receipt_date: string | null
  supplier_name: string | null
  heat_no: string | null
  qty: number
  origin?: OrderOrigin | null
}

interface ReservedRecord {
  key?: string
  grn_id?: string | null
  grn_number?: string | null
  heat_no?: string | null
  kind?: 'OC'
  confirmation_id?: string
  order_id?: string | null
  order_number?: string | null
  product_line?: number | null
  bom_line_no?: string
  source_reference?: string | null
  work_order_id: string | null
  wo_number: string | null
  component_code: string | null
  component_name: string | null
  status: string | null
  reserved_qty: number
  origin?: OrderOrigin | null
  receipt_origin?: OrderOrigin | null
}

interface StockDetailResponse {
  item: { id: string; item_code: string; item_name: string; uom: string | null }
  scope: StockScope
  total: number
  row_total: number
  reconciled: boolean
  records: Array<ReceiptRecord | ReservedRecord>
  shortfalls?: Array<{ grn_number: string | null; heat_no: string | null; qty: number }>
  oc_reservations_available?: boolean
}

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Could not load stock details')
  return json as StockDetailResponse
}

interface Props {
  item: { id: string; item_code: string; item_name: string; uom_abbr: string | null; uom_name: string | null }
  scope: StockScope
  onClose: () => void
}

// Read-only. Opening it, closing it or following a link never reserves, issues, receives or corrects stock.
export function StockDetailPanel({ item, scope, onClose }: Props) {
  const { data, error, isLoading } = useSWR(
    `/api/inventory/items/${item.id}/stock-detail?scope=${scope}`,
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
  const qtyHeading = scope === 'available' ? 'Available Qty' : 'Current Qty'

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`${TITLES[scope]} details`}>
      <button type="button" aria-label="Close panel" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className="relative w-full max-w-4xl bg-white shadow-xl flex flex-col h-full">
        <header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-200">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">{TITLES[scope]}</h2>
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
                <dt className="text-gray-500">Total {TITLES[scope]}</dt>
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
              <Loader2 className="w-4 h-4 animate-spin" /> Loading details…
            </div>
          ) : error ? (
            <div role="alert" className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error.message}
            </div>
          ) : (
            <>
              {data?.shortfalls && data.shortfalls.length > 0 && (
                <div role="alert" className="mb-3 flex items-start gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded px-3 py-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    After a stock correction, reserved quantity exceeds the remaining stock for:{' '}
                    {data.shortfalls
                      .map(s => `${s.grn_number ?? 'receipt'}${s.heat_no ? ` / Heat ${s.heat_no}` : ''} (short ${fmt(s.qty)} ${uom})`)
                      .join('; ')}
                    . Resolve the reservation before issuing more from these receipts.
                  </span>
                </div>
              )}
              {scope === 'reserved' && data?.oc_reservations_available === false && (
                <p className="mb-3 text-xs text-gray-500">
                  Reservations for Customer Orders and BOM lines are not available yet and are not included below.
                </p>
              )}
              {data && !data.reconciled && (
                <div role="alert" className="mb-3 flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    This breakdown is incomplete: the rows below total {fmt(data.row_total)} {uom}, but the {TITLES[scope]} is {fmt(data.total)} {uom}.
                    Some stock or reservations are not linked to a receipt or Work Order record.
                  </span>
                </div>
              )}

              {records.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-12">
                  {data && data.total > 0 ? 'No linked records were found for this stock.' : EMPTY_MESSAGES[scope]}
                </p>
              ) : scope === 'reserved' ? (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-gray-500 border-b border-gray-200">
                      <th className="py-2 pr-2 font-semibold">Reservation / Order</th>
                      <th className="py-2 pr-2 font-semibold">Component</th>
                      <th className="py-2 pr-2 font-semibold">Order / Reservation Source</th>
                      <th className="py-2 pr-2 font-semibold">GRN Number</th>
                      <th className="py-2 pr-2 font-semibold">Heat Number</th>
                      <th className="py-2 pr-2 font-semibold text-right">Reserved Qty</th>
                      <th className="py-2 pr-2 font-semibold">UOM</th>
                      <th className="py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(records as ReservedRecord[]).map(r => (
                      <tr key={r.key ?? r.work_order_id} className="border-b border-gray-100">
                        <td className="py-2 pr-2">
                          {r.kind==='OC' ? <>
                            <span className="font-medium">OC {r.order_number ?? r.order_id ?? 'Unknown'}</span>
                            <div className="text-gray-500">Product Line {r.product_line ?? '—'} · BOM Line {r.bom_line_no ?? '—'}</div>
                            {r.order_id&&r.confirmation_id&&<Link href={`/dashboard/bom-explosion?order_id=${encodeURIComponent(r.order_id)}&confirmation_id=${encodeURIComponent(r.confirmation_id)}&bom_line_no=${encodeURIComponent(r.bom_line_no??'')}`} className="text-blue-700 underline">View BOM component</Link>}
                          </> : r.work_order_id ? <Link href={`/dashboard/work-orders/${r.work_order_id}`} className="text-blue-600 hover:underline">{r.wo_number ?? 'Work Order'}</Link> : '—'}
                        </td>
                        <td className="py-2 pr-2 text-gray-700">
                          {[r.component_code, r.component_name].filter(Boolean).join(' — ') || '—'}
                        </td>
                        <td className="py-2 pr-2">
                          <div className="text-gray-500">{r.kind==='OC'?'Customer Order reservation':'WO material handover'}</div>
                          {r.kind!=='OC'&&<OrderOriginLabel origin={r.origin} label="WO origin"/>}
                          {r.receipt_origin?.source_type&&<OrderOriginLabel origin={r.receipt_origin} label="Receipt origin"/>}
                        </td>
                        <td className="py-2 pr-2">
                          {r.grn_id ? (
                            <Link href={`/dashboard/grn?open=${r.grn_id}`} className="text-blue-600 hover:underline">
                              {r.grn_number ?? 'Open GRN'}
                            </Link>
                          ) : (
                            <span className="text-gray-500">{r.source_reference??'—'}</span>
                          )}
                        </td>
                        <td className="py-2 pr-2 text-gray-700">{r.heat_no ?? '—'}</td>
                        <td className="py-2 pr-2 text-right font-medium text-gray-900">{fmt(r.reserved_qty)}</td>
                        <td className="py-2 pr-2 text-gray-700">{uom || '—'}</td>
                        <td className="py-2 text-gray-700 whitespace-nowrap">{r.status ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-gray-500 border-b border-gray-200">
                      <th className="py-2 pr-2 font-semibold">GRN Number</th>
                      <th className="py-2 pr-2 font-semibold whitespace-nowrap">Receipt Date</th>
                      <th className="py-2 pr-2 font-semibold">Supplier</th>
                      <th className="py-2 pr-2 font-semibold">Order Source / Reference</th>
                      <th className="py-2 pr-2 font-semibold">Heat Number</th>
                      <th className="py-2 font-semibold text-right">{qtyHeading}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(records as ReceiptRecord[]).map(r => (
                      <tr key={r.key} className="border-b border-gray-100">
                        <td className="py-2 pr-2">
                          {r.grn_id ? (
                            <Link href={`/dashboard/grn?open=${r.grn_id}`} className="text-blue-600 hover:underline">
                              {r.grn_number ?? 'Open GRN'}
                            </Link>
                          ) : (
                            <span className="text-gray-700">{r.reference ?? '—'}</span>
                          )}
                        </td>
                        <td className="py-2 pr-2 text-gray-700 whitespace-nowrap">{formatDate(r.receipt_date)}</td>
                        <td className="py-2 pr-2 text-gray-700">{r.supplier_name ?? '—'}</td>
                        <td className="py-2 pr-2"><OrderOriginLabel origin={r.origin}/></td>
                        <td className="py-2 pr-2 text-gray-700">{r.heat_no ?? '—'}</td>
                        <td className="py-2 text-right font-medium text-gray-900">{fmt(r.qty)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
