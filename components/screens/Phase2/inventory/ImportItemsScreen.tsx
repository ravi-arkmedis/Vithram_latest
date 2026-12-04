'use client'

import React, { useRef, useState } from 'react'
import Link from 'next/link'
import { useSWRConfig } from 'swr'
import * as XLSX from 'xlsx'
import { ArrowLeft, Loader2, AlertCircle, FileSpreadsheet, Download, Upload, CheckCircle2, X } from 'lucide-react'

const TEMPLATE_HEADERS = [
  'Item Code*',
  'Item Name*',
  'Item Type*',
  'UOM*',
  'Minimum Level*',
  'Reorder Level*',
  'Preferred Fulfillment Method*',
  'QC Required*',
  'Maximum Level',
  'Category',
  'MOC / Material Grade',
  'Lead Time in Days',
  'Store Location',
  'Rack/Bin',
  'HSN/SAC Code',
  'Default Selling Rate',
  'Default GST Percentage',
]

const INSTRUCTIONS: string[][] = [
  ['Import / Update Items — Instructions'],
  [''],
  ['General'],
  ['Item Code is required on every row. It identifies the Item.'],
  ['A new Item Code creates a new Item (after validation). An existing Item Code updates that same Item.'],
  ['Changing the code in Excel does not rename an existing Item.'],
  ['Columns marked with * are mandatory when creating a new Item, irrespective of Item Type.'],
  [''],
  ['Creating new Items'],
  ['Item Code, Item Name, Item Type, UOM, Minimum Level, Reorder Level, Preferred Fulfillment Method and QC Required (Yes or No) must be supplied.'],
  ['MOC / Material Grade is optional for every Item Type. Other blank optional cells stay empty.'],
  ['New Items are created as Active with zero stock. There is no Status column.'],
  [''],
  ['Updating existing Items'],
  ['A supplied value updates the field. A blank cell leaves the saved value unchanged, including mandatory fields.'],
  ['Optional saved values cannot be cleared through Excel. Clear them in Edit Item. Mandatory fields cannot be cleared.'],
  ['The Item status is never changed by this import.'],
  ['The same restrictions as Edit Item apply.'],
  ['UOM can be changed only for an Item never used in a BOM or any posted stock transaction, even if its stock is now zero.'],
  [''],
  ['Validation rules'],
  ['Minimum Level <= Reorder Level <= Maximum Level. Maximum Level follows the same rule as Create/Edit Item (blank means not set).'],
  ['Nos, Pcs, Box and Set Items take whole-number levels. Kg, Litres and Metres Items take up to two decimal places.'],
  ['Lead Time in Days is a whole number of days (zero or more).'],
  ['Default GST Percentage is 0 to 100 with at most two decimals. Blank is never treated as 0% GST or tax exempt.'],
  ['Default Selling Rate is zero or more. A blank rate is not replaced by any default.'],
  ['Item Type, UOM, Preferred Fulfillment Method, Category and Store Location must match the values on the Allowed Values sheet.'],
  [''],
  ['Rejection'],
  ['Duplicate Item Codes in the file are reported with all affected row numbers.'],
  ['If any row is invalid, the entire file is rejected. No Items are created or updated.'],
  [''],
  ['Scope'],
  ['This import does not include stock quantities, post stock movements or create purchase or production orders. Use Import Opening Stock for opening quantities.'],
]

interface ErrorRow { row: number; item_code: string; column: string; reason: string }
interface NewRow { row: number; item_code: string; item_name: string; item_type: string }
interface UpdateRow { row: number; item_code: string; item_name: string; changed: string[] }

interface ParsedFile {
  headers: string[]
  rows: { row: number; cells: Record<string, unknown> }[]
}

interface PreviewState {
  errors: ErrorRow[]
  newItems: NewRow[]
  updates: UpdateRow[]
}

async function loadLookup(type: string): Promise<{ id: string; name: string }[]> {
  const res = await fetch(`/api/inventory/lookup/${type}`)
  if (!res.ok) throw new Error('Could not load allowed values.')
  const json = await res.json()
  return json.items ?? []
}

export function ImportItemsScreen() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { mutate } = useSWRConfig()

  const [fileName, setFileName] = useState<string | null>(null)
  const [parsed, setParsed] = useState<ParsedFile | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState<'template' | 'preview' | 'apply' | null>(null)
  const [result, setResult] = useState<{ created: number; updated: number; unchanged: number } | null>(null)

  async function downloadTemplate() {
    setBusy('template')
    setMessage(null)
    try {
      const [types, uoms, fulfs, cats, locs] = await Promise.all([
        loadLookup('item-types'),
        loadLookup('uoms'),
        loadLookup('fulfillment-methods'),
        loadLookup('categories'),
        loadLookup('store-locations'),
      ])

      const wb = XLSX.utils.book_new()
      const items = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS])
      items['!cols'] = TEMPLATE_HEADERS.map(h => ({ wch: Math.max(14, h.length + 2) }))
      XLSX.utils.book_append_sheet(wb, items, 'Items')

      const instr = XLSX.utils.aoa_to_sheet(INSTRUCTIONS)
      instr['!cols'] = [{ wch: 130 }]
      XLSX.utils.book_append_sheet(wb, instr, 'Instructions')

      const cols: [string, string[]][] = [
        ['Item Type', types.map(t => t.name)],
        ['UOM', uoms.map(u => ((u as any).abbreviation ? `${(u as any).abbreviation}` : u.name))],
        ['Preferred Fulfillment Method', fulfs.map(f => f.name)],
        ['QC Required', ['Yes', 'No']],
        ['Category', cats.map(c => c.name)],
        ['Store Location', locs.map(l => l.name)],
      ]
      const longest = Math.max(...cols.map(([, v]) => v.length))
      const aoa: string[][] = [cols.map(([h]) => h)]
      for (let i = 0; i < longest; i++) aoa.push(cols.map(([, v]) => v[i] ?? ''))
      const allowed = XLSX.utils.aoa_to_sheet(aoa)
      allowed['!cols'] = cols.map(() => ({ wch: 28 }))
      XLSX.utils.book_append_sheet(wb, allowed, 'Allowed Values')

      XLSX.writeFile(wb, 'import-update-items-template.xlsx')
    } catch (e: any) {
      setMessage(e.message ?? 'Could not build the template.')
    } finally {
      setBusy(null)
    }
  }

  function resetUpload() {
    setFileName(null)
    setParsed(null)
    setPreview(null)
    setMessage(null)
    setResult(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function callApi(mode: 'preview' | 'apply', file: ParsedFile) {
    const res = await fetch('/api/inventory/items/import-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, headers: file.headers, rows: file.rows }),
    })
    const json = await res.json().catch(() => ({}))
    return { ok: res.ok, json }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setMessage(null)
    setPreview(null)
    setResult(null)
    setParsed(null)
    setFileName(file.name)
    setBusy('preview')

    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
      const sheet = wb.Sheets['Items'] ?? wb.Sheets[wb.SheetNames[0]]
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: true })
      const headers = ((aoa[0] ?? []) as unknown[]).map(h => String(h ?? '').trim()).filter(Boolean)

      const rows: ParsedFile['rows'] = []
      for (let i = 1; i < aoa.length; i++) {
        const line = aoa[i] as unknown[]
        const cells: Record<string, unknown> = {}
        let any = false
        headers.forEach((h, idx) => {
          const v = line[idx]
          cells[h] = v ?? ''
          if (String(v ?? '').trim() !== '') any = true
        })
        if (any) rows.push({ row: i + 1, cells })
      }

      const file2: ParsedFile = { headers, rows }
      setParsed(file2)

      const { ok, json } = await callApi('preview', file2)
      if (!ok && !Array.isArray(json.errors)) {
        setMessage(json.error ?? 'Could not validate this file.')
        return
      }
      setPreview({
        errors: json.errors ?? [],
        newItems: json.new_items ?? [],
        updates: json.updates ?? [],
      })
      if (!ok && json.error) setMessage(json.error)
    } catch {
      setMessage('Could not read this file. Please upload the downloaded template in .xlsx format.')
    } finally {
      setBusy(null)
    }
  }

  async function handleConfirm() {
    if (!parsed || !preview || preview.errors.length > 0) return
    setBusy('apply')
    setMessage(null)
    try {
      const { ok, json } = await callApi('apply', parsed)
      if (!ok) {
        if (Array.isArray(json.errors) && json.errors.length > 0) {
          setPreview({ errors: json.errors, newItems: [], updates: [] })
        }
        setMessage(json.error ?? 'The import failed. No Items were created or updated.')
        return
      }
      setResult({ created: json.created ?? 0, updated: json.updated ?? 0, unchanged: json.unchanged ?? 0 })
      setPreview(null)
      setParsed(null)
      setFileName(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/inventory/items'))
    } catch (e: any) {
      setMessage(e.message ?? 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const hasErrors = (preview?.errors.length ?? 0) > 0

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/dashboard/inventory-master" className="flex items-center gap-1 hover:text-slate-700 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          Inventory Master
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">Import / Update Items</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl px-6 py-5">
        <div className="flex items-center gap-2 mb-1">
          <FileSpreadsheet className="w-5 h-5 text-blue-600" />
          <h1 className="text-lg font-bold text-slate-900">Import / Update Items</h1>
        </div>
        <p className="text-xs text-slate-500 mb-5">
          Create new Items or update existing ones by Item Code. The file is validated first and nothing is saved until you confirm. If any row is invalid, the whole file is rejected. Stock quantities are not part of this import.
        </p>

        <div className="mb-5">
          <button
            onClick={downloadTemplate}
            disabled={busy === 'template'}
            className="flex items-center gap-2 px-4 py-2 border border-blue-600 text-blue-600 hover:bg-blue-50 rounded-md text-sm font-medium transition-colors disabled:opacity-50"
          >
            {busy === 'template' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Download Excel Template
          </button>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Headers marked * are mandatory when creating a new Item. For an existing Item, blank cells keep the saved values. See the Instructions sheet in the template.
          </p>
        </div>

        <div className="mb-5">
          <label className="block text-xs font-medium text-slate-600 mb-1">Upload Completed File</label>
          <div className="flex items-center gap-3">
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleFileChange} className="hidden" id="import-items-file" />
            <label
              htmlFor="import-items-file"
              className="flex items-center gap-2 px-4 py-2 bg-slate-50 border border-slate-300 rounded-md text-sm text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4" />
              Choose File
            </label>
            {fileName && (
              <span className="flex items-center gap-1.5 text-xs text-slate-600">
                {fileName}
                <button onClick={resetUpload} className="text-slate-400 hover:text-slate-600" aria-label="Remove file">
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
            {busy === 'preview' && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
          </div>
        </div>

        {message && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mb-4">{message}</p>
        )}

        {result && (
          <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 mb-4 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Import complete: {result.created} created, {result.updated} updated, {result.unchanged} unchanged.
          </p>
        )}

        {preview && hasErrors && (
          <div className="mb-5 bg-red-50 border border-red-200 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <p className="text-sm font-semibold text-red-700">
                {preview.errors.length} error(s) found — the whole file is rejected and nothing was saved. Correct the file and upload again.
              </p>
            </div>
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-red-600">
                    <th className="px-2 py-1">Excel Row</th>
                    <th className="px-2 py-1">Item Code</th>
                    <th className="px-2 py-1">Column</th>
                    <th className="px-2 py-1">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.errors.map((e, idx) => (
                    <tr key={idx} className="border-t border-red-100 align-top">
                      <td className="px-2 py-1 text-red-700">{e.row}</td>
                      <td className="px-2 py-1 text-red-700">{e.item_code || '—'}</td>
                      <td className="px-2 py-1 text-red-700">{e.column || '—'}</td>
                      <td className="px-2 py-1 text-red-700">{e.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {preview && !hasErrors && (
          <div className="mb-5 space-y-4">
            <section>
              <h2 className="text-xs font-semibold text-slate-700 mb-1.5">New Items ({preview.newItems.length})</h2>
              {preview.newItems.length === 0 ? (
                <p className="text-xs text-slate-400">No new Items in this file.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr className="text-left text-slate-500">
                        <th className="px-3 py-2">Excel Row</th>
                        <th className="px-3 py-2">Item Code</th>
                        <th className="px-3 py-2">Item Name</th>
                        <th className="px-3 py-2">Item Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {preview.newItems.map(n => (
                        <tr key={n.row}>
                          <td className="px-3 py-1.5 text-slate-600">{n.row}</td>
                          <td className="px-3 py-1.5 text-slate-800">{n.item_code}</td>
                          <td className="px-3 py-1.5 text-slate-700">{n.item_name}</td>
                          <td className="px-3 py-1.5 text-slate-700">{n.item_type}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section>
              <h2 className="text-xs font-semibold text-slate-700 mb-1.5">Updates to existing Items ({preview.updates.length})</h2>
              {preview.updates.length === 0 ? (
                <p className="text-xs text-slate-400">No existing Items will be updated.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr className="text-left text-slate-500">
                        <th className="px-3 py-2">Excel Row</th>
                        <th className="px-3 py-2">Item Code</th>
                        <th className="px-3 py-2">Item Name</th>
                        <th className="px-3 py-2">Fields to change</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {preview.updates.map(u => (
                        <tr key={u.row}>
                          <td className="px-3 py-1.5 text-slate-600">{u.row}</td>
                          <td className="px-3 py-1.5 text-slate-800">{u.item_code}</td>
                          <td className="px-3 py-1.5 text-slate-700">{u.item_name}</td>
                          <td className="px-3 py-1.5 text-slate-700">{u.changed.length > 0 ? u.changed.join(', ') : 'No changes'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <Link
            href="/dashboard/inventory-master"
            className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
          >
            Close
          </Link>
          <button
            onClick={handleConfirm}
            disabled={busy !== null || !preview || hasErrors || preview.newItems.length + preview.updates.length === 0}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy === 'apply' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Confirm &amp; Apply
          </button>
        </div>
      </div>
    </div>
  )
}
