'use client'

import React from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { ArrowLeft, Loader2, AlertCircle, History, PackagePlus, PackageCheck, ClipboardEdit, ArrowRightLeft, Undo2, AlertTriangle } from 'lucide-react'
import { getUomDecimals, formatQuantity } from '@/lib/inventory/stock-rules'

const fetcher = (url: string) =>
  fetch(url).then(r => {
    if (!r.ok) throw new Error('Not found')
    return r.json()
  })

interface Transaction {
  id: string
  transaction_type: 'opening_stock' | 'stock_correction' | 'grn_receipt' | 'material_handover' | 'material_return' | 'jo_send' | 'jo_send_reversed' | 'reserve_stock' | 'issue_to_assembly' | 'correct_assembly_issue'
  source_note?: string | null
  job_order_id?: string | null
  jo_number?: string | null
  grn_id?: string | null
  grn_number?: string | null
  transaction_date: string
  quantity_change: number
  change_current: number
  change_reserved: number
  change_available: number
  heat_no?: string | null
  testing_entry_id?: string | null
  work_order_id?: string | null
  wo_number?: string | null
  issue_id?: string | null
  return_id?: string | null
  previous_stock: number | null
  resulting_stock: number | null
  comment: string | null
  reason: string | null
  import_reference: string | null
  created_at: string
  created_by: string | null
  recorded_by_name: string | null
  store_location_name: string | null
}

interface ItemLite {
  id: string
  item_code: string
  item_name: string
  current_stock: number
  stock_display?: { available: number | null; reserved: number | null; current: number | null }
  uom_abbr: string | null
}

function ChangeCell({ value, fmt, uom }: { value: number; fmt: (n: number) => string; uom: string }) {
  const tone = value > 0 ? 'text-green-700' : value < 0 ? 'text-red-700' : 'text-slate-600'
  return (
    <span className={`font-semibold ${tone}`}>
      {value > 0 ? '+' : value < 0 ? '−' : ''}{fmt(Math.abs(value))} {uom}
    </span>
  )
}


function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function fmtDateTime(d: string) {
  return new Date(d).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

function TypeBadge({ type }: { type: Transaction['transaction_type'] }) {
  if (type === 'opening_stock') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
        <PackagePlus className="w-3 h-3" /> Opening Stock
      </span>
    )
  }
  if (type === 'grn_receipt') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700">
        <PackageCheck className="w-3 h-3" /> GRN Receipt
      </span>
    )
  }
  if (type === 'material_handover') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-100 text-violet-700 whitespace-nowrap">
        <ArrowRightLeft className="w-3 h-3" /> WO Handover
      </span>
    )
  }
  if (type === 'material_return') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-700 whitespace-nowrap">
        <Undo2 className="w-3 h-3" /> Unused Return Accepted
      </span>
    )
  }
  if (type === 'issue_to_assembly') {
    return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-100 text-violet-700"><ArrowRightLeft className="w-3 h-3" /> Issue to Assembly</span>
  }
  if (type === 'correct_assembly_issue') {
    return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-700"><Undo2 className="w-3 h-3" /> Correct Assembly Issue</span>
  }
  if (type === 'reserve_stock') {
    return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">Reserve Stock</span>
  }
  if (type === 'jo_send' || type === 'jo_send_reversed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700 whitespace-nowrap">
        <ArrowRightLeft className="w-3 h-3" /> {type === 'jo_send' ? 'Sent to Vendor (JO)' : 'JO Send Reversed'}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
      <ClipboardEdit className="w-3 h-3" /> Stock Correction
    </span>
  )
}

export function StockHistoryScreen({ itemId }: { itemId: string }) {
  const { data, isLoading, error } = useSWR<{ item: ItemLite; transactions: Transaction[]; incomplete?: string | null }>(
    `/api/inventory/items/${itemId}/stock-history`,
    fetcher,
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        <span className="text-sm">Loading stock history...</span>
      </div>
    )
  }

  if (error || !data?.item) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-slate-400 gap-3">
        <AlertCircle className="w-8 h-8 text-red-400" />
        <p className="text-sm font-medium text-slate-600">Inventory item not found.</p>
        <Link href="/dashboard/inventory-master" className="text-xs text-blue-600 hover:underline">
          Back to Inventory Master
        </Link>
      </div>
    )
  }

  const { item, transactions } = data
  const uom = item.uom_abbr ?? ''
  const decimals = getUomDecimals(item.uom_abbr)
  const fmt = (n: number) => formatQuantity(n, decimals)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href={`/dashboard/inventory-master/${itemId}`} className="flex items-center gap-1 hover:text-slate-700 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          {item.item_code}
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">Stock History</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl px-6 py-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-blue-600" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">Stock History</h1>
              <p className="text-xs text-slate-500">{item.item_code} — {item.item_name}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {([
              ['Available Stock', item.stock_display?.available],
              ['Reserved Stock', item.stock_display?.reserved],
              ['Current Stock', item.stock_display ? item.stock_display.current : item.current_stock],
            ] as [string, number | null | undefined][]).map(([label, value]) => (
              <div key={label} className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 text-right">
                <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-0.5">{label}</p>
                <p className="text-base font-bold text-slate-800">
                  {value === null || value === undefined ? <span title="Unavailable">—</span> : `${fmt(value)} ${uom}`}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {data.incomplete && (
        <div role="alert" className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{data.incomplete}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {transactions.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-10">
            No stock movements have been recorded for this item yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50">
                  {['Stock Date', 'Type', 'GRN No.', 'Store/Location', 'Change in Current Stock', 'Change in Reserved Stock', 'Change in Available Stock', 'Resulting Stock', 'References', 'Comment / Reason', 'Recorded At', 'Recorded By'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left font-semibold text-slate-500 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {transactions.map(t => (
                  <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{fmtDate(t.transaction_date)}</td>
                    <td className="px-4 py-3"><TypeBadge type={t.transaction_type} /></td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {t.grn_id ? (
                        <Link
                          href={`/dashboard/grn?open=${t.grn_id}`}
                          className="font-semibold text-blue-600 hover:underline"
                        >
                          {t.grn_number ?? 'Open GRN'}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.store_location_name ?? '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap"><ChangeCell value={t.change_current ?? t.quantity_change} fmt={fmt} uom={uom} /></td>
                    <td className="px-4 py-3 whitespace-nowrap"><ChangeCell value={t.change_reserved ?? 0} fmt={fmt} uom={uom} /></td>
                    <td className="px-4 py-3 whitespace-nowrap"><ChangeCell value={t.change_available ?? t.quantity_change} fmt={fmt} uom={uom} /></td>
                    <td className="px-4 py-3 text-slate-800 font-medium whitespace-nowrap">
                      {t.resulting_stock === null || t.resulting_stock === undefined
                        ? <span className="text-slate-400" title="Unavailable">—</span>
                        : `${fmt(t.resulting_stock)} ${uom}`}
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-[11px] leading-relaxed whitespace-nowrap">
                      {t.heat_no && <div>Heat No: {t.heat_no}</div>}
                      {t.wo_number && (
                        <div>
                          WO:{' '}
                          {t.work_order_id ? (
                            <Link href={`/dashboard/work-orders/${t.work_order_id}`} className="text-blue-600 hover:underline">{t.wo_number}</Link>
                          ) : t.wo_number}
                        </div>
                      )}
                      {t.jo_number && (
                        <div>
                          JO:{' '}
                          {t.job_order_id ? (
                            <Link href={`/dashboard/job-order/${t.job_order_id}`} className="text-blue-600 hover:underline">{t.jo_number}</Link>
                          ) : t.jo_number}
                        </div>
                      )}
                      {t.issue_id && <div>Issue: {t.issue_id.slice(0, 8)}</div>}
                      {t.return_id && <div>Return: {t.return_id.slice(0, 8)}</div>}
                      {t.source_note && <div>{t.source_note}</div>}
                      {!t.heat_no && !t.wo_number && !t.jo_number && !t.issue_id && !t.return_id && !t.source_note && <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[220px] truncate">{t.reason ?? t.comment ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmtDateTime(t.created_at)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {t.recorded_by_name ?? '—'}
                      {t.import_reference ? <span className="ml-1 text-[10px] text-blue-500">(Excel import)</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
