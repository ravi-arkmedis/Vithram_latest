'use client'

import React from 'react'
import useSWR from 'swr'
import { Layers } from 'lucide-react'

type SourceBalance = {
  id: string
  grn_number: string | null
  receipt_date: string | null
  supplier_name: string | null
  heat_no: string | null
  uom: string | null
  current_qty: number
  reserved_qty: number
  available_qty: number
  link_gap: string | null
  eff_current_qty?: number | null
  eff_reserved_qty?: number | null
  eff_available_qty?: number | null
  reservation_shortfall?: number | null
}

// Effective values (script 200) subtract Job Order sends and corrections linked to the receipt.
// Before that script is run the original columns are shown unchanged.
const effCurrent = (s: SourceBalance) => s.eff_current_qty ?? s.current_qty
const effReserved = (s: SourceBalance) => s.eff_reserved_qty ?? s.reserved_qty
const effAvailable = (s: SourceBalance) => s.eff_available_qty ?? s.available_qty

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || 'Could not load receipt sources')
  return json
}

const qty = (n: number | string | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(Number(n)) ? '—' : String(Number(Number(n).toFixed(3)))

// Read-only per-receipt breakdown. Nothing here is editable and nothing is posted.
export function InventoryReceiptSources({
  itemId,
  itemReserved,
  fmtDate,
}: {
  itemId: string
  itemReserved: number | null | undefined
  fmtDate: (d: string | null) => string
}) {
  const { data, error, isLoading } = useSWR<{ sources: SourceBalance[] }>(
    `/api/inventory/items/${itemId}/stock-sources`,
    fetcher,
  )

  const sources = data?.sources ?? []
  const sourceReserved = sources.reduce((sum, s) => sum + Number(effReserved(s) ?? 0), 0)
  const hasReserved = itemReserved !== null && itemReserved !== undefined
  const reconciles = hasReserved && Math.abs(Number(itemReserved) - sourceReserved) < 0.0005

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-slate-100 bg-slate-50">
        <span className="text-slate-400"><Layers className="w-4 h-4" /></span>
        <h3 className="text-sm font-semibold text-slate-700">Receipt Sources</h3>
      </div>
      <div className="px-5 py-4">
        {isLoading && <p className="text-sm text-slate-400">Loading receipt sources...</p>}
        {error && <p className="text-sm text-red-600" role="alert">{(error as Error).message}</p>}
        {!isLoading && !error && sources.length === 0 && (
          <p className="text-sm text-slate-500">
            No receipt sources recorded. Stock received before receipt tracking was added has no per-receipt record.
          </p>
        )}
        {sources.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400">
                    {['GRN', 'Receipt Date', 'Supplier', 'Heat No', 'Current', 'Reserved', 'Available', 'Testing Link'].map(h => (
                      <th key={h} className="py-2 pr-4 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sources.map(s => (
                    <tr key={s.id} className="border-t border-slate-100 text-slate-700">
                      <td className="py-2 pr-4 font-mono">{s.grn_number ?? '—'}</td>
                      <td className="py-2 pr-4">{fmtDate(s.receipt_date)}</td>
                      <td className="py-2 pr-4">{s.supplier_name ?? '—'}</td>
                      <td className="py-2 pr-4">{s.heat_no ?? '—'}</td>
                      <td className="py-2 pr-4 font-medium">{qty(effCurrent(s))} {s.uom ?? ''}</td>
                      <td className="py-2 pr-4">
                        {qty(effReserved(s))}
                        {Number(s.reservation_shortfall ?? 0) > 0 && (
                          <span className="ml-1 text-amber-700" title="Reserved exceeds this receipt's remaining stock after a correction">
                            (short {qty(s.reservation_shortfall)})
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-4 font-medium">{qty(effAvailable(s))}</td>
                      <td className="py-2 pr-4 text-slate-500">{s.link_gap ?? 'Linked'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={`mt-3 text-[11px] ${reconciles ? 'text-green-700' : 'text-amber-700'}`}>
              {!hasReserved
                ? 'Item Reserved Stock is unavailable, so the receipt total cannot be reconciled.'
                : reconciles
                  ? `Reserved Stock reconciles: receipts total ${qty(sourceReserved)}, equal to the item Reserved Stock.`
                  : `Reserved Stock does not reconcile: receipts total ${qty(sourceReserved)}, item shows ${qty(itemReserved)}. Reservations made outside tracked receipts are not itemised.`}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
