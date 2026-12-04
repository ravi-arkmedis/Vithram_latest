'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { AlertCircle, ArrowLeft, Download, Link2, Loader2, Lock, Plus, Repeat2, Search, Trash2, Upload } from 'lucide-react'
import type { BomMasterRecord, BomRow } from '../BOMMasterScreen'
import {
  EMPTY_BOM_ROW,
  downloadBomTemplate,
  findActiveItemByCode,
  mapInventoryItem,
  parseBomWorkbook,
  rowFromInventoryItem,
  type BomInventoryItem,
  type ImportedSheet,
  type ProductOption,
} from '@/lib/bom-excel'
import { AddItemDialog } from './AddItemDialog'
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard'
import { BomDateField } from './BomDateField'
import { displayBomDate, normalizeBomDate } from '@/lib/bom-date'

const fetcher = (url: string) => fetch(url).then((r) => r.json())

export type BomEditorMode =
  | 'new'
  | 'edit'
  | 'revision'
  | 'customized-create'
  | 'customized-edit'
  | 'customized-revision'

interface CustomizedConfig {
  id: string
  customized_item_id: string
  description: string | null
  source_product_id: string | null
  source_product_code: string | null
  source_product_name: string | null
}

function sameId(a?: string | null, b?: string | null) {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase())
}

function sourceMatches(cfg: CustomizedConfig, src: BomMasterRecord) {
  if (cfg.source_product_id && src.product_id) return String(cfg.source_product_id) === String(src.product_id)
  return sameId(cfg.source_product_code, src.product_code)
}

function nextNumeric(revs: Array<string | null | undefined>) {
  let max = -1
  for (const r of revs) {
    const t = String(r ?? '').trim()
    if (/^\d+$/.test(t)) max = Math.max(max, parseInt(t, 10))
  }
  return String(max + 1).padStart(2, '0')
}

function snapshotOf(parts: {
  docNo: string
  reportDate: string
  revDate: string
  productId: string
  rows: BomRow[]
  importSheets: string
}) {
  return JSON.stringify({
    ...parts,
    rows: parts.rows.map((r) =>
      [r.pos_no, r.item_code.toLowerCase(), r.drawing_no, r.drawing_reviewed_date, r.dimension, r.qty, r.remarks].map((v) =>
        String(v ?? '').trim(),
      ),
    ),
  })
}

const headerInputCls =
  'w-full border border-slate-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
const lockedCls = 'bg-slate-100 text-slate-600 cursor-not-allowed'
const cellInputCls =
  'w-full border border-slate-200 hover:border-slate-300 focus:border-blue-500 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500'

export function BomEditorPage({
  mode,
  sourceBom,
  bom,
  existingBoms,
  onCancel,
  onSaved,
  onOpenExisting,
}: {
  mode: BomEditorMode
  /** customized-create: the standard BOM the customized copy is taken from. */
  sourceBom?: BomMasterRecord | null
  /** edit / revision / customized-edit / customized-revision: the BOM being edited or revised. */
  bom?: BomMasterRecord | null
  existingBoms: BomMasterRecord[]
  onCancel: () => void
  onSaved: (saved: BomMasterRecord) => void
  onOpenExisting: (existing: BomMasterRecord) => void
}) {
  const isCustomized = mode.startsWith('customized')
  const base = mode === 'customized-create' ? sourceBom : bom
  const canImport = mode === 'new' || mode === 'edit' || mode === 'revision'

  const [docNo, setDocNo] = useState(base?.doc_no ?? '')
  const [reportDate, setReportDate] = useState(
    mode === 'edit' || mode === 'customized-edit' ? displayBomDate(base?.report_date) : '',
  )
  const [revDate, setRevDate] = useState(
    mode === 'edit' || mode === 'customized-edit' ? displayBomDate(base?.rev_date) : '',
  )
  const [rows, setRows] = useState<BomRow[]>(() =>
    mode !== 'new' && base ? base.rows.map((r) => ({ ...EMPTY_BOM_ROW, ...r })) : [],
  )
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [importNote, setImportNote] = useState<string | null>(null)
  const [multiImport, setMultiImport] = useState<ImportedSheet[] | null>(null)
  const [existingIdFromServer, setExistingIdFromServer] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Product link (standard BOMs). A BOM that already has a Product keeps it, read-only.
  const lockedProduct = mode !== 'new' && !isCustomized && Boolean(base?.product_id)
  const [productId, setProductId] = useState(mode === 'new' ? '' : (base?.product_id ?? ''))
  const [productName, setProductName] = useState(mode === 'new' ? '' : (base?.product_name ?? ''))
  const [productCode, setProductCode] = useState(mode === 'new' ? '' : (base?.product_code ?? ''))
  const [productQuery, setProductQuery] = useState(mode === 'new' ? '' : (base?.product_name ?? ''))
  const [showProductDropdown, setShowProductDropdown] = useState(false)

  // Customized Item ID picker (customized-create only)
  const [idQuery, setIdQuery] = useState('')
  const [idSearch, setIdSearch] = useState('')
  const [showIdDropdown, setShowIdDropdown] = useState(false)
  const [config, setConfig] = useState<CustomizedConfig | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { data: productData } = useSWR<{ products?: Record<string, unknown>[] }>(
    !isCustomized ? '/api/admin/products' : null,
    fetcher,
  )
  const { data: invData, isLoading: itemsLoading } = useSWR<{ items?: Record<string, unknown>[] }>(
    '/api/inventory/items?status=active',
    fetcher,
  )
  const { data: configData } = useSWR<{ configs?: CustomizedConfig[]; unavailable?: boolean }>(
    mode === 'customized-create' && showIdDropdown ? `/api/orders/customized-configs?q=${encodeURIComponent(idSearch)}` : null,
    fetcher,
  )

  const products: ProductOption[] = useMemo(
    () =>
      (productData?.products ?? []).map((p) => ({
        id: String(p.id),
        product_code: String(p.product_code ?? ''),
        product_name: String(p.product_name ?? ''),
      })),
    [productData],
  )
  const items: BomInventoryItem[] = useMemo(() => (invData?.items ?? []).map(mapInventoryItem), [invData])

  // Existing lines that were saved without an Inventory link are re-linked to the matching active Item.
  useEffect(() => {
    if (items.length === 0) return
    setRows((prev) => {
      let changed = false
      const next = prev.map((r) => {
        if (r.item_id || !r.item_code.trim()) return r
        const match = findActiveItemByCode(items, r.item_code)
        if (!match) return r
        changed = true
        return rowFromInventoryItem(r, match)
      })
      return changed ? next : prev
    })
  }, [items])

  const initialSnapshot = useRef<string | null>(null)
  if (initialSnapshot.current === null) {
    initialSnapshot.current = snapshotOf({ docNo, reportDate, revDate, productId, rows, importSheets: '' })
  }
  const dirty =
    snapshotOf({
      docNo,
      reportDate,
      revDate,
      productId,
      rows,
      importSheets: multiImport ? multiImport.map((s) => s.sheetName).join('|') : '',
    }) !== initialSnapshot.current

  const guard = useUnsavedChangesGuard(dirty, onCancel)

  const customizedItemId = mode === 'customized-create' ? (config?.customized_item_id ?? '') : (base?.customized_item_id ?? '')
  const existingForId =
    mode === 'customized-create' && config
      ? existingBoms.find((b) => b.bom_kind === 'customized' && sameId(b.customized_item_id, config.customized_item_id))
      : undefined
  const mismatch = mode === 'customized-create' && config && sourceBom ? !sourceMatches(config, sourceBom) : false

  const revNo = (() => {
    if (mode === 'customized-create') return '00'
    if (mode === 'edit' || mode === 'customized-edit') return base?.rev_no ?? ''
    if (mode === 'customized-revision') {
      return nextNumeric(
        existingBoms.filter((b) => b.bom_kind === 'customized' && sameId(b.customized_item_id, customizedItemId)).map((b) => b.rev_no),
      )
    }
    if (multiImport) return ''
    if (!productId) return '00'
    return nextNumeric(existingBoms.filter((b) => b.product_id === productId).map((b) => b.rev_no))
  })()

  const filteredProducts = (() => {
    const q = productQuery.trim().toLowerCase()
    const list = q
      ? products.filter((p) => p.product_code.toLowerCase().includes(q) || p.product_name.toLowerCase().includes(q))
      : products
    return list.slice(0, 20)
  })()

  function handleProductQueryChange(value: string) {
    setProductQuery(value)
    setShowProductDropdown(true)
    setProductId('')
    setProductName('')
    setProductCode('')
  }

  function handleSelectProduct(p: ProductOption) {
    setProductQuery(p.product_name)
    setShowProductDropdown(false)
    setProductId(p.id)
    setProductName(p.product_name)
    setProductCode(p.product_code)
  }

  function handleIdQueryChange(value: string) {
    setIdQuery(value)
    setConfig(null)
    setShowIdDropdown(true)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setIdSearch(value.trim()), 250)
  }

  function handleSelectConfig(c: CustomizedConfig) {
    setConfig(c)
    setIdQuery(c.customized_item_id)
    setShowIdDropdown(false)
    setError(null)
    setExistingIdFromServer(null)
  }

  function updateRow(index: number, patch: Partial<BomRow>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  }

  const [focusedRowIndex, setFocusedRowIndex] = useState<number | null>(null)

  function focusExistingRow(index: number) {
    setFocusedRowIndex(index)
    requestAnimationFrame(() => {
      document.getElementById(`bom-component-row-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      document.getElementById(`bom-component-qty-${index}`)?.focus({ preventScroll: true })
    })
  }

  function handleAddSelected(selectedItems: BomInventoryItem[]) {
    const existingIdx = selectedItems.map((it) => rows.findIndex((r, i) =>
      i !== replaceIndex && (r.item_id === it.id || r.item_code.trim().toLowerCase() === it.item_code.trim().toLowerCase()),
    )).find((index) => index >= 0)
    if (existingIdx !== undefined) {
      const newItems = selectedItems.filter((it) => !rows.some((r) =>
        r.item_id === it.id || r.item_code.trim().toLowerCase() === it.item_code.trim().toLowerCase(),
      ))
      if (replaceIndex === null && newItems.length) {
        setRows((prev) => [...prev, ...newItems.map((it) => rowFromInventoryItem({ ...EMPTY_BOM_ROW }, it))])
      }
      setImportNote('An already-added component was selected. Its existing row is highlighted; edit its Quantity there. Other new selections were added separately.')
      setReplaceIndex(null)
      setShowAdd(false)
      focusExistingRow(existingIdx)
      return
    }
    if (replaceIndex !== null) {
      const idx = replaceIndex
      setRows((prev) => prev.map((r, i) => (i === idx ? rowFromInventoryItem(r, selectedItems[0]) : r)))
    } else {
      setRows((prev) => [...prev, ...selectedItems.map((it) => rowFromInventoryItem({ ...EMPTY_BOM_ROW }, it))])
    }
    setReplaceIndex(null)
    setShowAdd(false)
  }

  function closeAddDialog() {
    setReplaceIndex(null)
    setShowAdd(false)
  }

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, i) => i !== index))
  }

  function toggleSelected(index: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  function removeSelected() {
    if (selected.size === 0) return
    setRows((prev) => prev.filter((_, i) => !selected.has(i)))
    setSelected(new Set())
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImportError(null)
    setImportNote(null)
    if (products.length === 0 || items.length === 0) {
      setImportError('Product Master / Inventory Master data is still loading. Please wait a moment and try again.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    try {
      const sheets = await parseBomWorkbook(file, products, items)
      if (sheets.length === 0) {
        setImportError(
          'No recognizable BOM rows found in that file. Make sure it has headers like BOM Line No., Item Code, Drawing No., Dimension, Qty, UOM.',
        )
        return
      }
      if (mode === 'new') {
        setMultiImport(sheets)
        return
      }
      // Edit / New Revision: only the sheet for this BOM's own Product can replace its lines.
      const target = sheets.find((s) => s.productId && s.productId === (base?.product_id ?? ''))
      if (!target) {
        setImportError(
          `The file has no sheet for this Product. Name the sheet after "${base?.product_code || base?.product_name}".`,
        )
        return
      }
      const issues = [
        ...(target.productError ? [target.productError] : []),
        ...target.rows.flatMap((r) => r.errors.map((er) => `Row ${r.excelRow}: ${er.field} — ${er.reason}`)),
      ]
      if (issues.length > 0) {
        setImportError(`Import rejected, nothing was changed. ${issues.slice(0, 5).join(' ')}${issues.length > 5 ? ` (+${issues.length - 5} more)` : ''}`)
        return
      }
      setRows(target.rows.map((r) => r.row))
      setSelected(new Set())
      setImportNote(
        `${target.rows.length} line${target.rows.length !== 1 ? 's' : ''} from sheet "${target.sheetName}" replaced the current lines. Click Save to apply.`,
      )
    } catch {
      setImportError('Could not read that file. Please upload a valid .xlsx, .xls or .csv file.')
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const totalImportIssues = multiImport
    ? multiImport.reduce((sum, p) => sum + (p.productError ? 1 : 0) + p.rows.reduce((s, r) => s + r.errors.length, 0), 0)
    : 0

  function validateRows(): string | null {
    if (rows.length === 0) return 'Add at least one part row before saving.'
    const seen = new Set<string>()
    const seenItems = new Map<string, string>()
    for (const r of rows) {
      const pos = r.pos_no.trim()
      if (!pos) return `Every part row needs a BOM Line No. (Item ${r.item_code || '—'}).`
      if (seen.has(pos.toLowerCase())) return `Duplicate BOM Line No. "${pos}". BOM Line No. must be unique within the BOM.`
      seen.add(pos.toLowerCase())
      const key = (r.item_id || r.item_code.trim().toLowerCase()).trim()
      if (key && seenItems.has(key)) {
        return `Inventory Item "${r.item_code}" already exists at BOM Line No. "${seenItems.get(key)}". Use one row per component; change its Quantity instead.`
      }
      if (key) seenItems.set(key, pos)
      if (!r.item_id) return `BOM Line No. "${pos}" must use an active Inventory Item. Use Change Item to select one.`
      const q = Number(r.qty.trim())
      if (!r.qty.trim() || Number.isNaN(q) || q <= 0) return `Quantity for BOM Line No. "${pos}" is required and must be greater than zero.`
    }
    return null
  }

  function finish(saved: BomMasterRecord) {
    guard.markSaved()
    onSaved(saved)
  }

  const cleanRows = () =>
    rows.map(({ _query, ...rest }) => {
      void _query
      return rest
    })

  function validateDates(): string | null {
    if (!reportDate.trim()) return 'Date is required.'
    if (!normalizeBomDate(reportDate)) return 'Date must be a valid calendar date in dd/mm/yyyy format.'
    if (!revDate.trim()) return 'Rev Date is required.'
    if (!normalizeBomDate(revDate)) return 'Rev Date must be a valid calendar date in dd/mm/yyyy format.'
    return null
  }

  async function handleSave() {
    setError(null)
    setExistingIdFromServer(null)

    if (multiImport) {
      if (multiImport.some((p) => p.productError || p.rows.some((r) => r.errors.length > 0))) {
        setError('Fix all mapping and validation errors below before saving. Nothing has been saved yet.')
        return
      }
      const multiDateError = validateDates()
      if (multiDateError) return setError(multiDateError)
      setSaving(true)
      try {
        const res = await fetch('/api/bom-master/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            doc_no: docNo,
            report_date: normalizeBomDate(reportDate),
            rev_date: normalizeBomDate(revDate),
            sheets: multiImport.map((p) => ({
              sheet_name: p.sheetName,
              product_id: p.productId,
              rows: p.rows.map((r) => r.row),
            })),
          }),
        })
        const json = await res.json()
        if (!res.ok) return setError(json.error ?? 'Failed to import the BOMs. Nothing was saved.')
        finish((json.boms as BomMasterRecord[])[0])
      } catch {
        setError('Unexpected error while saving the imported BOMs. Please try again.')
      } finally {
        setSaving(false)
      }
      return
    }

    if (mode === 'customized-create') {
      if (!config) return setError('Select a Customized Item ID that was created from an OC Product line.')
      if (mismatch) return setError('This Customized Item ID was created from a different standard Product.')
      if (existingForId) return setError('This Customized Item ID already has a BOM. Open it instead of creating another.')
    } else if (!isCustomized && !productId) {
      return setError('Select a Product from Product Master. Product Name and Product Code come from the selected Product.')
    }
    if (!isCustomized && !lockedProduct && !productCode.trim()) {
      return setError('The selected Product has no valid Product Code in Product Master, so a BOM cannot be saved.')
    }
    const dateError = validateDates()
    if (dateError) return setError(dateError)
    const rowError = validateRows()
    if (rowError) return setError(rowError)

    setSaving(true)
    try {
      let res: Response
      const common = {
        doc_no: docNo,
        report_date: normalizeBomDate(reportDate),
        rev_date: normalizeBomDate(revDate),
        rows: cleanRows(),
      }
      if (mode === 'edit' || mode === 'customized-edit') {
        res = await fetch(`/api/bom-master/${base!.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...common, product_id: productId }),
        })
      } else if (isCustomized) {
        res = await fetch('/api/bom-master/customized', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            mode === 'customized-create'
              ? { ...common, mode: 'create', source_bom_id: sourceBom!.id, customized_item_id: config!.customized_item_id }
              : { ...common, mode: 'revision', base_bom_id: base!.id },
          ),
        })
      } else {
        res = await fetch('/api/bom-master', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...common, product_id: productId }),
        })
      }
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save the BOM.')
        if (json.existing_bom_id) setExistingIdFromServer(String(json.existing_bom_id))
        return
      }
      finish(json.bom as BomMasterRecord)
    } catch {
      setError('Unexpected error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const existingToOpen = existingForId ?? existingBoms.find((b) => b.id === existingIdFromServer)
  const title =
    mode === 'new'
      ? 'New BOM'
      : mode === 'edit'
        ? `Edit BOM — ${base?.product_name ?? ''}`
        : mode === 'revision'
          ? `New Revision — ${base?.product_name ?? ''}`
          : mode === 'customized-create'
            ? 'Create Customized Product BOM'
            : mode === 'customized-revision'
              ? 'New Revision — Customized BOM'
              : 'Edit Customized BOM'
  const saveLabel = multiImport
    ? totalImportIssues > 0
      ? `Fix ${totalImportIssues} issue${totalImportIssues > 1 ? 's' : ''} to save`
      : `Save ${multiImport.length} BOM${multiImport.length > 1 ? 's' : ''}`
    : mode === 'edit' || mode === 'customized-edit'
      ? 'Save Changes'
      : mode === 'revision' || mode === 'customized-revision'
        ? 'Save New Revision'
        : isCustomized
          ? 'Save Customized BOM'
          : 'Save BOM'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={guard.requestLeave}>
            <ArrowLeft className="w-4 h-4" />
            Back to BOM list
          </Button>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={guard.requestLeave}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving || mismatch || Boolean(existingForId) || Boolean(multiImport && totalImportIssues > 0)}
            className="gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : saveLabel}
          </Button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {error && (
          <div className="p-3 rounded-lg flex flex-wrap items-center gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}
        {importError && (
          <div className="p-3 rounded-lg flex gap-2 bg-amber-50 border border-amber-200 text-amber-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{importError}</span>
          </div>
        )}
        {importNote && (
          <div className="p-3 rounded-lg flex gap-2 bg-blue-50 border border-blue-200 text-blue-800 text-sm">{importNote}</div>
        )}

        {mode === 'customized-create' && sourceBom && (
          <p className="text-sm text-slate-600">
            Copying from standard BOM <span className="font-semibold text-slate-900">{sourceBom.product_name}</span>
            {sourceBom.product_code ? ` (${sourceBom.product_code})` : ''}, Rev {sourceBom.rev_no || '—'}. The standard BOM is not
            changed.
          </p>
        )}
        {(mode === 'customized-edit' || mode === 'customized-revision') && base && (
          <p className="text-sm text-slate-600">
            Customized Item ID <span className="font-semibold text-slate-900">{base.customized_item_id}</span>
            {base.source_product_name ? ` · Source standard: ${base.source_product_name}` : ''}
            {base.source_rev_no ? ` Rev ${base.source_rev_no}` : ''}
          </p>
        )}
        {mode === 'revision' && base && (
          <p className="text-sm text-slate-600">
            Copying Rev {base.rev_no || '—'} of this BOM. Rev {base.rev_no || '—'} is not changed; the copy receives the next Rev No.
          </p>
        )}

        {/* Header */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {isCustomized ? (
            <div className="relative md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Customized Item ID {mode === 'customized-create' && <span className="text-red-500">*</span>}
              </label>
              {mode === 'customized-create' ? (
                <>
                  <div className="relative">
                    <input
                      type="text"
                      value={idQuery}
                      onChange={(e) => handleIdQueryChange(e.target.value)}
                      onFocus={() => setShowIdDropdown(true)}
                      onBlur={() => setTimeout(() => setShowIdDropdown(false), 150)}
                      placeholder="Search Customized Item ID or description (created from an OC Product line)"
                      autoComplete="off"
                      className={`${headerInputCls} pl-8`}
                    />
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  {config && (
                    <p className="mt-1 text-[11px] text-blue-600 flex items-center gap-1">
                      <Link2 className="w-3 h-3" /> {config.description || config.customized_item_id}
                      {config.source_product_name ? ` · from ${config.source_product_name}` : ''}
                    </p>
                  )}
                  {showIdDropdown && (
                    <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-md shadow-lg">
                      {(configData?.configs ?? []).length === 0 ? (
                        <p className="px-3 py-2 text-sm text-slate-500">
                          {configData?.unavailable
                            ? 'Customized Item configurations are not set up yet.'
                            : 'No saved Customized Item ID found. Create it first from an OC Product line.'}
                        </p>
                      ) : (
                        (configData?.configs ?? []).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault()
                              handleSelectConfig(c)
                            }}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center justify-between gap-2"
                          >
                            <span className="text-slate-900 truncate">{c.customized_item_id}</span>
                            <span className="text-slate-400 text-xs truncate">{c.description || c.source_product_name || ''}</span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </>
              ) : (
                <input type="text" value={customizedItemId} readOnly disabled className={`${headerInputCls} ${lockedCls}`} />
              )}
            </div>
          ) : (
            <>
              <div className="relative">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Product / Item Name <span className="text-red-500">*</span>
                </label>
                {multiImport ? (
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={multiImport.length === 1 ? multiImport[0].productName : `${multiImport.length} products — mapped per sheet`}
                    className={`${headerInputCls} ${lockedCls}`}
                  />
                ) : lockedProduct ? (
                  <input type="text" readOnly disabled value={productName} className={`${headerInputCls} ${lockedCls}`} />
                ) : (
                  <>
                    <div className="relative">
                      <input
                        type="text"
                        value={productQuery}
                        onChange={(e) => handleProductQueryChange(e.target.value)}
                        onFocus={() => setShowProductDropdown(true)}
                        onBlur={() => setTimeout(() => setShowProductDropdown(false), 150)}
                        placeholder="Search and select from Product Master..."
                        autoComplete="off"
                        className={`${headerInputCls} pl-8`}
                      />
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                    {showProductDropdown && filteredProducts.length > 0 && (
                      <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-md shadow-lg">
                        {filteredProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault()
                              handleSelectProduct(p)
                            }}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center justify-between gap-2"
                          >
                            <span className="text-slate-900">{p.product_name}</span>
                            <span className="text-slate-400 text-xs">{p.product_code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
                {(productId || lockedProduct) && !multiImport && (
                  <p className="mt-1 text-[11px] text-blue-600 flex items-center gap-1">
                    <Link2 className="w-3 h-3" /> Linked to Product Master
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                  Product Code <Lock className="w-3 h-3 text-slate-400" />
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={multiImport ? (multiImport.length === 1 ? multiImport[0].productCode : 'Per sheet below') : productCode}
                  placeholder="Fetched from the selected Product"
                  className={`${headerInputCls} ${lockedCls}`}
                />
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
              Rev No <Lock className="w-3 h-3 text-slate-400" />
            </label>
            <input
              type="text"
              value={multiImport ? 'Assigned per Product' : revNo}
              readOnly
              disabled
              className={`${headerInputCls} ${lockedCls}`}
            />
            <p className="mt-1 text-[11px] text-slate-400">Assigned by the system.</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Doc No</label>
            <input type="text" value={docNo} onChange={(e) => setDocNo(e.target.value)} placeholder="Optional" className={headerInputCls} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Date <span className="text-red-500">*</span>
            </label>
            <BomDateField value={reportDate} onChange={setReportDate} label="Date" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Rev Date <span className="text-red-500">*</span>
            </label>
            <BomDateField value={revDate} onChange={setRevDate} label="Rev Date" />
          </div>
        </div>

        {mismatch && config && (
          <div className="p-3 rounded-lg flex gap-2 bg-red-50 border border-red-200 text-red-800 text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>
              &quot;{config.customized_item_id}&quot; was created from {config.source_product_name || config.source_product_code || 'a different Product'}, which does not match
              this standard BOM. Choose a Customized Item ID created from {sourceBom?.product_name}.
            </span>
          </div>
        )}
        {existingToOpen && (
          <div className="p-3 rounded-lg flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 text-amber-800 text-sm">
            <span>
              &quot;{existingToOpen.customized_item_id}&quot; already has a BOM (Rev {existingToOpen.rev_no}). A second BOM cannot be created for the same Customized Item ID.
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => onOpenExisting(existingToOpen)}>
              Open saved BOM
            </Button>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {!multiImport && (
            <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => setShowAdd(true)}>
              <Plus className="w-4 h-4" />
              Add Item
            </Button>
          )}
          {isCustomized && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2 text-red-600 hover:text-red-700"
              disabled={selected.size === 0}
              onClick={removeSelected}
            >
              <Trash2 className="w-4 h-4" />
              Remove selected{selected.size > 0 ? ` (${selected.size})` : ''}
            </Button>
          )}
          {canImport && (
            <>
              <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => fileInputRef.current?.click()}>
                <Upload className="w-4 h-4" />
                Import Excel/CSV
              </Button>
              <Button type="button" variant="outline" size="sm" className="gap-2" onClick={downloadBomTemplate}>
                <Download className="w-4 h-4" />
                Download BOM Template
              </Button>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportFile} />
            </>
          )}
          <span className="text-xs text-slate-400">
            {isCustomized
              ? 'Item Code, Item Name, Material and UOM come from Inventory Master. Tick lines and use Remove selected to drop them.'
              : mode === 'new'
                ? 'Name each sheet after an existing Product Name or Product Code. Item Name, UOM and MOC / Material Grade are always fetched from Inventory Master; missing Products or Items are reported as errors, never created.'
                : 'Importing replaces this BOM\u2019s lines from the sheet named after its Product; click Save to apply. Item Name, UOM and Material always come from Inventory Master.'}
          </span>
        </div>

        {multiImport ? (
          <div className="border border-slate-200 rounded-lg p-4 space-y-4 bg-slate-50">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-700">
                {multiImport.length} sheet{multiImport.length > 1 ? 's' : ''} detected from this file — review the mappings below.
                {totalImportIssues > 0 && (
                  <span className="ml-2 text-red-600 font-semibold">
                    {totalImportIssues} issue{totalImportIssues > 1 ? 's' : ''} must be fixed before saving.
                  </span>
                )}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => setMultiImport(null)}>
                Cancel Import
              </Button>
            </div>
            {multiImport.map((sheet, si) => (
              <div key={si} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className={`px-3 py-2.5 flex items-center justify-between gap-3 ${sheet.productError ? 'bg-red-50' : 'bg-slate-50'}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">
                      Sheet: {sheet.sheetName}
                      <span className="ml-2 text-xs text-slate-500 font-normal">
                        {sheet.rows.length} row{sheet.rows.length !== 1 ? 's' : ''}
                      </span>
                    </p>
                    {sheet.productError ? (
                      <p className="text-xs text-red-700 flex items-center gap-1 mt-0.5">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        {sheet.productError}
                      </p>
                    ) : (
                      <p className="text-xs text-blue-600 flex items-center gap-1 mt-0.5">
                        <Link2 className="w-3 h-3 flex-shrink-0" />
                        Mapped to Product Master: {sheet.productName} (Code: {sheet.productCode})
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setMultiImport((prev) => {
                        const next = (prev ?? []).filter((_, i) => i !== si)
                        return next.length > 0 ? next : null
                      })
                    }
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded transition-colors flex-shrink-0"
                    title="Remove this sheet from import"
                    aria-label="Remove this sheet from import"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-left text-slate-600">
                        <th className="px-2 py-1.5 font-medium">Row</th>
                        <th className="px-2 py-1.5 font-medium">BOM Line No.</th>
                        <th className="px-2 py-1.5 font-medium">Item Code</th>
                        <th className="px-2 py-1.5 font-medium">Item Name</th>
                        <th className="px-2 py-1.5 font-medium">MOC</th>
                        <th className="px-2 py-1.5 font-medium">Qty</th>
                        <th className="px-2 py-1.5 font-medium">UOM</th>
                        <th className="px-2 py-1.5 font-medium">Issues</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.rows.map((r, ri) => (
                        <tr key={ri} className={`border-t border-slate-100 ${r.errors.length > 0 ? 'bg-red-50/70' : ''}`}>
                          <td className="px-2 py-1.5 text-slate-400">{r.excelRow}</td>
                          <td className="px-2 py-1.5 text-slate-700">{r.row.pos_no || '—'}</td>
                          <td className="px-2 py-1.5 text-slate-700 whitespace-nowrap">{r.row.item_code || '—'}</td>
                          <td className="px-2 py-1.5 text-slate-700 break-words min-w-[14rem]">{r.row.part_name || '—'}</td>
                          <td className="px-2 py-1.5 text-slate-700">{r.row.material || '—'}</td>
                          <td className="px-2 py-1.5 text-slate-700">{r.row.qty || '—'}</td>
                          <td className="px-2 py-1.5 text-slate-700">{r.row.uom || '—'}</td>
                          <td className="px-2 py-1.5 text-red-700">
                            {r.errors.map((er, ei) => (
                              <div key={ei} className="flex items-start gap-1">
                                <AlertCircle className="w-3 h-3 flex-shrink-0 mt-0.5" />
                                <span>
                                  {er.field}: {er.reason}
                                </span>
                              </div>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-sm min-w-[1300px]">
              <thead>
                <tr className="bg-slate-100 text-left text-slate-600">
                  {isCustomized && <th className="px-2 py-2 w-10" />}
                  <th className="px-2 py-2 font-medium w-24">BOM Line No.</th>
                  <th className="px-2 py-2 font-medium min-w-[13rem]">Item Code</th>
                  <th className="px-2 py-2 font-medium min-w-[20rem]">Item Name</th>
                  <th className="px-2 py-2 font-medium min-w-[9rem]">Drawing No.</th>
                  <th className="px-2 py-2 font-medium min-w-[10rem]">Drawing Reviewed Date</th>
                  <th className="px-2 py-2 font-medium min-w-[9rem]">Dimension</th>
                  <th className="px-2 py-2 font-medium min-w-[9rem]">Material</th>
                  <th className="px-2 py-2 font-medium w-24">Qty</th>
                  <th className="px-2 py-2 font-medium w-20">UOM</th>
                  <th className="px-2 py-2 font-medium min-w-[10rem]">Remarks</th>
                  {!isCustomized && <th className="px-2 py-2 w-10" />}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={isCustomized ? 11 : 11} className="px-4 py-8 text-center text-slate-400">
                      No components yet. Click Add Item to choose Inventory Items.
                    </td>
                  </tr>
                )}
                {rows.map((row, i) => (
                  <tr id={`bom-component-row-${i}`} key={i} className={`border-t align-top ${focusedRowIndex === i ? "border-blue-500 bg-blue-50" : "border-slate-100"}`}>
                    {isCustomized && (
                      <td className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={selected.has(i)}
                          onChange={() => toggleSelected(i)}
                          aria-label={`Select line ${row.pos_no || i + 1} to remove`}
                        />
                      </td>
                    )}
                    <td className="px-1.5 py-1.5">
                      <input type="text" value={row.pos_no} onChange={(e) => updateRow(i, { pos_no: e.target.value })} className={cellInputCls} />
                    </td>
                    <td className="px-1.5 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium text-slate-900 whitespace-nowrap">{row.item_code || '—'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setReplaceIndex(i)
                            setShowAdd(true)
                          }}
                          title="Change Item (select another active Inventory Item)"
                          aria-label="Change Item"
                          className="p-1 text-slate-400 hover:text-blue-600 rounded"
                        >
                          <Repeat2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {!row.item_id && (
                        <p className="text-[11px] text-red-600 mt-0.5">Not an active Inventory Item — change it.</p>
                      )}
                    </td>
                    <td className="px-2 py-2 text-sm text-slate-700 break-words whitespace-normal">{row.part_name || '—'}</td>
                    <td className="px-1.5 py-1.5">
                      <input type="text" value={row.drawing_no} onChange={(e) => updateRow(i, { drawing_no: e.target.value })} className={cellInputCls} />
                    </td>
                    <td className="px-1.5 py-1.5">
                      <input
                        type="text"
                        value={row.drawing_reviewed_date}
                        onChange={(e) => updateRow(i, { drawing_reviewed_date: e.target.value })}
                        className={cellInputCls}
                      />
                    </td>
                    <td className="px-1.5 py-1.5">
                      <input type="text" value={row.dimension} onChange={(e) => updateRow(i, { dimension: e.target.value })} className={cellInputCls} />
                    </td>
                    <td className="px-2 py-2 text-sm text-slate-700 break-words">{row.material || '—'}</td>
                    <td className="px-1.5 py-1.5">
                      <input id={`bom-component-qty-${i}`} type="text" value={row.qty} onChange={(e) => updateRow(i, { qty: e.target.value })} className={cellInputCls} />
                    </td>
                    <td className="px-2 py-2 text-sm text-slate-700">{row.uom || '—'}</td>
                    <td className="px-1.5 py-1.5">
                      <input type="text" value={row.remarks} onChange={(e) => updateRow(i, { remarks: e.target.value })} className={cellInputCls} />
                    </td>
                    {!isCustomized && (
                      <td className="px-1.5 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(i)}
                          className="p-1.5 text-red-500 hover:bg-red-50 rounded transition-colors"
                          title="Remove row"
                          aria-label="Remove row"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex gap-2 pt-4 border-t border-slate-200">
          <Button
            onClick={handleSave}
            disabled={saving || mismatch || Boolean(existingForId) || Boolean(multiImport && totalImportIssues > 0)}
            className="gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : saveLabel}
          </Button>
          <Button type="button" variant="outline" onClick={guard.requestLeave}>
            Cancel
          </Button>
        </div>
      </div>

      {showAdd && (
        <AddItemDialog
          items={items}
          loading={itemsLoading}
          single={replaceIndex !== null}
          onCancel={closeAddDialog}
          onAdd={handleAddSelected}
        />
      )}
      {guard.dialog}
    </div>
  )
}
