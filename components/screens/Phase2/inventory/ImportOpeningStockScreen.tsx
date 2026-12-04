'use client'

import React, { useRef, useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import * as XLSX from 'xlsx'
import { ArrowLeft, Loader2, AlertCircle, FileSpreadsheet, Download, Upload, CheckCircle2, X } from 'lucide-react'
import { todayIso, isValidIsoDate } from '@/lib/inventory/stock-rules'

const fetcher = (url: string) =>
  fetch(url).then(r => {
    if (!r.ok) throw new Error('Request failed')
    return r.json()
  })

interface ItemLite {
  id: string
  item_code: string
  item_name: string
  uom_abbr: string | null
  uom_name: string | null
  store_location_name: string | null
}

interface RowError {
  row: number
  item_code?: string
  reason: string
}

const TEMPLATE_HEADERS = ['Item Code', 'Item Name', 'UOM', 'Opening Quantity', 'Store/Location', 'Comment']

export function ImportOpeningStockScreen() {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { data: itemsData } = useSWR<{ items: ItemLite[] }>('/api/inventory/items', fetcher)
  const items = itemsData?.items ?? []

  const [asOnDate, setAsOnDate] = useState(() => todayIso())
  const [fileName, setFileName] = useState<string | null>(null)
  const [parsedRows, setParsedRows] = useState<Record<string, any>[]>([])
  const [parseError, setParseError] = useState<string | null>(null)
  const [rowErrors, setRowErrors] = useState<RowError[]>([])
  const [posting, setPosting] = useState(false)
  const [postedCount, setPostedCount] = useState<number | null>(null)
  const [postError, setPostError] = useState<string | null>(null)

  function downloadTemplate() {
    const rows = items.map(i => ({
      'Item Code': i.item_code,
      'Item Name': i.item_name,
      'UOM': i.uom_abbr ?? i.uom_name ?? '',
      'Opening Quantity': '',
      'Store/Location': i.store_location_name ?? '',
      'Comment': '',
    }))

    const worksheet = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [
      { 'Item Code': '', 'Item Name': '', 'UOM': '', 'Opening Quantity': '', 'Store/Location': '', 'Comment': '' },
    ], { header: TEMPLATE_HEADERS })
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Opening Stock')
    XLSX.writeFile(workbook, 'opening-stock-template.xlsx')
  }

  function resetUpload() {
    setFileName(null)
    setParsedRows([])
    setParseError(null)
    setRowErrors([])
    setPostedCount(null)
    setPostError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setParseError(null)
    setRowErrors([])
    setPostedCount(null)
    setPostError(null)
    setFileName(file.name)

    try {
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      const json = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '' })

      if (json.length === 0) {
        setParseError('The uploaded file has no data rows.')
        setParsedRows([])
        return
      }

      setParsedRows(json)
    } catch (err: any) {
      setParseError('Could not read this file. Please upload the downloaded template in .xlsx format.')
      setParsedRows([])
    }
  }

  async function handlePost() {
    if (!isValidIsoDate(asOnDate)) {
      setPostError('As On Date is required and must be a valid date.')
      return
    }
    if (asOnDate > todayIso()) {
      setPostError('As On Date cannot be a future date.')
      return
    }
    if (parsedRows.length === 0) {
      setPostError('Upload a completed file before posting.')
      return
    }

    setPosting(true)
    setPostError(null)
    setRowErrors([])

    try {
      const rows = parsedRows.map((r, idx) => ({
        row: idx + 2, // account for header row in the spreadsheet
        item_code: r['Item Code'],
        opening_quantity: r['Opening Quantity'],
        store_location: r['Store/Location'],
        comment: r['Comment'],
      }))

      const res = await fetch('/api/inventory/items/import-opening-stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ as_on_date: asOnDate, rows }),
      })

      const json = await res.json()

      if (!res.ok) {
        if (Array.isArray(json.errors)) {
          setRowErrors(json.errors)
        } else {
          setPostError(json.error ?? 'Failed to import opening stock.')
        }
        return
      }

      setPostedCount(json.posted_rows ?? parsedRows.length)
      setParsedRows([])
      setFileName(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (e: any) {
      setPostError(e.message ?? 'Something went wrong.')
    } finally {
      setPosting(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/dashboard/inventory-master" className="flex items-center gap-1 hover:text-slate-700 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          Inventory Master
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">Import Opening Stock</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl px-6 py-5">
        <div className="flex items-center gap-2 mb-1">
          <FileSpreadsheet className="w-5 h-5 text-blue-600" />
          <h1 className="text-lg font-bold text-slate-900">Import Opening Stock</h1>
        </div>
        <p className="text-xs text-slate-500 mb-5">
          Use this to enter opening stock for many items at once. Create the items in Item Master first, then download the template, fill in the physical opening quantities, and upload the completed file.
        </p>

        {/* Step 1: As On Date */}
        <div className="mb-5">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            As On Date (applies to every row in this import) <span className="text-red-500">*</span>
          </label>
          <input
            type="date"
            max={todayIso()}
            value={asOnDate}
            onChange={e => setAsOnDate(e.target.value)}
            className="w-56 border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>

        {/* Step 2: Download template */}
        <div className="mb-5">
          <button
            onClick={downloadTemplate}
            className="flex items-center gap-2 px-4 py-2 border border-blue-600 text-blue-600 hover:bg-blue-50 rounded-md text-sm font-medium transition-colors"
          >
            <Download className="w-4 h-4" />
            Download Excel Template
          </button>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Item Code, Item Name and UOM are pre-filled for reference — enter Opening Quantity (and Store/Location, if used) against each item. Opening Stock can be posted only once per item, and only before any other stock transaction.
          </p>
        </div>

        {/* Step 3: Upload completed file */}
        <div className="mb-5">
          <label className="block text-xs font-medium text-slate-600 mb-1">Upload Completed File</label>
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
              id="opening-stock-file"
            />
            <label
              htmlFor="opening-stock-file"
              className="flex items-center gap-2 px-4 py-2 bg-slate-50 border border-slate-300 rounded-md text-sm text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4" />
              Choose File
            </label>
            {fileName && (
              <span className="flex items-center gap-1.5 text-xs text-slate-600">
                {fileName}
                <button onClick={resetUpload} className="text-slate-400 hover:text-slate-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>
        </div>

        {parseError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mb-4">{parseError}</p>
        )}

        {parsedRows.length > 0 && (
          <div className="mb-5">
            <p className="text-xs font-medium text-slate-600 mb-2">{parsedRows.length} row(s) ready to validate and post</p>
            <div className="border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    {TEMPLATE_HEADERS.map(h => (
                      <th key={h} className="px-3 py-2 text-left font-semibold text-slate-500 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {parsedRows.slice(0, 50).map((r, idx) => (
                    <tr key={idx}>
                      {TEMPLATE_HEADERS.map(h => (
                        <td key={h} className="px-3 py-1.5 text-slate-700 whitespace-nowrap">{String(r[h] ?? '')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {rowErrors.length > 0 && (
          <div className="mb-5 bg-red-50 border border-red-200 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <p className="text-sm font-semibold text-red-700">
                {rowErrors.length} row(s) failed validation — nothing was posted. Fix these and upload again.
              </p>
            </div>
            <div className="max-h-48 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-red-600">
                    <th className="px-2 py-1">Row</th>
                    <th className="px-2 py-1">Item Code</th>
                    <th className="px-2 py-1">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {rowErrors.map((e, idx) => (
                    <tr key={idx} className="border-t border-red-100">
                      <td className="px-2 py-1 text-red-700">{e.row}</td>
                      <td className="px-2 py-1 text-red-700">{e.item_code ?? '—'}</td>
                      <td className="px-2 py-1 text-red-700">{e.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {postError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mb-4">{postError}</p>
        )}

        {postedCount !== null && (
          <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 mb-4 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> {postedCount} row(s) posted successfully as opening stock.
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <Link
            href="/dashboard/inventory-master"
            className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
          >
            Close
          </Link>
          <button
            onClick={handlePost}
            disabled={posting || parsedRows.length === 0}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {posting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Validate &amp; Post
          </button>
        </div>
      </div>
    </div>
  )
}
