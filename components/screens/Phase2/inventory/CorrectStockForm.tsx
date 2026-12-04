'use client'

import React, { useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Loader2, AlertCircle, ClipboardEdit, CheckCircle2 } from 'lucide-react'
import {
  getUomDecimals,
  describeUomRule,
  validateQuantity,
  formatQuantity,
  roundStock,
  todayIso,
  REACTIVATE_BEFORE_CORRECTION_MESSAGE,
} from '@/lib/inventory/stock-rules'

const fetcher = (url: string) =>
  fetch(url).then(r => {
    if (!r.ok) throw new Error('Not found')
    return r.json()
  })

interface ItemLite {
  id: string
  item_code: string
  item_name: string
  uom_abbr: string | null
  uom_name: string | null
  current_stock: number
  status?: string | null
  created_at?: string | null
}

interface SourceRow {
  id: string
  grn_number: string | null
  heat_no: string | null
  current_qty: number
  eff_current_qty?: number | null
  eff_reserved_qty?: number | null
  original_material_qty?: number | null
  link_gap?: string | null
}

export function CorrectStockForm({ itemId }: { itemId: string }) {
  const router = useRouter()
  const { data, isLoading, error } = useSWR<{ item: ItemLite }>(
    `/api/inventory/items/${itemId}`,
    fetcher,
  )

  const { data: srcData, error: srcError, isLoading: srcLoading } = useSWR<{ sources: SourceRow[] }>(
    `/api/inventory/items/${itemId}/stock-sources`,
    fetcher,
    { revalidateOnFocus: false },
  )
  const [allocations, setAllocations] = useState<Record<string, string>>({})
  const requestKey = useRef<string>(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
  )

  const [actualStock, setActualStock] = useState('')
  const [correctionDate, setCorrectionDate] = useState(() => todayIso())
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const item = data?.item
  const decimals = getUomDecimals(item?.uom_abbr, item?.uom_name)
  const isInactive = String(item?.status ?? '').toLowerCase() === 'inactive'

  const difference = useMemo(() => {
    if (!item || actualStock === '') return null
    const actual = parseFloat(actualStock)
    if (Number.isNaN(actual)) return null
    return roundStock(actual - Number(item.current_stock))
  }, [item, actualStock])

  const sources = srcData?.sources ?? []
  const effCurrent = (s: SourceRow) => Number(s.eff_current_qty ?? s.current_qty ?? 0)
  const openingBalance = item
    ? Math.max(0, roundStock(Number(item.current_stock) - sources.reduce((sum, s) => sum + effCurrent(s), 0)))
    : 0
  const isReduction = difference !== null && difference < 0
  const isIncrease = difference !== null && difference > 0
  const needsAllocation = difference !== null && difference !== 0
  const allocatedTotal = roundStock(
    Object.values(allocations).reduce((sum, v) => sum + (parseFloat(v) > 0 ? parseFloat(v) : 0), 0),
  )

  function buildAllocations() {
    return Object.entries(allocations)
      .filter(([, v]) => parseFloat(v) > 0)
      .map(([key, v]) =>
        key === 'opening'
          ? { kind: 'opening', stock_source_id: null, qty: roundStock(parseFloat(v)) }
          : { kind: 'receipt', stock_source_id: key, qty: roundStock(parseFloat(v)) },
      )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaveError(null)

    if (isInactive) {
      setSaveError(REACTIVATE_BEFORE_CORRECTION_MESSAGE)
      return
    }

    const actualCheck = validateQuantity(actualStock, decimals, 'Actual Physical Stock', item?.uom_abbr ?? item?.uom_name)
    if (!actualCheck.ok) {
      setSaveError(actualCheck.error)
      return
    }
    const actual = actualCheck.value
    if (!reason.trim()) {
      setSaveError('Reason for Correction is required.')
      return
    }
    if (correctionDate !== todayIso()) {
      setSaveError('Correction Date must be today. Past or future dates are not allowed.')
      return
    }

    if (needsAllocation) {
      if (srcError || !srcData) {
        setSaveError('Stock sources could not be loaded, so the correction cannot be allocated. Nothing was posted.')
        return
      }
      if (allocatedTotal !== Math.abs(difference as number)) {
        setSaveError(
          `Allocated quantity (${formatQuantity(allocatedTotal, decimals)}) must equal the difference (${formatQuantity(Math.abs(difference as number), decimals)}).`,
        )
        return
      }
    }

    setSaving(true)
    try {
      const res = await fetch(`/api/inventory/items/${itemId}/correct-stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actual_physical_stock: actual,
          reason: reason.trim(),
          correction_date: correctionDate,
          allocations: needsAllocation ? buildAllocations() : [],
          request_key: requestKey.current,
        }),
      })
      if (!res.ok) {
        const j = await res.json()
        throw new Error(j.error ?? 'Failed to post stock correction.')
      }
      setSuccess(true)
      setTimeout(() => router.push(`/dashboard/inventory-master/${itemId}`), 1200)
    } catch (e: any) {
      setSaveError(e.message ?? 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        <span className="text-sm">Loading item...</span>
      </div>
    )
  }

  if (error || !item) {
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

  const uom = item.uom_abbr ?? item.uom_name ?? ''

  return (
    <div className="max-w-xl space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href={`/dashboard/inventory-master/${itemId}`} className="flex items-center gap-1 hover:text-slate-700 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          {item.item_code}
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">Correct Stock</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl px-6 py-5">
        <div className="flex items-center gap-2 mb-1">
          <ClipboardEdit className="w-5 h-5 text-blue-600" />
          <h1 className="text-lg font-bold text-slate-900">Correct Stock</h1>
        </div>
        <p className="text-xs text-slate-500 mb-5">
          Records the difference between the system balance and the actual physical count as a stock-adjustment transaction. The original opening-stock entry is never overwritten or deleted.
        </p>

        <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 mb-5">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">Item</p>
            <p className="text-sm font-medium text-slate-800">{item.item_code} — {item.item_name}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">System Current Stock</p>
            <p className="text-sm font-medium text-slate-800">{formatQuantity(item.current_stock, decimals)} {uom}</p>
          </div>
        </div>

        {isInactive && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-4">
            {REACTIVATE_BEFORE_CORRECTION_MESSAGE}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Actual Physical Stock <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step={decimals === 0 ? '1' : `0.${'0'.repeat(decimals - 1)}1`}
              value={actualStock}
              onChange={e => setActualStock(e.target.value)}
              placeholder={decimals === 0 ? '0' : `0.${'0'.repeat(decimals)}`}
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              {uom || 'This UOM'}: {describeUomRule(decimals)}.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Difference</label>
            <p className={`text-sm font-semibold px-3 py-2 border rounded-md ${
              difference === null ? 'text-slate-400 border-slate-200 bg-slate-50'
              : difference === 0 ? 'text-slate-600 border-slate-200 bg-slate-50'
              : difference > 0 ? 'text-green-700 border-green-200 bg-green-50'
              : 'text-red-700 border-red-200 bg-red-50'
            }`}>
              {difference === null ? '—' : `${difference > 0 ? '+' : ''}${formatQuantity(difference, decimals)} ${uom}`}
            </p>
          </div>

          {needsAllocation && (
            <div className="border border-slate-200 rounded-lg px-4 py-3 space-y-2">
              <p className="text-xs font-medium text-slate-700">
                Allocate the {isReduction ? 'reduction' : 'increase'} to the stock source it applies to
              </p>
              <p className="text-[11px] text-slate-500">
                Allocations must total {formatQuantity(Math.abs(difference as number), decimals)} {uom}.
                {isIncrease && ' Stock can only be added to a source with a known, approved origin.'}
              </p>
              {srcLoading ? (
                <p className="text-xs text-slate-400">Loading stock sources…</p>
              ) : srcError ? (
                <p className="text-xs text-red-600">Stock sources could not be loaded. The correction cannot be posted.</p>
              ) : (
                <div className="space-y-2">
                  {sources.map(s => {
                    const current = effCurrent(s)
                    const blocked = isIncrease && !!s.link_gap
                    const showable = isIncrease || current > 0
                    if (!showable) return null
                    const max = isReduction
                      ? current
                      : s.original_material_qty != null
                        ? Math.max(0, roundStock(Number(s.original_material_qty) - current))
                        : undefined
                    return (
                      <div key={s.id} className="flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 truncate">
                            {s.grn_number ?? 'Receipt'}{s.heat_no ? ` / Heat ${s.heat_no}` : ''}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Remaining {formatQuantity(current, decimals)} {uom}
                            {blocked ? ` — ${s.link_gap}` : ''}
                          </p>
                        </div>
                        <input
                          type="number"
                          min="0"
                          max={max}
                          step={decimals === 0 ? '1' : `0.${'0'.repeat(decimals - 1)}1`}
                          disabled={blocked || (max !== undefined && max <= 0)}
                          value={allocations[s.id] ?? ''}
                          onChange={e => setAllocations(prev => ({ ...prev, [s.id]: e.target.value }))}
                          aria-label={`Quantity for ${s.grn_number ?? 'receipt'}`}
                          className="w-28 border border-slate-300 rounded-md px-2 py-1 text-xs text-right disabled:bg-slate-50 disabled:text-slate-400"
                        />
                      </div>
                    )
                  })}
                  {(isIncrease || openingBalance > 0) && (
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-medium text-slate-800">Opening stock (no receipt)</p>
                        <p className="text-[11px] text-slate-500">
                          Held without a receipt: {formatQuantity(openingBalance, decimals)} {uom}
                        </p>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={isReduction ? openingBalance : undefined}
                        step={decimals === 0 ? '1' : `0.${'0'.repeat(decimals - 1)}1`}
                        value={allocations.opening ?? ''}
                        onChange={e => setAllocations(prev => ({ ...prev, opening: e.target.value }))}
                        aria-label="Quantity for opening stock"
                        className="w-28 border border-slate-300 rounded-md px-2 py-1 text-xs text-right"
                      />
                    </div>
                  )}
                  <p
                    className={`text-[11px] font-medium ${
                      allocatedTotal === Math.abs(difference as number) ? 'text-green-700' : 'text-amber-700'
                    }`}
                  >
                    Allocated {formatQuantity(allocatedTotal, decimals)} of {formatQuantity(Math.abs(difference as number), decimals)} {uom}
                  </p>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Reason for Correction <span className="text-red-500">*</span>
            </label>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              rows={2}
              placeholder="e.g. Physical stock count variance"
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Correction Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={correctionDate}
              readOnly
              aria-readonly="true"
              tabIndex={-1}
              className="w-full border border-slate-200 bg-slate-50 rounded-md px-3 py-2 text-sm text-slate-600 cursor-not-allowed focus:outline-none"
            />
            <p className="text-[11px] text-slate-400 mt-1">Set automatically to today.</p>
          </div>

          {saveError && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{saveError}</p>
          )}
          {success && (
            <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> Stock correction posted successfully.
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Link
              href={`/dashboard/inventory-master/${itemId}`}
              className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saving || isInactive}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Post Correction
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
