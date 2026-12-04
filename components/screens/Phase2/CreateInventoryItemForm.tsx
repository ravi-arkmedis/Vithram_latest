'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { ArrowLeft, ChevronRight, Loader2, AlertCircle } from 'lucide-react'
import type { LookupOption } from './inventory/DynamicSelectField'

// ─── SWR fetcher ─────────────────────────────────────────────────────────────

async function fetcher(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

// ─── Small shared UI helpers ─────────────────────────────────────────────────

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <h3 className="text-sm font-semibold text-slate-700 whitespace-nowrap">{children}</h3>
      <div className="flex-1 h-px bg-gray-200" />
    </div>
  )
}

interface FieldProps {
  label: string
  required?: boolean
  hint?: string
  children: React.ReactNode
}

function Field({ label, required, hint, children }: FieldProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && <p className="text-[11px] text-gray-400 mt-0.5">{hint}</p>}
    </div>
  )
}

const inputCls =
  'w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white'

const selectCls =
  'w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white'

// ─── Preferred Fulfillment Method: only these 3 values are selectable here ──
// (existing rows in the DB are kept for backward compatibility; see
// scripts/099_inventory_master_simplify.sql)
const ALLOWED_FULFILLMENT_METHODS = ['Purchase', 'Production — In-House', 'Production — Outsourced']

// ─── Status: only these two values are selectable ───────────────────────────
const ALLOWED_STATUSES = ['active', 'inactive']

// ─── Stock level precision follows the Item's UOM ───────────────────────────
// 'whole'    : Numbers, Pieces, Box, Set       -> whole numbers only
// 'decimal2' : Kilograms, Litres, Metres       -> up to 2 decimal places
// 'legacy'   : any other UOM (e.g. Roll — precision is undecided) or no UOM
//              selected -> the previous behaviour is kept, no new rule applied.
type QtyRule = 'whole' | 'decimal2' | 'legacy'

const WHOLE_UOM_KEYS    = ['numbers', 'nos', 'pieces', 'pcs', 'box', 'set']
const DECIMAL2_UOM_KEYS = ['kilograms', 'kg', 'litres', 'ltr', 'metres', 'mtr']

type UomOption = LookupOption & { abbreviation?: string | null }

function getQtyRule(uom: UomOption | undefined): QtyRule {
  if (!uom) return 'legacy'
  const keys = [uom.name, uom.abbreviation ?? ''].map(k => k.trim().toLowerCase())
  if (keys.some(k => WHOLE_UOM_KEYS.includes(k)))    return 'whole'
  if (keys.some(k => DECIMAL2_UOM_KEYS.includes(k))) return 'decimal2'
  return 'legacy'
}

/** Returns an error message, or '' when the entered text is acceptable. Never rounds or alters the value. */
function validateLevel(label: string, raw: string, rule: QtyRule): string {
  const v = raw.trim()
  if (v === '') return ''
  if (v.startsWith('-')) return `${label} cannot be negative.`
  if (!/^\d+(\.\d+)?$/.test(v)) return `${label} must be a valid number.`
  const decimals = v.includes('.') ? v.split('.')[1].length : 0
  if (rule === 'whole' && v.includes('.')) {
    return `${label} must be a whole number for this UOM (no decimals).`
  }
  if (rule === 'decimal2' && decimals > 2) {
    return `${label} can have at most 2 decimal places for this UOM.`
  }
  if (rule === 'legacy' && decimals > 3) {
    return `${label} can have at most 3 decimal places.`
  }
  return ''
}

function toNumOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

interface ApprovedSelectProps {
  value: string
  onChange: (id: string) => void
  options: LookupOption[]
  loading?: boolean
  placeholder: string
  required?: boolean
}

/** Plain select limited to the existing approved options — no way to add new ones here. */
function ApprovedSelect({ value, onChange, options, loading, placeholder, required }: ApprovedSelectProps) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className={selectCls}
      required={required}
      disabled={loading}
    >
      <option value="">{loading ? 'Loading...' : placeholder}</option>
      {options.map(opt => (
        <option key={opt.id} value={opt.id}>{opt.name}</option>
      ))}
    </select>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

interface CreateInventoryItemFormProps {
  /** When provided, the form loads the existing item and edits it (PATCH) instead of creating a new one (POST). */
  itemId?: string
}

export function CreateInventoryItemForm({ itemId }: CreateInventoryItemFormProps) {
  const router = useRouter()
  const isEdit = Boolean(itemId)

  // ── SWR: fetch all dropdown options ────────────────────────────────────────
  const { data: itemTypesData,  isLoading: loadingItemTypes  } =
    useSWR<{ items: LookupOption[] }>('/api/inventory/lookup/item-types',          fetcher)
  const { data: categoriesData, isLoading: loadingCategories } =
    useSWR<{ items: LookupOption[] }>('/api/inventory/lookup/categories',           fetcher)
  const { data: uomsData,       isLoading: loadingUoms       } =
    useSWR<{ items: UomOption[] }>('/api/inventory/lookup/uoms',                    fetcher)
  const { data: fulfillData } =
    useSWR<{ items: LookupOption[] }>('/api/inventory/lookup/fulfillment-methods',  fetcher)
  const { data: locationsData,  isLoading: loadingLocations  } =
    useSWR<{ items: LookupOption[] }>('/api/inventory/lookup/store-locations',      fetcher)

  // ── SWR: fetch the existing item when editing ───────────────────────────────
  const { data: existingData, isLoading: loadingExisting, error: existingError } = useSWR<{ item: any }>(
    itemId ? `/api/inventory/items/${itemId}` : null,
    fetcher,
  )

  // Flatten to arrays (safe defaults while loading)
  const itemTypes      = itemTypesData?.items  ?? []
  const categories     = categoriesData?.items ?? []
  const uoms           = uomsData?.items       ?? []
  const storeLocations = locationsData?.items  ?? []
  const fulfillMethods = (fulfillData?.items ?? []).filter(m => ALLOWED_FULFILLMENT_METHODS.includes(m.name))

  // ── Stock level display follows the selected UOM ────────────────────────────
  const [uomId, setUomId] = useState('')
  const selectedUom      = uoms.find(u => u.id === uomId)
  const qtyRuleForUom    = getQtyRule(selectedUom)
  const uomLabel         = selectedUom ? (selectedUom.abbreviation || selectedUom.name) : ''
  const levelPlaceholder = qtyRuleForUom === 'whole' ? '0' : qtyRuleForUom === 'decimal2' ? '0.00' : '0.000'
  const levelRuleHint =
    !selectedUom            ? 'Select a UOM first — stock levels are entered in that unit.' :
    qtyRuleForUom === 'whole'    ? `Stock levels are in ${uomLabel} — whole numbers only.` :
    qtyRuleForUom === 'decimal2' ? `Stock levels are in ${uomLabel} — up to 2 decimal places.` :
                                   `Stock levels are in ${uomLabel}.`

  // ── Form state ──────────────────────────────────────────────────────────────
  const [itemCode,  setItemCode]  = useState('')
  const [itemName,  setItemName]  = useState('')
  const [itemTypeId, setItemTypeId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [mocMaterialGrade, setMocMaterialGrade] = useState('')
  const [status,     setStatus]     = useState('active')

  // Commercial defaults (optional; used to pre-fill Component lines in Sales Quotation / OC).
  // Blank means "not set" — never treated as 0 GST, tax exempt or a default price.
  const [hsnCode,     setHsnCode]     = useState('')
  const [sellingRate, setSellingRate] = useState('')
  const [gstRate,     setGstRate]     = useState('')
  // The rates as loaded from the saved item, so an untouched GST value is saved back exactly as it was.
  const loadedRates = useRef<{ gst: string; cgst: unknown; sgst: unknown; igst: unknown } | null>(null)

  // Stock level configuration
  const [minLevel,     setMinLevel]     = useState('')
  const [maxLevel,     setMaxLevel]     = useState('')
  const [reorderLevel, setReorderLevel] = useState('')

  // Procurement
  const [leadTime,      setLeadTime]      = useState('')
  const [fulfillmentId, setFulfillmentId] = useState('')

  // Storage
  const [locationId, setLocationId] = useState('')
  const [rackBin,    setRackBin]    = useState('')

  // QC Required: '' (not yet chosen) | 'yes' | 'no' — never defaulted automatically
  const [qcRequired, setQcRequired] = useState<'' | 'yes' | 'no'>('')

  // Submit state
  const [submitting,   setSubmitting]   = useState(false)
  const [submitError,  setSubmitError]  = useState('')
  const [prefilled,    setPrefilled]    = useState(false)

  // ── Prefill form state from the existing item when editing ──────────────────
  useEffect(() => {
    if (!isEdit || !existingData?.item || prefilled) return
    const item = existingData.item
    setItemCode(item.item_code ?? '')
    setItemName(item.item_name ?? '')
    setItemTypeId(item.item_type_id ?? '')
    setCategoryId(item.category_id ?? '')
    setUomId(item.uom_id ?? '')
    setMocMaterialGrade(item.moc_material_grade ?? '')
    // Legacy statuses (Discontinued / Obsolete) are no longer selectable: leave it blank so the
    // user must pick Active or Inactive explicitly instead of silently changing it.
    setStatus(ALLOWED_STATUSES.includes(item.status) ? item.status : '')
    setHsnCode(item.hsn_code ?? '')
    setSellingRate(item.selling_rate != null ? String(item.selling_rate) : '')
    const cgst = toNumOrNull(item.cgst_rate)
    const sgst = toNumOrNull(item.sgst_rate)
    const igst = toNumOrNull(item.igst_rate)
    const gst  = igst ?? (cgst !== null || sgst !== null ? (cgst ?? 0) + (sgst ?? 0) : null)
    const gstText = gst !== null ? String(gst) : ''
    loadedRates.current = { gst: gstText, cgst: item.cgst_rate ?? null, sgst: item.sgst_rate ?? null, igst: item.igst_rate ?? null }
    setGstRate(gstText)
    // Numbers are shown without trailing zeros (e.g. 3, not 3.000)
    setMinLevel(item.min_level != null ? String(Number(item.min_level)) : '')
    setMaxLevel(item.max_level != null ? String(Number(item.max_level)) : '')
    setReorderLevel(item.reorder_level != null ? String(Number(item.reorder_level)) : '')
    setLeadTime(item.lead_time != null ? String(item.lead_time) : '')
    setFulfillmentId(item.fulfillment_method_id ?? '')
    setLocationId(item.store_location_id ?? '')
    setRackBin(item.rack_bin ?? '')
    setQcRequired(item.qc_required === true ? 'yes' : item.qc_required === false ? 'no' : '')
    setPrefilled(true)
  }, [isEdit, existingData, prefilled])

  // ── Submit ──────────────────────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitError('')

    // Required: QC Required must be an explicit Yes/No selection
    if (!qcRequired) {
      setSubmitError('Please select whether QC is Required (Yes/No).')
      return
    }
    // Required: Preferred Fulfillment Method
    if (!fulfillmentId) {
      setSubmitError('Preferred Fulfillment Method is required.')
      return
    }

    // Required: Status must be Active or Inactive
    if (!ALLOWED_STATUSES.includes(status)) {
      setSubmitError('Please select a Status (Active or Inactive).')
      return
    }

    // Validate: Default Selling Rate (optional; blank is kept as blank)
    if (sellingRate.trim() !== '') {
      const rateN = Number(sellingRate)
      if (!Number.isFinite(rateN) || rateN < 0) {
        setSubmitError('Default Selling Rate must be zero or a positive number.')
        return
      }
    }

    // Validate: Default GST Percentage (optional; blank is kept as blank)
    const gstText = gstRate.trim()
    if (gstText !== '') {
      if (!/^\d+(\.\d{1,2})?$/.test(gstText) || Number(gstText) > 100) {
        setSubmitError('Default GST Percentage must be between 0 and 100 with at most 2 decimal places.')
        return
      }
    }

    // Validate: stock level precision follows the Item's UOM (values are never rounded or altered)
    const qtyRule = getQtyRule(uoms.find(u => u.id === uomId))
    const levelErrors = [
      validateLevel('Minimum Level', minLevel,     qtyRule),
      validateLevel('Reorder Level', reorderLevel, qtyRule),
      validateLevel('Maximum Level', maxLevel,     qtyRule),
    ].filter(Boolean)
    if (levelErrors.length > 0) {
      setSubmitError(levelErrors[0])
      return
    }

    // Validate: Minimum Level ≤ Reorder Level ≤ Maximum Level
    const minN     = minLevel     === '' ? 0 : parseFloat(minLevel)
    const reorderN = reorderLevel === '' ? 0 : parseFloat(reorderLevel)
    const maxN     = maxLevel     === '' ? 0 : parseFloat(maxLevel)
    if (maxLevel !== '' && minN > reorderN) {
      setSubmitError('Minimum Level must be less than or equal to Reorder Level.')
      return
    }
    if (maxLevel !== '' && reorderN > maxN) {
      setSubmitError('Reorder Level must be less than or equal to Maximum Level.')
      return
    }
    if (maxLevel === '' && minN > reorderN) {
      setSubmitError('Minimum Level must be less than or equal to Reorder Level.')
      return
    }

    // One GST percentage is stored per Item (as the IGST rate). CGST/SGST are derived from it as
    // half each by Quotation / OC / PO when "CGST + SGST" is the selected tax type, so both tax
    // systems are never applied together. An untouched legacy value is saved back exactly as loaded.
    const loaded = loadedRates.current
    const gstPayload =
      gstText === ''
        ? { cgst_rate: null, sgst_rate: null, igst_rate: null }
        : isEdit && loaded && loaded.gst === gstText
          ? { cgst_rate: loaded.cgst, sgst_rate: loaded.sgst, igst_rate: loaded.igst }
          : { cgst_rate: null, sgst_rate: null, igst_rate: gstText }

    setSubmitting(true)

    try {
      const payload = {
        item_code:             itemCode.trim(),
        item_name:             itemName.trim(),
        item_type_id:          itemTypeId    || null,
        category_id:           categoryId    || null,
        uom_id:                uomId         || null,
        moc_material_grade:    mocMaterialGrade.trim() || null,
        min_level:             minN,
        max_level:             maxN,
        reorder_level:         reorderN,
        lead_time:             leadTime ? parseInt(leadTime) : null,
        lead_time_unit:        'days',
        fulfillment_method_id: fulfillmentId || null,
        store_location_id:     locationId    || null,
        rack_bin:              rackBin.trim()    || null,
        qc_required:           qcRequired === 'yes',
        status,
        hsn_code:              hsnCode.trim() || null,
        selling_rate:          sellingRate.trim() === '' ? null : sellingRate.trim(),
        ...gstPayload,
      }

      const res = await fetch(
        isEdit ? `/api/inventory/items/${itemId}` : '/api/inventory/items',
        {
          method:  isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify(payload),
        },
      )

      const json = await res.json()
      if (!res.ok) {
        setSubmitError(json.error || `Failed to ${isEdit ? 'update' : 'create'} item. Please try again.`)
        return
      }

      router.push('/dashboard/inventory-master')
    } catch {
      setSubmitError('Network error. Please check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (isEdit && loadingExisting) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        <span className="text-sm">Loading item...</span>
      </div>
    )
  }

  if (isEdit && (existingError || !existingData?.item)) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-slate-400 gap-3">
        <AlertCircle className="w-8 h-8 text-red-400" />
        <p className="text-sm font-medium text-slate-600">Inventory item not found.</p>
        <button
          type="button"
          onClick={() => router.push('/dashboard/inventory-master')}
          className="text-xs text-blue-600 hover:underline"
        >
          Back to Inventory Master
        </button>
      </div>
    )
  }

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* ── Top bar ───────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="flex items-center gap-1.5 text-xs text-gray-400">
            <span>Inventory Master</span>
            <ChevronRight className="w-3 h-3" />
            <span className="text-gray-600 font-medium">{isEdit ? 'Edit Item' : 'Create Item'}</span>
          </div>
        </div>
      </div>

      {/* ── Page title ────────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-xl font-bold text-slate-800">{isEdit ? 'Edit Inventory Item' : 'Create Inventory Item'}</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {isEdit ? 'Update this item in the inventory master.' : 'Add a new item to the inventory master.'} Fields marked{' '}
          <span className="text-red-500">*</span> are required.
        </p>
      </div>

      {/* ── Form ──────────────────────────────────────────────────────────── */}
      <form onSubmit={handleSubmit} className="space-y-5">

        {/* ─── 1. Basic Information ──────────────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <SectionTitle>1. Basic Information</SectionTitle>
          <div className="grid grid-cols-3 gap-4">

            <Field label="Item Code" required>
              <input
                type="text"
                value={itemCode}
                onChange={e => setItemCode(e.target.value)}
                placeholder="e.g. RM-001"
                className={inputCls}
                required
              />
            </Field>

            <Field label="Item Name" required>
              <input
                type="text"
                value={itemName}
                onChange={e => setItemName(e.target.value)}
                placeholder="e.g. SS Rod 25mm"
                className={inputCls}
                required
              />
            </Field>

            <Field label="Item Type" required>
              <ApprovedSelect
                value={itemTypeId}
                onChange={setItemTypeId}
                options={itemTypes}
                loading={loadingItemTypes}
                placeholder="Select Item Type"
                required
              />
            </Field>

            <Field label="Category">
              <ApprovedSelect
                value={categoryId}
                onChange={setCategoryId}
                options={categories}
                loading={loadingCategories}
                placeholder="Select Category"
              />
            </Field>

            <Field label="UOM (Unit of Measure)" required>
              <ApprovedSelect
                value={uomId}
                onChange={setUomId}
                options={uoms}
                loading={loadingUoms}
                placeholder="Select UOM"
                required
              />
            </Field>

            <Field label="MOC / Material Grade" hint="e.g. SS304, EN8, Mild Steel">
              <input
                type="text"
                value={mocMaterialGrade}
                onChange={e => setMocMaterialGrade(e.target.value)}
                placeholder="e.g. SS304"
                className={inputCls}
              />
            </Field>

            <Field label="Status" required>
              <select
                value={status}
                onChange={e => setStatus(e.target.value)}
                className={selectCls}
                required
              >
                {!ALLOWED_STATUSES.includes(status) && <option value="">Select Status</option>}
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>

          </div>
        </div>

        {/* ─── 2. Commercial Details ─────────────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <SectionTitle>2. Commercial Details</SectionTitle>
          <div className="grid grid-cols-3 gap-4">

            <Field label="HSN/SAC Code" hint="Used on Component lines in Sales Quotation / OC">
              <input
                type="text"
                value={hsnCode}
                onChange={e => setHsnCode(e.target.value)}
                placeholder="e.g. 73072900"
                className={inputCls}
              />
            </Field>

            <Field label="Default Selling Rate (₹)" hint="Editable per quotation; never changed from there">
              <input
                type="number"
                value={sellingRate}
                onChange={e => setSellingRate(e.target.value)}
                placeholder="0.00"
                step="0.01"
                min="0"
                className={inputCls}
              />
            </Field>

            <Field label="Default GST Percentage (%)" hint="Optional. Split as CGST + SGST or applied as IGST by tax type">
              <input
                type="number"
                value={gstRate}
                onChange={e => setGstRate(e.target.value)}
                placeholder="e.g. 18"
                step="0.01"
                min="0"
                max="100"
                className={inputCls}
              />
            </Field>

          </div>
        </div>

        {/* ─── 3. Stock Level Configuration ─────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <SectionTitle>3. Stock Level Configuration</SectionTitle>
          <p className="text-xs text-gray-500 mb-3">{levelRuleHint}</p>
          <div className="grid grid-cols-3 gap-4">

            <Field label="Minimum Level" required hint="Must be ≤ Reorder Level">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={minLevel}
                  onChange={e => setMinLevel(e.target.value)}
                  placeholder={levelPlaceholder}
                  className={inputCls}
                  required
                />
                {uomLabel && <span className="text-xs text-gray-500 whitespace-nowrap">{uomLabel}</span>}
              </div>
            </Field>

            <Field label="Reorder Level" required hint="Must be between Min and Max Level">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={reorderLevel}
                  onChange={e => setReorderLevel(e.target.value)}
                  placeholder={levelPlaceholder}
                  className={inputCls}
                  required
                />
                {uomLabel && <span className="text-xs text-gray-500 whitespace-nowrap">{uomLabel}</span>}
              </div>
            </Field>

            <Field label="Maximum Level" hint="Must be ≥ Reorder Level">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={maxLevel}
                  onChange={e => setMaxLevel(e.target.value)}
                  placeholder={levelPlaceholder}
                  className={inputCls}
                />
                {uomLabel && <span className="text-xs text-gray-500 whitespace-nowrap">{uomLabel}</span>}
              </div>
            </Field>

          </div>
        </div>

        {/* ─── 4. Procurement Details ────────────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <SectionTitle>4. Procurement Details</SectionTitle>
          <div className="grid grid-cols-3 gap-4">

            <Field label="Lead Time in Days" hint="Optional">
              <input
                type="number"
                value={leadTime}
                onChange={e => setLeadTime(e.target.value)}
                placeholder="0"
                min="0"
                step="1"
                className={inputCls}
              />
            </Field>

            {/* ── Preferred Fulfillment Method — fixed 3-value list, no "add" option ── */}
            <Field label="Preferred Fulfillment Method" required hint="Records the item's default method only — does not create any transaction">
              <select
                value={fulfillmentId}
                onChange={e => setFulfillmentId(e.target.value)}
                className={selectCls}
                required
              >
                <option value="">Select Method</option>
                {fulfillMethods.map(opt => (
                  <option key={opt.id} value={opt.id}>{opt.name}</option>
                ))}
              </select>
            </Field>

          </div>
        </div>

        {/* ─── 4. Storage Details ────────────────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <SectionTitle>5. Storage Details</SectionTitle>
          <div className="grid grid-cols-3 gap-4">

            <Field label="Store Location">
              <ApprovedSelect
                value={locationId}
                onChange={setLocationId}
                options={storeLocations}
                loading={loadingLocations}
                placeholder="Select Location"
              />
            </Field>

            <Field label="Rack / Bin" hint="e.g. R-01 / B-03">
              <input
                type="text"
                value={rackBin}
                onChange={e => setRackBin(e.target.value)}
                placeholder="e.g. R-01 / B-03"
                className={inputCls}
              />
            </Field>

          </div>
        </div>

        {/* ─── 5. Quality ─────────────────────────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <SectionTitle>6. Quality</SectionTitle>
          <div className="grid grid-cols-3 gap-4">

            <Field label="QC Required" required hint="Item configuration only — actual QC status is tracked per receipt/batch">
              <div className="flex items-center gap-4 h-[38px]">
                <label className="flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer">
                  <input
                    type="radio"
                    name="qcRequired"
                    checked={qcRequired === 'yes'}
                    onChange={() => setQcRequired('yes')}
                    className="text-blue-600 focus:ring-blue-500"
                    required
                  />
                  Yes
                </label>
                <label className="flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer">
                  <input
                    type="radio"
                    name="qcRequired"
                    checked={qcRequired === 'no'}
                    onChange={() => setQcRequired('no')}
                    className="text-blue-600 focus:ring-blue-500"
                  />
                  No
                </label>
              </div>
            </Field>

          </div>
        </div>

        {/* ── Submit error ──────────────────────────────────────────────────── */}
        {submitError && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-md px-4 py-3 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {submitError}
          </div>
        )}

        {/* ── Action buttons ────────────────────────────────────────────────── */}
        <div className="flex items-center justify-end gap-3 pb-6">
          <button
            type="button"
            onClick={() => router.back()}
            disabled={submitting}
            className="px-5 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-md text-sm font-medium transition-colors"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? (isEdit ? 'Saving...' : 'Creating...') : (isEdit ? 'Save Changes' : 'Create Item')}
          </button>
        </div>

      </form>
    </div>
  )
}
