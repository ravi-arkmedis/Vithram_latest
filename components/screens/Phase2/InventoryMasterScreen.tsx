'use client'

import React, { useState, useMemo, useEffect, useCallback } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ShoppingCart,
  AlertTriangle,
  Search,
  RotateCcw,
  Download,
  Plus,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  Eye,
  Pencil,
  ChevronRight as CollapseIcon,
  Loader2,
  Link2,
  X,
  Check,
  PackagePlus,
  ClipboardEdit,
  History,
  Upload,
  Power,
} from 'lucide-react'
import { formatQty, getQtyRuleForUom, isInactiveLike } from '@/lib/inventory/item-rules'
import { STOCK_LEVEL_LABELS, STOCK_LEVEL_STATUSES, type StockLevelStatus } from '@/lib/inventory/stock-level-status'
import { StageRecordsPanel } from '@/components/screens/Phase2/inventory/StageRecordsPanel'
import { WipPanel } from '@/components/screens/Phase2/inventory/WipPanel'
import { StockDetailPanel, type StockScope } from '@/components/screens/Phase2/inventory/StockDetailPanel'

// ─── Types ─────────────────────────────────────────────────────────────────────

type ItemStatus = StockLevelStatus | null

interface InventoryItem {
  id: string
  item_code: string
  item_name: string
  level: number
  parent_id: string | null
  status: string
  current_stock: number
  reserved_stock: number
  available_stock: number
  min_level: number
  max_level: number
  reorder_level: number
  unit_price: number
  supplier: string | null
  item_status: ItemStatus
  suggested_qty: number
  est_value: number
  item_type_name: string | null
  category_name: string | null
  uom_abbr: string | null
  uom_name: string | null
  fulfillment_name: string | null
  opening_stock_eligible?: boolean
  store_location_name: string | null
  on_order_qty?: number | null
  pending_qc_qty?: number | null
  ready_for_stores_qty?: number | null
  wip_qty?: number | null
  stock_display?: { available: number | null; reserved: number | null; current: number | null }
}

type StageKey = 'on_order' | 'pending_qc' | 'ready_for_stores'

const STAGE_LABELS: Record<StageKey, string> = {
  on_order: 'On Order',
  pending_qc: 'Pending QC',
  ready_for_stores: 'Ready for Stores',
}

function qtyText(item: InventoryItem, value: number | null | undefined): string {
  return formatQty(value ?? 0, getQtyRuleForUom(item.uom_abbr, item.uom_name))
}

// A missing or invalid stock value is shown as an unavailable dash, never as zero.
function StockQty({ item, value }: { item: InventoryItem; value: number | null | undefined }) {
  if (value === null || value === undefined) {
    return <span className="text-gray-400" title="Unavailable">—</span>
  }
  return <>{qtyText(item, value)}</>
  }

  function StockLink({
    item,
    value,
    scope,
    onOpen,
  }: {
    item: InventoryItem
    value: number | null | undefined
    scope: StockScope
    onOpen: (s: { item: InventoryItem; scope: StockScope }) => void
  }) {
    if (value === null || value === undefined) return <StockQty item={item} value={value} />
    return (
      <button
        type="button"
        onClick={() => onOpen({ item, scope })}
        className="hover:underline"
        title={`View ${scope.charAt(0).toUpperCase() + scope.slice(1)} Stock details`}
      >
        {qtyText(item, value)}
      </button>
    )
  }


interface Stats {
  below_min_count: number
  critical_count: number
}

interface StatusImpactRef {
  kind: string
  ref: string
  status: string | null
  active: boolean
}

interface StatusImpactResponse {
  status: string
  impact: {
    current_stock: number
    active_references: StatusImpactRef[]
    historical_references: StatusImpactRef[]
    blocked: boolean
    block_reasons: string[]
  }
  history: { id: string; from_status: string | null; to_status: string; reason: string; changed_by_name: string | null; changed_at: string }[]
}

interface LookupOption {
  id: string
  name: string
  sort_order: number
}

interface Product {
  id: string
  product_code: string
  product_name: string
  product_family: string | null
  status: string
}

interface ProductLink {
  id: string
  item_id: string
  quantity: number
}

// ─── SWR fetcher ───────────────────────────────────────────────────────────────

const fetcher = (url: string) =>
  fetch(url).then(r => {
    if (!r.ok) throw new Error('Request failed')
    return r.json()
  })

// ─── Helpers ───────────────────────────────────────────────────────────────────

function fmt3(n: number): string {
  return Number(n ?? 0).toFixed(3)
}

function fmtIndian(n: number): string {
  const fixed = Number(n ?? 0).toFixed(2)
  const [intPart, decPart] = fixed.split('.')
  if (intPart.length <= 3) return intPart + '.' + decPart
  const lastThree = intPart.slice(-3)
  const rest = intPart.slice(0, -3)
  const formattedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')
  return formattedRest + ',' + lastThree + '.' + decPart
}

// The only order-creation action offered is the one matching the Item's saved Preferred
// Fulfillment Method: Purchase -> Create PO, either Production method -> Create WO.
function orderAction(item: InventoryItem): 'Create PO' | 'Create WO' | null {
  const f = (item.fulfillment_name ?? '').trim().toLowerCase()
  if (f === 'purchase') return 'Create PO'
  if (f.startsWith('production')) return 'Create WO'
  return null
}

function primaryAction(item: InventoryItem): string {
  return orderAction(item) ?? 'View Item'
}

// ─── Status Badge ──────────────────────────────────────────────────────────────

const STOCK_LEVEL_STYLE: Record<StockLevelStatus, { bg: string; text: string; dot: string }> = {
  below_min: { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500' },
  at_min: { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-500' },
  below_reorder: { bg: 'bg-amber-100', text: 'text-amber-800', dot: 'bg-amber-500' },
  at_reorder: { bg: 'bg-blue-100', text: 'text-blue-700', dot: 'bg-blue-500' },
  adequate: { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500' },
  at_max: { bg: 'bg-teal-100', text: 'text-teal-700', dot: 'bg-teal-500' },
  over_stock: { bg: 'bg-purple-100', text: 'text-purple-700', dot: 'bg-purple-500' },
}

function StatusBadge({ status }: { status: ItemStatus }) {
  if (status === null) return <span className="text-gray-400" title="Stock level unavailable or invalid thresholds">—</span>
  const style = STOCK_LEVEL_STYLE[status]
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${style.bg} ${style.text} whitespace-nowrap`}>
      {STOCK_LEVEL_LABELS[status]}
    </span>
  )
}

function stockColour(status: ItemStatus): string {
  if (status === 'below_min') return 'text-red-600 font-semibold'
  if (status === 'below_reorder' || status === 'at_min') return 'text-orange-500 font-semibold'
  return 'text-gray-800'
}

// ─── Action Dropdown ──────────────────────────────────────────────────────────

const ORDER_ACTION_ICON = <FileText className="w-3.5 h-3.5" />

const COMMON_DROPDOWN_ACTIONS = [
  { label: 'View Item', icon: <Eye className="w-3.5 h-3.5" /> },
  { label: 'Edit Item', icon: <Pencil className="w-3.5 h-3.5" /> },
  { label: 'Correct Stock', icon: <ClipboardEdit className="w-3.5 h-3.5" /> },
  { label: 'View Stock History', icon: <History className="w-3.5 h-3.5" /> },
]

const OPENING_STOCK_ACTION = { label: 'Enter Opening Stock', icon: <PackagePlus className="w-3.5 h-3.5" /> }

// Map action label → destination path
function actionPath(label: string, item: InventoryItem): string {
  const base = new URLSearchParams({
    item_code: item.item_code,
    item_name: item.item_name,
    uom: item.uom_abbr ?? '',
    qty: String(item.suggested_qty > 0 ? item.suggested_qty : 1),
    inventory_item_id: item.id,
  })
  if (label === 'Create PO') return `/dashboard/purchase-order/create?${base}`
  if (label === 'Create WO') return `/dashboard/work-orders/create?${base}`
  if (label === 'View Item') return `/dashboard/inventory-master/${item.id}`
  if (label === 'Edit Item') return `/dashboard/inventory-master/${item.id}/edit`
  if (label === 'Enter Opening Stock') return `/dashboard/inventory-master/${item.id}/opening-stock`
  if (label === 'Correct Stock') return `/dashboard/inventory-master/${item.id}/correct-stock`
  if (label === 'View Stock History') return `/dashboard/inventory-master/${item.id}/stock-history`
  return '#'
  }

// Inactive items stay viewable/editable but cannot be used for new purchasing, production or stock actions.
const INACTIVE_DROPDOWN_ACTIONS = [
  { label: 'View Item', icon: <Eye className="w-3.5 h-3.5" /> },
  { label: 'Edit Item', icon: <Pencil className="w-3.5 h-3.5" /> },
  { label: 'View Stock History', icon: <History className="w-3.5 h-3.5" /> },
]

function isInactive(item: { status: string }): boolean {
  return isInactiveLike(item.status)
}

interface ActionCellProps {
  item: InventoryItem
  isSubItem: boolean
  activeDropdown: string | null
  setActiveDropdown: (id: string | null) => void
  router: ReturnType<typeof useRouter>
  onChangeStatus: (item: InventoryItem) => void
}

function ActionCell({ item, isSubItem, activeDropdown, setActiveDropdown, router, onChangeStatus }: ActionCellProps) {
  const inactive = isInactive(item)
  const order = inactive ? null : orderAction(item)
  const actions = inactive
    ? INACTIVE_DROPDOWN_ACTIONS
    : [
        ...(order ? [{ label: order, icon: ORDER_ACTION_ICON }] : []),
        ...COMMON_DROPDOWN_ACTIONS.slice(0, 2),
        ...(item.opening_stock_eligible ? [OPENING_STOCK_ACTION] : []),
        ...COMMON_DROPDOWN_ACTIONS.slice(2),
      ]
  const primary = inactive ? 'View Item' : primaryAction(item)
  const isOpen = activeDropdown === item.id

  function navigate(label: string) {
    setActiveDropdown(null)
    const path = actionPath(label, item)
    if (path !== '#') router.push(path)
  }

  return (
    <div className="flex items-center justify-center" data-inv-dropdown="">
      <button
        onClick={() => navigate(primary)}
        className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-l border-r border-blue-500 transition-colors whitespace-nowrap"
      >
        {primary}
      </button>
      <div className="relative">
        <button
          onClick={() => setActiveDropdown(isOpen ? null : item.id)}
          className="px-2 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-r transition-colors"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        {isOpen && (
          <div className="absolute right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-30 w-36 py-1">
            {actions.map(act => (
              <button
                key={act.label}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors"
                onClick={() => navigate(act.label)}
              >
                {act.icon}
                {act.label}
              </button>
            ))}
            <button
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors border-t border-gray-100"
              onClick={() => { setActiveDropdown(null); onChangeStatus(item) }}
            >
              <Power className="w-3.5 h-3.5" />
              {inactive ? 'Reactivate' : 'Deactivate'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Change Status (Activate / Deactivate) Dialog ──────────────────────────────

interface StatusDialogProps {
  item: InventoryItem | null
  onClose: () => void
  onDone: () => void
}

function ChangeStatusDialog({ item, onClose, onDone }: StatusDialogProps) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setReason('')
    setError(null)
    setSaving(false)
  }, [item?.id])

  const { data, isLoading } = useSWR<StatusImpactResponse>(
    item ? `/api/inventory/items/${item.id}/status` : null,
    fetcher,
    { revalidateOnFocus: false },
  )

  if (!item) return null

  const deactivating = !isInactive(item)
  const nextStatus = deactivating ? 'inactive' : 'active'
  const impact = data?.impact
  const blocked = deactivating && !!impact?.blocked
  const canSubmit = !saving && !isLoading && !!reason.trim() && !blocked

  async function submit() {
    if (!item) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/inventory/items/${item.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, reason: reason.trim() }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error ?? 'Could not change the item status.')
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the item status.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={deactivating ? 'Deactivate item' : 'Reactivate item'}
    >
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200">
          <h2 className="text-base font-semibold text-slate-800">
            {deactivating ? 'Deactivate' : 'Reactivate'} item
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3 text-sm text-gray-700">
          <p>
            <span className="font-mono font-semibold">{item.item_code}</span> — {item.item_name}
          </p>

          {isLoading && (
            <p className="flex items-center gap-2 text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Checking linked documents…
            </p>
          )}

          {deactivating && impact && (
            <>
              {blocked && (
                <div className="border border-red-200 bg-red-50 text-red-700 rounded px-3 py-2 text-xs space-y-1">
                  {impact.block_reasons.map(r => <p key={r}>{r}</p>)}
                </div>
              )}
              {impact.active_references.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-600 mb-1">Active dependencies</p>
                  <ul className="text-xs space-y-0.5">
                    {impact.active_references.map(r => (
                      <li key={`${r.kind}-${r.ref}`}>{r.kind} {r.ref}{r.status ? ` (${r.status})` : ''}</li>
                    ))}
                  </ul>
                </div>
              )}
              {impact.historical_references.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-600 mb-1">Historical links (informational)</p>
                  <ul className="text-xs space-y-0.5 text-gray-500">
                    {impact.historical_references.map(r => (
                      <li key={`${r.kind}-${r.ref}`}>{r.kind} {r.ref}{r.status ? ` (${r.status})` : ''}</li>
                    ))}
                  </ul>
                </div>
              )}
              {!blocked && (
                <p className="text-xs text-gray-500">
                  Inactive items remain visible and keep their stock and history, but cannot be used for new purchasing, production or stock actions.
                </p>
              )}
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Reason <span className="text-red-500">*</span>
            </label>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              rows={3}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder={deactivating ? 'Why is this item being deactivated?' : 'Why is this item being reactivated?'}
            />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-200">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!canSubmit}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {deactivating ? 'Deactivate' : 'Reactivate'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Assign to Product Modal ───────────────────────────────────────────────────

interface AssignModalProps {
  open: boolean
  onClose: () => void
  allItems: InventoryItem[]
}

function AssignToProductModal({ open, onClose, allItems }: AssignModalProps) {
  const [selectedProductId, setSelectedProductId] = useState<string>('')
  const [checkedItemIds, setCheckedItemIds] = useState<Set<string>>(new Set())
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState(false)

  // Fetch products
  const { data: productsData } = useSWR<{ products: Product[] }>(
    open ? '/api/admin/products' : null,
    fetcher,
  )
  const products = productsData?.products ?? []

  // Fetch existing links when a product is selected
  const { data: linksData, mutate: mutateLinks } = useSWR<{ links: ProductLink[] }>(
    selectedProductId ? `/api/inventory/product-links?product_id=${selectedProductId}` : null,
    fetcher,
  )

  // Pre-check already-linked items and load their quantities
  useEffect(() => {
    if (!linksData) return
    setCheckedItemIds(new Set(linksData.links.map(l => l.item_id)))
    const qMap: Record<string, number> = {}
    linksData.links.forEach((l: ProductLink) => { qMap[l.item_id] = l.quantity ?? 1 })
    setQuantities(qMap)
  }, [linksData])

  // Reset when product changes
  useEffect(() => {
    setCheckedItemIds(new Set())
    setQuantities({})
    setSaveError(null)
    setSaveSuccess(false)
  }, [selectedProductId])

  // Root-level items only for the modal list
  const rootItems = useMemo(
    () => allItems.filter(i => i.parent_id === null),
    [allItems],
  )

  function toggleItem(id: string) {
    setCheckedItemIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
        setQuantities(q => ({ ...q, [id]: q[id] ?? 1 }))
      }
      return next
    })
  }

  async function handleSave() {
    if (!selectedProductId) return
    setSaving(true)
    setSaveError(null)
    setSaveSuccess(false)

    try {
      const currentLinkedIds = new Set((linksData?.links ?? []).map((l: ProductLink) => l.item_id))
      const toUpsert = [...checkedItemIds] // upsert covers both new additions and quantity updates
      const toRemove = [...currentLinkedIds].filter(id => !checkedItemIds.has(id))

      if (toUpsert.length > 0) {
        const res = await fetch('/api/inventory/product-links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_id: selectedProductId,
            items: toUpsert.map(id => ({ item_id: id, quantity: quantities[id] ?? 1 })),
          }),
        })
        if (!res.ok) {
          const j = await res.json()
          throw new Error(j.error ?? 'Failed to save links.')
        }
      }

      if (toRemove.length > 0) {
        const res = await fetch('/api/inventory/product-links', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ product_id: selectedProductId, item_ids: toRemove }),
        })
        if (!res.ok) {
          const j = await res.json()
          throw new Error(j.error ?? 'Failed to remove links.')
        }
      }

      await mutateLinks()
      setSaveSuccess(true)
      setTimeout(() => setSaveSuccess(false), 2000)
    } catch (e: any) {
      setSaveError(e.message ?? 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* backdrop */}
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
      />

      {/* panel */}
      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">

        {/* header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <Link2 className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-800">Assign Items to Product</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-100 text-gray-500 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">

          {/* product picker */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Select Product</label>
            <select
              value={selectedProductId}
              onChange={e => setSelectedProductId(e.target.value)}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">-- Select a product --</option>
              {products.filter(p => p.status === 'active').map(p => (
                <option key={p.id} value={p.id}>
                  {p.product_code} — {p.product_name}
                  {p.product_family ? ` (${p.product_family})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* item checklist — only shown once a product is selected */}
          {selectedProductId && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-gray-600">
                  Select items to link to this product
                </p>
                <span className="text-xs text-gray-400">{checkedItemIds.size} selected</span>
              </div>

              {rootItems.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">No inventory items found.</p>
              ) : (
                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-72 overflow-y-auto">
                  {rootItems.map(item => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50"
                    >
                      <input
                        type="checkbox"
                        checked={checkedItemIds.has(item.id)}
                        onChange={() => toggleItem(item.id)}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <span className="text-xs font-medium text-blue-600 w-20 shrink-0">{item.item_code}</span>
                      <span className="text-xs text-gray-800 flex-1">{item.item_name}</span>
                      {item.item_type_name && (
                        <span className="text-[10px] text-gray-400 shrink-0">{item.item_type_name}</span>
                      )}
                      {checkedItemIds.has(item.id) && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-gray-500 whitespace-nowrap">Qty:</span>
                          <input
                            type="number"
                            min="0.001"
                            step="0.001"
                            value={quantities[item.id] ?? 1}
                            onChange={e =>
                              setQuantities(q => ({ ...q, [item.id]: parseFloat(e.target.value) || 1 }))
                            }
                            onClick={e => e.stopPropagation()}
                            className="w-16 border border-gray-300 rounded px-1.5 py-0.5 text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* error / success */}
          {saveError && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{saveError}</p>
          )}
          {saveSuccess && (
            <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" /> Links saved successfully.
            </p>
          )}
        </div>

        {/* footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-gray-200">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
          >
            Close
          </button>
          <button
            onClick={handleSave}
            disabled={!selectedProductId || saving}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Links
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Component ────────────────────────────────────────────────────────────

export function InventoryMasterScreen() {
  const router = useRouter()

  // ── Filter / search state ───────────────────────────────────���─────────────
  const [searchInput, setSearchInput] = useState('')
  const [showFilter, setShowFilter] = useState<StockLevelStatus | 'all'>('all')
  const [itemTypeFilter, setItemTypeFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [storeLocFilter, setStoreLocFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active')
  const [fulfillmentFilter, setFulfillmentFilter] = useState('all')
  const [statusDialogItem, setStatusDialogItem] = useState<InventoryItem | null>(null)
  const [stagePanel, setStagePanel] = useState<{ item: InventoryItem; stage: StageKey } | null>(null)
  const [stockPanel, setStockPanel] = useState<{ item: InventoryItem; scope: StockScope } | null>(null)
  const [wipItemId, setWipItemId] = useState<string | null>(null)

  // The open WIP sidebar is mirrored in the URL (?wip=<item id>) so returning from Work Order Operations,
  // or the browser Back button, restores the same Item and sidebar.
  const setWipParam = useCallback((id: string | null) => {
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('wip', id)
    else url.searchParams.delete('wip')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }, [])
  const openWipPanel = useCallback((id: string) => {
    setWipItemId(id)
    setWipParam(id)
  }, [setWipParam])
  const closeWipPanel = useCallback(() => {
    setWipItemId(null)
    setWipParam(null)
  }, [setWipParam])
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('wip')
    if (id) setWipItemId(id)
  }, [])

  // Applied filters (only update when Search button clicked)
  const [appliedParams, setAppliedParams] = useState<{
    search: string
    item_type_id: string
    category_id: string
    store_location_id: string
    status: 'active' | 'inactive' | 'all'
  }>({ search: '', item_type_id: '', category_id: '', store_location_id: '', status: 'active' })

  // ── Table / UI state ──────────────────────────────────────────────────────
  const [currentPage, setCurrentPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set())
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null)
  const [showAssignModal, setShowAssignModal] = useState(false)

  // ── Close dropdown on outside click ──────────────────────────────────────
  useEffect(() => {
    if (!activeDropdown) return
    function handler(e: MouseEvent) {
      if (!(e.target as Element).closest('[data-inv-dropdown]')) {
        setActiveDropdown(null)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [activeDropdown])

  // ── Build SWR key from applied params ─────────────────────────────────────
  const itemsKey = useMemo(() => {
    const p = new URLSearchParams()
    if (appliedParams.search) p.set('search', appliedParams.search)
    if (appliedParams.item_type_id) p.set('item_type_id', appliedParams.item_type_id)
    if (appliedParams.category_id) p.set('category_id', appliedParams.category_id)
    if (appliedParams.store_location_id) p.set('store_location_id', appliedParams.store_location_id)
    p.set('status', appliedParams.status)
    p.set('sort', 'recent')
    const qs = p.toString()
    return `/api/inventory/items${qs ? `?${qs}` : ''}`
  }, [appliedParams])

  // ── SWR: items + stats ────────────────────────────────────────────────────
  const { data: itemsData, isLoading: itemsLoading, error: itemsError } =
    useSWR<{ items: InventoryItem[]; stats: Stats; stage_error?: boolean; jo_stage_error?: boolean; wip_error?: boolean }>(itemsKey, fetcher)

  // ── SWR: lookup tables for filter dropdowns ───────────────────────────────
  const { data: typesData } = useSWR<{ items: LookupOption[] }>('/api/inventory/lookup/item-types', fetcher)
  const { data: catData } = useSWR<{ items: LookupOption[] }>('/api/inventory/lookup/categories', fetcher)
  const { data: locData } = useSWR<{ items: LookupOption[] }>('/api/inventory/lookup/store-locations', fetcher)

  const itemTypes = typesData?.items ?? []
  const categories = catData?.items ?? []
  const storeLocations = locData?.items ?? []

  const allItems: InventoryItem[] = itemsData?.items ?? []
  const stats: Stats | null = itemsData?.stats ?? null

  // ── Build children map ──────────────────────────────���─���───────────────────
  const childrenMap = useMemo(() => {
    const map = new Map<string, InventoryItem[]>()
    for (const item of allItems) {
      if (item.parent_id) {
        const arr = map.get(item.parent_id) ?? []
        arr.push(item)
        map.set(item.parent_id, arr)
      }
    }
    return map
  }, [allItems])

  // ── Root items (parent_id === null) ────────��──────────────────────────────
  const rootItems = useMemo(
    () => allItems.filter(i => i.parent_id === null),
    [allItems],
  )

  // ── Client-side filtering of root items ───────────────────────────────────
  const filteredRoots = useMemo(() => {
    let list = rootItems

    // Exact Inventory Stock Level Status filter (independent of Active / Inactive).
    if (showFilter !== 'all') {
      list = list.filter(i => i.item_status === showFilter)
    }

    // Preferred Fulfillment Method filter (exact match on the three allowed methods)
    if (fulfillmentFilter !== 'all') {
      list = list.filter(i => i.fulfillment_name === fulfillmentFilter)
    }

    return list
  }, [rootItems, showFilter, fulfillmentFilter])

  // ── Pagination ───────────────────────────────────────────���─────────────────
  const totalRoots = filteredRoots.length
  const totalPages = Math.max(1, Math.ceil(totalRoots / perPage))
  const pagedRoots = filteredRoots.slice((currentPage - 1) * perPage, currentPage * perPage)

  // Reset to page 1 when filters change
  useEffect(() => { setCurrentPage(1) }, [showFilter, fulfillmentFilter, appliedParams])

  // ── Row selection helpers ──────────────────────────────────────────────────
  const toggleRow = useCallback((id: string) => {
    setSelectedRows(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const toggleAll = useCallback(() => {
    setSelectedRows(prev =>
      prev.size === pagedRoots.length
        ? new Set()
        : new Set(pagedRoots.map(i => i.id)),
    )
  }, [pagedRoots])

  const toggleExpand = useCallback((id: string) => {
    setExpandedRows(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // ── Handle search ──────────────────────────────────────────────────────────
  function handleSearch() {
    setAppliedParams({
      search: searchInput,
      item_type_id: itemTypeFilter,
      category_id: categoryFilter,
      store_location_id: storeLocFilter,
      status: statusFilter,
    })
  }

  function handleReset() {
    setSearchInput('')
    setItemTypeFilter('')
    setCategoryFilter('')
    setStoreLocFilter('')
    setStatusFilter('active')
    setFulfillmentFilter('all')
    setShowFilter('all')
    setAppliedParams({ search: '', item_type_id: '', category_id: '', store_location_id: '', status: 'active' })
  }

  // ── Render a single item row (root or sub) ───���────────────────────────────
  function renderItemRow(item: InventoryItem, isSubItem: boolean, depth: number) {
    const hasChildren = (childrenMap.get(item.id)?.length ?? 0) > 0
    const isExpanded = expandedRows.has(item.id)
    const indentPx = depth * 20

    return (
      <React.Fragment key={item.id}>
        <tr
          className={`border-b border-gray-100 transition-colors ${isSubItem ? 'bg-blue-50/40 hover:bg-blue-50' : 'hover:bg-gray-50'
            }`}
        >
          {/* checkbox */}
          <td className="px-3 py-2.5">
            {!isSubItem && (
              <input
                type="checkbox"
                checked={selectedRows.has(item.id)}
                onChange={() => toggleRow(item.id)}
                className="rounded border-gray-300"
              />
            )}
          </td>

          {/* item code */}
          <td className="px-3 py-2.5">
            <div className="flex items-center gap-1" style={{ paddingLeft: indentPx }}>
              {/* expand/collapse toggle */}
              {hasChildren && (
                <button
                  onClick={() => toggleExpand(item.id)}
                  className="text-gray-400 hover:text-gray-600 transition-colors shrink-0"
                >
                  <CollapseIcon
                    className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                  />
                </button>
              )}
              {!hasChildren && <span className="w-3.5 shrink-0" />}
              <Link
                href={`/dashboard/inventory-master/${item.item_code.toLowerCase().replace(/-/g, '')}`}
                className="text-blue-600 hover:underline font-medium text-xs whitespace-nowrap"
              >
                {item.item_code}
              </Link>
            </div>
          </td>

          {/* item name */}
          <td className="px-3 py-2.5 text-gray-800 text-xs max-w-[180px] truncate">{item.item_name}</td>

          {/* item type */}
          <td className="px-3 py-2.5 text-gray-800 text-xs max-w-[180px] truncate">{item.item_type_name}</td>

          {/* uom */}
          <td className="px-3 py-2.5 text-gray-600 text-xs">{item.uom_abbr ?? '—'}</td>

          {/* available stock (read-only: Current Stock - Reserved Stock) */}
          <td className="px-3 py-2.5 text-right text-xs text-gray-800">
            <StockLink item={item} value={item.stock_display?.available} scope="available" onOpen={setStockPanel} />
          </td>

          {/* reserved stock (read-only) */}
          <td className="px-3 py-2.5 text-right text-xs text-gray-800">
            <StockLink item={item} value={item.stock_display?.reserved} scope="reserved" onOpen={setStockPanel} />
          </td>

          {/* current stock */}
          <td className={`px-3 py-2.5 text-right text-xs ${stockColour(item.item_status)}`}>
            <button
              type="button"
              onClick={() => setStockPanel({ item, scope: 'current' })}
              className="hover:underline"
              title="View Current Stock details"
            >
              {qtyText(item, item.current_stock)}
            </button>
          </td>

          {/* receipt-stage quantities (read-only, open a supporting-records panel) */}
          {(['on_order', 'pending_qc', 'wip', 'ready_for_stores'] as (StageKey | 'wip')[]).map(stage => {
            if (stage === 'wip') {
              const wip = item.wip_qty
              return (
                <td key="wip" className="px-3 py-2.5 text-right text-xs">
                  {wip === null || wip === undefined ? (
                    <span className="text-gray-400" title="Unavailable">—</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openWipPanel(item.id)}
                      className={`hover:underline ${wip > 0 ? 'text-blue-600 font-medium' : 'text-gray-500'}`}
                      title="View Work In Progress details"
                    >
                      {qtyText(item, wip)}
                    </button>
                  )}
                </td>
              )
            }
            const value = item[`${stage}_qty` as 'on_order_qty' | 'pending_qc_qty' | 'ready_for_stores_qty']
            return (
              <td key={stage} className="px-3 py-2.5 text-right text-xs">
                {value === null || value === undefined ? (
                  <span className="text-gray-400">—</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStagePanel({ item, stage })}
                    className={`hover:underline ${value > 0 ? 'text-blue-600 font-medium' : 'text-gray-500'}`}
                    title={`View ${STAGE_LABELS[stage]} records`}
                  >
                    {qtyText(item, value)}
                  </button>
                )}
              </td>
            )
          })}

          {/* min level */}
          <td className="px-3 py-2.5 text-right text-gray-700 text-xs">{qtyText(item, item.min_level)}</td>

          {/* reorder level */}
          <td className="px-3 py-2.5 text-right text-gray-700 text-xs">{qtyText(item, item.reorder_level)}</td>

          {/* item status (Active / Inactive) */}
          <td className="px-3 py-2.5">
            <span
              className={`inline-block px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${
                isInactive(item) ? 'bg-gray-200 text-gray-600' : 'bg-green-100 text-green-700'
              }`}
            >
              {isInactive(item) ? 'Inactive' : item.status ? item.status.charAt(0).toUpperCase() + item.status.slice(1) : 'Active'}
            </span>
          </td>

          {/* stock level status badge */}
          <td className="px-3 py-2.5">
            <StatusBadge status={item.item_status} />
          </td>

          {/* preferred fulfillment method (read-only, saved value) */}
          <td className="px-3 py-2.5 text-gray-700 text-xs max-w-[160px] truncate">
            {item.fulfillment_name ?? '—'}
          </td>

          {/* action */}
          <td className="px-3 py-2.5">
            <ActionCell
              item={item}
              isSubItem={isSubItem}
              activeDropdown={activeDropdown}
              setActiveDropdown={setActiveDropdown}
              router={router}
              onChangeStatus={setStatusDialogItem}
            />
          </td>
        </tr>

        {/* render children recursively when expanded */}
        {hasChildren && isExpanded &&
          (childrenMap.get(item.id) ?? []).map(child =>
            renderItemRow(child, true, depth + 1),
          )
        }
      </React.Fragment>
    )
  }

  // ───���─────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">

      {/* ── Page header ───────────────────────────────────────────────���─────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Inventory Master</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage inventory items and stock levels</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAssignModal(true)}
            className="flex items-center gap-2 px-4 py-2 border border-blue-600 text-blue-600 hover:bg-blue-50 rounded-md text-sm font-medium transition-colors"
          >
            <Link2 className="w-4 h-4" />
            Assign to Product
          </button>
          <button
            onClick={() => router.push('/dashboard/inventory-master/import-items')}
            className="flex items-center gap-2 px-4 py-2 border border-blue-600 text-blue-600 hover:bg-blue-50 rounded-md text-sm font-medium transition-colors"
          >
            <Upload className="w-4 h-4" />
            Import / Update Items
          </button>
          <button
            onClick={() => router.push('/dashboard/inventory-master/import-opening-stock')}
            className="flex items-center gap-2 px-4 py-2 border border-blue-600 text-blue-600 hover:bg-blue-50 rounded-md text-sm font-medium transition-colors"
          >
            <Upload className="w-4 h-4" />
            Import Opening Stock
          </button>
          <button
            onClick={() => router.push('/dashboard/inventory-master/create')}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Item
          </button>
        </div>
      </div>

      {/* ── Stats cards ────────────────────────────────────────��────────────── */}
      <div className="grid grid-cols-2 gap-4">

        <div className="bg-white border border-gray-200 rounded-lg p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-6 h-6 text-red-500" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide leading-tight">TOTAL ITEMS BELOW MIN</p>
            <p className="text-[28px] font-bold text-slate-800 leading-tight">
              {itemsLoading ? <span className="text-lg text-gray-400">—</span> : (stats?.below_min_count ?? 0)}
            </p>
            <p className="text-xs text-gray-400">Items</p>
          </div>
        </div>

      </div>

      {/* ── Filters ─────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">

        {/* Row 1: dropdowns */}
        <div className="grid grid-cols-6 gap-3">

          {/* Store Location */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Store Location</label>
            <select
              value={storeLocFilter}
              onChange={e => setStoreLocFilter(e.target.value)}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All Locations</option>
              {storeLocations.map(o => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>

          {/* Item Type */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Item Type</label>
            <select
              value={itemTypeFilter}
              onChange={e => setItemTypeFilter(e.target.value)}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All Types</option>
              {itemTypes.map(o => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Category</label>
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All Categories</option>
              {categories.map(o => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>

          {/* Status (Active / Inactive) */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="all">All</option>
            </select>
          </div>

          {/* Preferred Fulfillment Method */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Fulfillment Method</label>
            <select
              value={fulfillmentFilter}
              onChange={e => setFulfillmentFilter(e.target.value)}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All</option>
              <option value="Purchase">Purchase</option>
              <option value="Production — In-House">Production — In-House</option>
              <option value="Production — Outsourced">Production — Outsourced</option>
            </select>
          </div>

          {/* Stock Level Status (maps to showFilter; separate from Active / Inactive) */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Stock Level Status</label>
            <select
              value={showFilter}
              onChange={e => setShowFilter(e.target.value as typeof showFilter)}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All</option>
              {STOCK_LEVEL_STATUSES.map(status => (
                <option key={status} value={status}>{STOCK_LEVEL_LABELS[status]}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: search + radios + buttons */}
        <div className="flex items-end gap-4">

          <div className="w-52 shrink-0">
            <label className="block text-xs font-medium text-gray-600 mb-1">Search Item</label>
            <input
              type="text"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
              placeholder="Item Code / Item Name"
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={handleSearch}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium transition-colors"
            >
              <Search className="w-4 h-4" />
              Search
            </button>
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 px-4 py-1.5 border border-gray-300 hover:bg-gray-50 text-gray-700 rounded text-sm font-medium transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
            <button className="flex items-center gap-1.5 px-4 py-1.5 border border-gray-300 hover:bg-gray-50 text-gray-700 rounded text-sm font-medium transition-colors">
              <Download className="w-4 h-4" />
              Export
            </button>
          </div>
        </div>
      </div>

      {/* ── Table ───────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">

        {/* title */}
        <div className="px-4 py-3 border-b border-gray-200 flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-800">
            {showFilter === 'all' ? 'All Inventory Items' : `Items: ${STOCK_LEVEL_LABELS[showFilter]}` }
          </h2>
          <span className="px-2 py-0.5 bg-blue-600 text-white text-xs font-bold rounded-full">
            {itemsLoading ? '…' : totalRoots}
          </span>
          {selectedRows.size > 0 && (
            <span className="ml-auto text-xs text-blue-600 font-medium">
              {selectedRows.size} selected
            </span>
          )}
        </div>

        {itemsData?.stage_error && (
          <div
            role="alert"
            className="px-4 py-2 border-b border-amber-200 bg-amber-50 text-amber-800 text-xs flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            On Order, Pending QC and Ready for Stores could not be loaded. They are shown as &quot;—&quot; (not zero). Refresh to try again.
          </div>
        )}

        {itemsData?.jo_stage_error && !itemsData?.stage_error && (
          <div
            role="alert"
            className="px-4 py-2 border-b border-amber-200 bg-amber-50 text-amber-800 text-xs flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Job Order returns could not be read. Pending QC and Ready for Stores are shown as &quot;—&quot; (not zero). Refresh to try again.
          </div>
        )}

        {itemsData?.wip_error && (
          <div
            role="alert"
            className="px-4 py-2 border-b border-amber-200 bg-amber-50 text-amber-800 text-xs flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            WIP could not be loaded. It is shown as &quot;—&quot; (not zero). Refresh to try again.
          </div>
        )}

        {/* table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-3 py-3 w-9">
                  <input
                    type="checkbox"
                    checked={pagedRoots.length > 0 && selectedRows.size === pagedRoots.length}
                    onChange={toggleAll}
                    className="rounded border-gray-300"
                  />
                </th>
                <th
                className="px-3 py-3 text-left text-xs font-semibold text-gray-600 whitespace-nowrap"
                title="Sorted by most recently created or updated"
                aria-sort="descending"
              >
                Item Code <span aria-hidden="true">↓</span>
                <span className="block text-[10px] font-normal text-gray-400">Recently updated first</span>
              </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-600">Item Name</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-600">Type</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-600">UOM</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Available Stock</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Reserved Stock</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Current Stock</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">On Order</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Pending QC</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">WIP</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Ready for Stores</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Min Level</th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Reorder Level</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-600">Status</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-600">Stock Level Status</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-600">Preferred Fulfillment Method</th>
                <th className="px-3 py-3 text-center text-xs font-semibold text-gray-600">Action</th>
              </tr>
            </thead>
            <tbody>
              {itemsLoading ? (
                <tr>
                  <td colSpan={18} className="px-4 py-12 text-center">
                    <div className="flex flex-col items-center gap-2 text-gray-400">
                      <Loader2 className="w-6 h-6 animate-spin" />
                      <span className="text-sm">Loading inventory items…</span>
                    </div>
                  </td>
                </tr>
              ) : itemsError ? (
                <tr>
                  <td colSpan={18} className="px-4 py-12 text-center text-sm text-red-500">
                    Failed to load inventory items. Please try again.
                  </td>
                </tr>
              ) : pagedRoots.length === 0 ? (
                <tr>
                  <td colSpan={18} className="px-4 py-12 text-center text-sm text-gray-400">
                    No items found. Try adjusting your filters or adding a new item.
                  </td>
                </tr>
              ) : (
                pagedRoots.map(item => renderItemRow(item, false, 0))
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination ──────────────────────────────────────────────────── */}
        <div className="px-4 py-3 border-t border-gray-200 flex items-center justify-between gap-4">

          <p className="text-xs text-gray-500 whitespace-nowrap">
            {itemsLoading
              ? 'Loading…'
              : `Showing ${Math.min((currentPage - 1) * perPage + 1, totalRoots)}–${Math.min(currentPage * perPage, totalRoots)} of ${totalRoots} items`
            }
          </p>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              className="p-1.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="p-1.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              let page: number
              if (totalPages <= 5) {
                page = i + 1
              } else if (currentPage <= 3) {
                page = i + 1
              } else if (currentPage >= totalPages - 2) {
                page = totalPages - 4 + i
              } else {
                page = currentPage - 2 + i
              }
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-7 h-7 rounded text-xs font-medium transition-colors ${currentPage === page
                      ? 'bg-blue-600 text-white'
                      : 'border border-gray-300 hover:bg-gray-50 text-gray-700'
                    }`}
                >
                  {page}
                </button>
              )
            })}

            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <select
            value={perPage}
            onChange={e => { setPerPage(Number(e.target.value)); setCurrentPage(1) }}
            className="border border-gray-300 rounded px-2 py-1 text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            {[10, 25, 50, 100].map(n => (
              <option key={n} value={n}>{n} / page</option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Legend + note ───────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-5">
          {STOCK_LEVEL_STATUSES.map(status => (
            <div key={status} className="flex items-center gap-1.5 text-xs text-gray-600">
              <span className={`w-2.5 h-2.5 rounded-full ${STOCK_LEVEL_STYLE[status].dot} shrink-0`} />
              {STOCK_LEVEL_LABELS[status]}
            </div>
          ))}
        </div>
      </div>

      {/* ── Assign to Product Modal ─────────────────────────────────────────── */}
      <AssignToProductModal
        open={showAssignModal}
        onClose={() => setShowAssignModal(false)}
        allItems={allItems}
      />

      <ChangeStatusDialog
        item={statusDialogItem}
        onClose={() => setStatusDialogItem(null)}
        onDone={() => {
          if (statusDialogItem) globalMutate(`/api/inventory/items/${statusDialogItem.id}/status`)
          if (itemsKey) globalMutate(itemsKey)
          setStatusDialogItem(null)
        }}
      />

      {stagePanel && (
        <StageRecordsPanel
          item={stagePanel.item}
          stage={stagePanel.stage}
          onClose={() => setStagePanel(null)}
        />
      )}

      {wipItemId && <WipPanel itemId={wipItemId} onClose={closeWipPanel} />}

      {stockPanel && (
        <StockDetailPanel
          item={stockPanel.item}
          scope={stockPanel.scope}
          onClose={() => setStockPanel(null)}
        />
      )}

    </div>
  )
}
