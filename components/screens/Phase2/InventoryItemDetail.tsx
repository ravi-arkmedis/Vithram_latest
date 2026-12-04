'use client'

import React from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { InventoryReceiptSources } from './InventoryReceiptSources'
import { StockDetailPanel, type StockScope } from './inventory/StockDetailPanel'
import {
  ArrowLeft, Loader2, AlertCircle,
  Package, BarChart3, Truck, MapPin,
  ShieldCheck, Tag, Layers, Activity,
  IndianRupee, AlertTriangle, CheckCircle2,
  TrendingDown, TrendingUp, Pencil,
  History, ClipboardEdit, PackagePlus,
} from 'lucide-react'

// ─── Types ─────────────────────────────────────────────────────────────────────

type ItemStatus = 'below_min' | 'below_reorder' | 'adequate' | 'over_stock'

interface ChildItem {
  id: string
  item_code: string
  item_name: string
  level: number
  current_stock: number
  reserved_stock: number
  available_stock: number
  min_level: number
  max_level: number
  reorder_level: number
  unit_price: number
  status: string
  item_type_name: string | null
  uom_abbr: string | null
}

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
  safety_stock: number
  lead_time: number | null
  lead_time_unit: string | null
  unit_price: number
  supplier: string | null
  rack_bin: string | null
  heat_batch_no: string | null
  qc_status: string | null
  qc_required: boolean | null
  hsn_code: string | null
  selling_rate: number | string | null
  cgst_rate: number | string | null
  sgst_rate: number | string | null
  igst_rate: number | string | null
  created_at: string | null
  updated_at: string | null
  item_status: ItemStatus
  suggested_qty: number
  est_value: number
  item_type_name: string | null
  category_name: string | null
  uom_abbr: string | null
  uom_name: string | null
  fulfillment_name: string | null
  store_location_name: string | null
  stock_display?: { available: number | null; reserved: number | null; current: number | null }
  children: ChildItem[]
}

// ─── Fetcher ───────────────────────────────────────────────────────────────────

const fetcher = (url: string) =>
  fetch(url).then(r => {
    if (!r.ok) throw new Error('Not found')
    return r.json()
  })

// ─── Helpers ───────────────────────────────────────────────────────────────────

function fmt3(n: number) {
  return Number(n ?? 0).toFixed(3)
}

// Display precision follows the Item's UOM (same grouping as the Create/Edit Item form):
// Numbers / Pieces / Box / Set -> whole numbers; Kilograms / Litres / Metres -> up to 2 decimals.
// Other UOMs keep the previous 3-decimal display. Display only: saved values are never changed.
const WHOLE_UOM_KEYS    = ['numbers', 'nos', 'pieces', 'pcs', 'box', 'set']
const DECIMAL2_UOM_KEYS = ['kilograms', 'kg', 'litres', 'ltr', 'metres', 'mtr']

type DisplayRule = 'whole' | 'decimal2' | 'legacy'

function getDisplayRule(uomName?: string | null, uomAbbr?: string | null): DisplayRule {
  const keys = [uomName ?? '', uomAbbr ?? ''].map(k => k.trim().toLowerCase())
  if (keys.some(k => WHOLE_UOM_KEYS.includes(k)))    return 'whole'
  if (keys.some(k => DECIMAL2_UOM_KEYS.includes(k))) return 'decimal2'
  return 'legacy'
}

function fmtQty(n: number | string | null | undefined, uomName?: string | null, uomAbbr?: string | null) {
  const v = Number(n ?? 0)
  if (!Number.isFinite(v)) return '0'
  const rule = getDisplayRule(uomName, uomAbbr)
  if (rule === 'legacy') return v.toFixed(3)
  const maxDecimals = rule === 'whole' ? 0 : 2
  const rounded = Number(v.toFixed(maxDecimals))
  // A stored value with more precision than the UOM allows is shown as-is rather than rounded away,
  // so any inconsistent stock data stays visible.
  if (Math.abs(rounded - v) > 1e-9) return String(Number(v.toFixed(3)))
  return rounded.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: maxDecimals, useGrouping: false })
}

function toNumOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function fmtIndian(n: number) {
  const fixed = Number(n ?? 0).toFixed(2)
  const [intPart, decPart] = fixed.split('.')
  if (intPart.length <= 3) return intPart + '.' + decPart
  const lastThree = intPart.slice(-3)
  const rest = intPart.slice(0, -3)
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree + '.' + decPart
}

function fmtDate(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

// ─── Sub-components ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: ItemStatus }) {
  const map: Record<ItemStatus, { bg: string; text: string; label: string; icon: React.ReactNode }> = {
    below_min:    { bg: 'bg-red-100',    text: 'text-red-700',    label: 'Below Min Level', icon: <AlertTriangle className="w-3 h-3" /> },
    below_reorder:{ bg: 'bg-orange-100', text: 'text-orange-700', label: 'Below Reorder',   icon: <TrendingDown  className="w-3 h-3" /> },
    adequate:     { bg: 'bg-green-100',  text: 'text-green-700',  label: 'Adequate Stock',  icon: <CheckCircle2  className="w-3 h-3" /> },
    over_stock:   { bg: 'bg-blue-100',   text: 'text-blue-700',   label: 'Over Stock',      icon: <TrendingUp    className="w-3 h-3" /> },
  }
  const s = map[status] ?? map.adequate
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${s.bg} ${s.text}`}>
      {s.icon} {s.label}
    </span>
  )
}

function ActiveBadge({ status }: { status: string }) {
  const active = status === 'active'
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
      {active ? 'Active' : 'Inactive'}
    </span>
  )
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-slate-100 bg-slate-50">
        <span className="text-slate-400">{icon}</span>
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  )
}

function FieldGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-5">{children}</div>
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">{label}</p>
      <p className="text-sm font-medium text-slate-800">{value ?? '—'}</p>
    </div>
  )
}

function StockBar({ current, min, reorder, max, format }: { current: number; min: number; reorder: number; max: number; format: (n: number) => string }) {
  const cap = Math.max(max, current, reorder) * 1.1 || 1
  const pct = (v: number) => Math.min(100, Math.round((v / cap) * 100))

  return (
    <div className="mt-4">
      <div className="relative h-3 bg-slate-100 rounded-full overflow-visible">
        {/* fill */}
        <div
          className={`h-full rounded-full transition-all ${
            current < min ? 'bg-red-400' : current < reorder ? 'bg-orange-400' : 'bg-green-400'
          }`}
          style={{ width: `${pct(current)}%` }}
        />
        {/* min marker */}
        {min > 0 && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-red-500"
            style={{ left: `${pct(min)}%` }}
            title={`Min: ${format(min)}`}
          />
        )}
        {/* reorder marker */}
        {reorder > 0 && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-orange-400"
            style={{ left: `${pct(reorder)}%` }}
            title={`Reorder: ${format(reorder)}`}
          />
        )}
        {/* max marker */}
        {max > 0 && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-blue-400"
            style={{ left: `${pct(max)}%` }}
            title={`Max: ${format(max)}`}
          />
        )}
      </div>
      <div className="flex items-center gap-4 mt-1.5">
        <span className="flex items-center gap-1 text-[10px] text-red-500"><span className="w-2 h-0.5 bg-red-500 inline-block" /> Min</span>
        <span className="flex items-center gap-1 text-[10px] text-orange-500"><span className="w-2 h-0.5 bg-orange-400 inline-block" /> Reorder</span>
        <span className="flex items-center gap-1 text-[10px] text-blue-500"><span className="w-2 h-0.5 bg-blue-400 inline-block" /> Max</span>
      </div>
    </div>
  )
}

// ─── Main Component ────────────────────────────────────────────────────────────

export function InventoryItemDetail({ slug }: { slug: string }) {
  const [stockPanel, setStockPanel] = React.useState<StockScope | null>(null)
  const { data, isLoading, error } = useSWR<{ item: InventoryItem }>(
    `/api/inventory/items/${slug}`,
    fetcher,
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        <span className="text-sm">Loading item...</span>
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

  const item = data.item
  const fmtUom = (n: number | string | null | undefined) => fmtQty(n, item.uom_name, item.uom_abbr)
  // A missing or invalid stock value is shown as unavailable, never as zero.
  const fmtStockQty = (n: number | null | undefined) =>
    n === null || n === undefined
      ? <span className="text-slate-400" title="Unavailable">Unavailable</span>
      : `${fmtUom(n)} ${item.uom_abbr ?? ''}`

  // Same derivation as the Create/Edit Item form: one GST % per Item (stored as IGST; CGST + SGST otherwise).
  const cgst = toNumOrNull(item.cgst_rate)
  const sgst = toNumOrNull(item.sgst_rate)
  const igst = toNumOrNull(item.igst_rate)
  const gstPercent = igst ?? (cgst !== null || sgst !== null ? (cgst ?? 0) + (sgst ?? 0) : null)
  const sellingRate = toNumOrNull(item.selling_rate)

  return (
    <div className="space-y-5">

      {/* ── Breadcrumb / back ─────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/dashboard/inventory-master" className="flex items-center gap-1 hover:text-slate-700 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          Inventory Master
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">{item.item_code}</span>
      </div>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
              <Package className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <p className="text-xs font-semibold text-blue-600 tracking-wide mb-0.5">{item.item_code}</p>
              <h1 className="text-xl font-bold text-slate-900 text-balance">{item.item_name}</h1>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <StatusBadge status={item.item_status} />
                <ActiveBadge status={item.status} />
                {item.item_type_name && (
                  <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-xs rounded-full">{item.item_type_name}</span>
                )}
                {item.category_name && (
                  <span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 text-xs rounded-full">{item.category_name}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            {/* Estimated value pill */}
            {item.unit_price > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-right">
                <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-0.5">Est. Stock Value</p>
                <p className="text-lg font-bold text-slate-800 flex items-center justify-end gap-0.5">
                  <IndianRupee className="w-4 h-4" />{fmtIndian(item.est_value)}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">@ ₹{fmtIndian(item.unit_price)} / {item.uom_abbr ?? 'unit'}</p>
              </div>
            )}

          <Link
            href={`/dashboard/inventory-master/${item.id}/stock-history`}
            className="flex items-center gap-1.5 px-4 py-2 border border-slate-300 text-slate-600 hover:bg-slate-50 text-sm font-medium rounded-lg transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            Stock History
          </Link>
          <Link
            href={`/dashboard/inventory-master/${item.id}/correct-stock`}
            className="flex items-center gap-1.5 px-4 py-2 border border-slate-300 text-slate-600 hover:bg-slate-50 text-sm font-medium rounded-lg transition-colors"
          >
            <ClipboardEdit className="w-3.5 h-3.5" />
            Correct Stock
          </Link>
          <Link
            href={`/dashboard/inventory-master/${item.id}/opening-stock`}
            className="flex items-center gap-1.5 px-4 py-2 border border-slate-300 text-slate-600 hover:bg-slate-50 text-sm font-medium rounded-lg transition-colors"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            Opening Stock
          </Link>
          <Link
            href={`/dashboard/inventory-master/${item.id}/edit`}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit Item
          </Link>
          </div>
        </div>
      </div>

      {/* ── Stock levels ─────────────────────────────────────────────────────��─ */}
      <Section title="Stock Levels" icon={<BarChart3 className="w-4 h-4" />}>
        <FieldGrid>
          <Field label="Available Stock" value={item.stock_display?.available == null ? fmtStockQty(item.stock_display?.available) : <button type="button" onClick={() => setStockPanel('available')} className="hover:underline text-left" title="View Available Stock details">{fmtStockQty(item.stock_display.available)}</button>} />
          <Field label="Reserved Stock"  value={item.stock_display?.reserved == null ? fmtStockQty(item.stock_display?.reserved) : <button type="button" onClick={() => setStockPanel('reserved')} className="hover:underline text-left" title="View Reserved Stock details">{fmtStockQty(item.stock_display.reserved)}</button>} />
          <Field label="Current Stock"   value={<button type="button" onClick={() => setStockPanel('current')} className={`hover:underline text-left ${item.item_status === 'below_min' ? 'text-red-600 font-bold' : item.item_status === 'below_reorder' ? 'text-orange-500 font-semibold' : ''}`} title="View Current Stock details">{fmtUom(item.current_stock)} {item.uom_abbr ?? ''}</button>} />
          <Field label="Min Level"       value={`${fmtUom(item.min_level)} ${item.uom_abbr ?? ''}`} />
          <Field label="Reorder Level"   value={`${fmtUom(item.reorder_level)} ${item.uom_abbr ?? ''}`} />
          <Field label="Max Level"       value={`${fmtUom(item.max_level)} ${item.uom_abbr ?? ''}`} />
        </FieldGrid>

        <StockBar
          current={item.current_stock}
          min={item.min_level}
          reorder={item.reorder_level}
          max={item.max_level}
          format={fmtUom}
        />
      </Section>

      <InventoryReceiptSources itemId={item.id} itemReserved={item.stock_display?.reserved} fmtDate={fmtDate} />

      {stockPanel && (
        <StockDetailPanel item={item} scope={stockPanel} onClose={() => setStockPanel(null)} />
      )}

      {/* ── Item details + sourcing ──────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        <Section title="Item Details" icon={<Tag className="w-4 h-4" />}>
          <FieldGrid>
            <Field label="Item Type"   value={item.item_type_name} />
            <Field label="Category"    value={item.category_name} />
            <Field label="UOM"         value={item.uom_name ? `${item.uom_name} (${item.uom_abbr})` : item.uom_abbr} />
            <Field label="QC Required" value={item.qc_required === true ? 'Yes' : item.qc_required === false ? 'No' : null} />
          </FieldGrid>
        </Section>

        <Section title="Procurement Details" icon={<Truck className="w-4 h-4" />}>
          <FieldGrid>
            <Field label="Fulfillment"      value={item.fulfillment_name} />
            <Field label="Lead Time in Days" value={item.lead_time != null ? `${item.lead_time} Days` : null} />
          </FieldGrid>
        </Section>

      </div>

      {/* ── Commercial details ───────────────────────────────────────────────── */}
      <Section title="Commercial Details" icon={<IndianRupee className="w-4 h-4" />}>
        <FieldGrid>
          <Field label="HSN/SAC Code"           value={item.hsn_code?.trim() ? item.hsn_code : null} />
          <Field label="Default Selling Rate"   value={sellingRate !== null ? <span className="flex items-center gap-0.5"><IndianRupee className="w-3 h-3" />{fmtIndian(sellingRate)}</span> : null} />
          <Field label="Default GST Percentage" value={gstPercent !== null ? `${gstPercent}%` : null} />
        </FieldGrid>
      </Section>

      {/* ── Location ─────────────────────────────────────────────────────────── */}
      <Section title="Storage Location" icon={<MapPin className="w-4 h-4" />}>
        <FieldGrid>
          <Field label="Store Location" value={item.store_location_name} />
          <Field label="Rack / Bin"     value={item.rack_bin} />
        </FieldGrid>
      </Section>

      {/* ── Sub-components / children ────────────────────���─────────────────── */}
      {item.children && item.children.length > 0 && (
        <Section title={`Sub-Components (${item.children.length})`} icon={<Layers className="w-4 h-4" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100">
                  {['Item Code', 'Item Name', 'Type', 'Current Stock', 'Min', 'Reorder', 'UOM', 'Status'].map(h => (
                    <th key={h} className="px-3 py-2 text-left font-semibold text-slate-500 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {item.children.map(child => (
                  <tr key={child.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2.5">
                      <Link
                        href={`/dashboard/inventory-master/${child.item_code.toLowerCase().replace(/-/g, '')}`}
                        className="text-blue-600 hover:underline font-medium whitespace-nowrap"
                      >
                        {child.item_code}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 max-w-[160px] truncate">{child.item_name}</td>
                    <td className="px-3 py-2.5 text-slate-500">{child.item_type_name ?? '—'}</td>
                    <td className="px-3 py-2.5 text-slate-800 font-medium text-right">{fmtQty(child.current_stock, child.uom_abbr, child.uom_abbr)}</td>
                    <td className="px-3 py-2.5 text-slate-600 text-right">{fmtQty(child.min_level, child.uom_abbr, child.uom_abbr)}</td>
                    <td className="px-3 py-2.5 text-slate-600 text-right">{fmtQty(child.reorder_level, child.uom_abbr, child.uom_abbr)}</td>
                    <td className="px-3 py-2.5 text-slate-500">{child.uom_abbr ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${child.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                        {child.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {/* ── Audit ─────────────────────────────────────────────────────────────── */}
      <Section title="Audit Info" icon={<Activity className="w-4 h-4" />}>
        <FieldGrid>
          <Field label="Created At" value={fmtDate(item.created_at)} />
          <Field label="Updated At" value={fmtDate(item.updated_at)} />
        </FieldGrid>
      </Section>

    </div>
  )
}
