'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Loader2, AlertCircle, PackagePlus, CheckCircle2 } from 'lucide-react'
import {
  getUomDecimals,
  describeUomRule,
  validateQuantity,
  validateAsOnDate,
  todayIso,
  dateIsoFromTimestamp,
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
  created_at?: string | null
  store_location_id: string | null
  store_location_name: string | null
}

export function EnterOpeningStockForm({ itemId }: { itemId: string }) {
  const router = useRouter()
  const { data, isLoading, error } = useSWR<{ item: ItemLite }>(
    `/api/inventory/items/${itemId}`,
    fetcher,
  )

  const [openingQuantity, setOpeningQuantity] = useState('')
  const [asOnDate, setAsOnDate] = useState(() => todayIso())
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const item = data?.item
  const decimals = getUomDecimals(item?.uom_abbr, item?.uom_name)
  const minDate = dateIsoFromTimestamp(item?.created_at) ?? undefined

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaveError(null)

    const qtyCheck = validateQuantity(openingQuantity, decimals, 'Opening Quantity', item?.uom_abbr ?? item?.uom_name)
    if (!qtyCheck.ok) {
      setSaveError(qtyCheck.error)
      return
    }
    const qty = qtyCheck.value
    const dateCheck = validateAsOnDate(asOnDate, item?.created_at)
    if (!dateCheck.ok) {
      setSaveError(dateCheck.error)
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`/api/inventory/items/${itemId}/opening-stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opening_quantity: qty,
          as_on_date: asOnDate,
          store_location_id: item?.store_location_id ?? null,
          comment: comment.trim() || null,
        }),
      })
      if (!res.ok) {
        const j = await res.json()
        throw new Error(j.error ?? 'Failed to post opening stock.')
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

  return (
    <div className="max-w-xl space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href={`/dashboard/inventory-master/${itemId}`} className="flex items-center gap-1 hover:text-slate-700 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          {item.item_code}
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">Enter Opening Stock</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl px-6 py-5">
        <div className="flex items-center gap-2 mb-1">
          <PackagePlus className="w-5 h-5 text-blue-600" />
          <h1 className="text-lg font-bold text-slate-900">Enter Opening Stock</h1>
        </div>
        <p className="text-xs text-slate-500 mb-5">
          Records the starting quantity for this item. Current Stock is a read-only result of this and all later transactions.
        </p>

        {/* Read-only item context */}
        <div className="grid grid-cols-3 gap-4 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 mb-5">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">Item Code</p>
            <p className="text-sm font-medium text-slate-800">{item.item_code}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">Item Name</p>
            <p className="text-sm font-medium text-slate-800">{item.item_name}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">UOM</p>
            <p className="text-sm font-medium text-slate-800">{item.uom_abbr ?? item.uom_name ?? '—'}</p>
          </div>
          {item.store_location_name && (
            <div className="col-span-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">Store / Location</p>
              <p className="text-sm font-medium text-slate-800">{item.store_location_name}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Opening Quantity <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step={decimals === 0 ? '1' : `0.${'0'.repeat(decimals - 1)}1`}
              value={openingQuantity}
              onChange={e => setOpeningQuantity(e.target.value)}
              placeholder={decimals === 0 ? '0' : `0.${'0'.repeat(decimals)}`}
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              {item.uom_abbr ?? item.uom_name ?? 'This UOM'}: {describeUomRule(decimals)}.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              As On Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              min={minDate}
              max={todayIso()}
              value={asOnDate}
              onChange={e => setAsOnDate(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Comment</label>
            <textarea
              value={comment}
              onChange={e => setComment(e.target.value)}
              rows={2}
              placeholder="Optional"
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          {saveError && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{saveError}</p>
          )}
          {success && (
            <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> Opening stock posted successfully.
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
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Post Opening Stock
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
