'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { Fragment, useCallback, useMemo, useState } from 'react'
import {
  Plus,
  RefreshCw,
  FileSpreadsheet,
  Search,
  Eye,
  PackageCheck,
  FileText,
  FilePenLine,
  History,
  Copy,
  ChevronRight,
  ChevronDown,
  Download,
  Loader2,
} from 'lucide-react'
import { SalesQuotationPdfCapture } from '@/components/screens/production/SalesQuotationPdfCapture'
import { exportSalesQuotationToExcel } from '@/components/screens/production/exportSalesQuotation'

const fetcher = (url: string) => fetch(url).then((r) => r.json())

function money(n: number): string {
  return `₹ ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDate(value?: string | null): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

type Quotation = Record<string, any>

interface QuotationGroup {
  key: string
  latest: Quotation
  earlier: Quotation[]
}

const norm = (v: unknown) => String(v ?? '').toLowerCase()

/** Searchable text of one saved version, split by the field it comes from. */
function searchFields(q: Quotation) {
  const rows = (Array.isArray(q.rows) ? q.rows : []) as Quotation[]
  return {
    'SQ Number': [q.sq_number, q.title, q.enquiry_no].map(norm).join(' '),
    Customer: [q.buyer_name, q.delivery_name].map(norm).join(' '),
    Item: rows.map((r) => norm(r.item_name ?? r.item ?? r.product_name ?? r.description)).join(' '),
    'Item Code': rows.map((r) => norm(r.item_id)).join(' '),
    Description: rows.map((r) => `${norm(r.description)} ${norm(r.comments)}`).join(' '),
  } as Record<string, string>
}

function versionMatches(q: Quotation, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  const all = Object.values(searchFields(q)).join(' ')
  return tokens.every((t) => all.includes(t))
}

function matchedFieldLabels(q: Quotation, query: string): string[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return Object.entries(searchFields(q))
    .filter(([, text]) => text.includes(needle))
    .map(([label]) => label)
}

/** Brief item preview; prefers the first row that matches the search. */
function itemPreview(q: Quotation, tokens: string[]) {
  const rows = ((Array.isArray(q.rows) ? q.rows : []) as Quotation[]).filter(
    (r) => String(r.description ?? '').trim() || String(r.item_id ?? '').trim(),
  )
  if (rows.length === 0) return null
  const matched =
    tokens.length > 0
      ? rows.find((r) => {
          const text = `${norm(r.description)} ${norm(r.item_id)} ${norm(r.comments)}`
          return tokens.every((t) => text.includes(t))
        })
      : undefined
  const shown = matched ?? rows[0]
  return { row: shown, more: rows.length - 1 }
}

function ItemCell({ q, tokens }: { q: Quotation; tokens: string[] }) {
  const preview = itemPreview(q, tokens)
  if (!preview) return <span className="text-gray-400">—</span>
  const { row, more } = preview
  const text = String(row.description ?? '').trim() || String(row.item_id ?? '').trim()
  return (
    <div className="max-w-[260px]">
      <p className="text-gray-700 truncate" title={text}>
        {text}
      </p>
      <p className="text-[11px] text-gray-400 truncate">
        {row.item_id ? `Code: ${row.item_id}` : ''}
        {row.item_id && more > 0 ? ' · ' : ''}
        {more > 0 ? `+${more} more item${more > 1 ? 's' : ''}` : ''}
      </p>
    </div>
  )
}

export default function SalesQuotationListPage() {
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [pdfTarget, setPdfTarget] = useState<Quotation | null>(null)
  const [pdfError, setPdfError] = useState('')

  // All saved versions, so amendments can be grouped under their SQ Number.
  const { data, isLoading, mutate } = useSWR('/api/sales-quotations?includeVersions=1', fetcher, {
    keepPreviousData: true,
  })

  const versions = useMemo(() => (data?.quotations ?? []) as Quotation[], [data])

  const groups = useMemo<QuotationGroup[]>(() => {
    const byKey = new Map<string, Quotation[]>()
    for (const q of versions) {
      const key = String(q.root_id ?? q.id)
      const list = byKey.get(key)
      if (list) list.push(q)
      else byKey.set(key, [q])
    }
    const result: QuotationGroup[] = []
    for (const [key, list] of byKey) {
      const sorted = [...list].sort(
        (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      )
      const latest = sorted.find((q) => q.is_latest !== false) ?? sorted[0]
      result.push({ key, latest, earlier: sorted.filter((q) => q !== latest) })
    }
    return result.sort(
      (a, b) => new Date(b.latest.created_at ?? 0).getTime() - new Date(a.latest.created_at ?? 0).getTime(),
    )
  }, [versions])

  const tokens = useMemo(() => search.trim().toLowerCase().split(/\s+/).filter(Boolean), [search])
  const searching = tokens.length > 0

  const filtered = useMemo(
    () =>
      searching
        ? groups.filter((g) => versionMatches(g.latest, tokens) || g.earlier.some((q) => versionMatches(q, tokens)))
        : groups,
    [groups, tokens, searching],
  )

  const latestList = groups.map((g) => g.latest)
  const total = latestList.length
  const linkedCount = latestList.filter((q) => q.order_id).length
  const totalValue = latestList.reduce((s, q) => s + (Number.parseFloat(q.total_amount) || 0), 0)

  const handlePdfDone = useCallback((error?: string) => {
    setPdfTarget(null)
    if (error) setPdfError(error)
  }, [])

  const startPdf = (q: Quotation) => {
    if (pdfTarget) return
    setPdfError('')
    setPdfTarget(q)
  }

  const renderActions = (q: Quotation, isLatest: boolean) => {
    const busy = pdfTarget?.id === q.id
    const btn =
      'inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs transition-colors disabled:opacity-60'
    return (
      <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
        <Link
          href={`/dashboard/sales-quotation/${q.id}`}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          <Eye size={12} /> View
        </Link>
        <button
          type="button"
          onClick={() => startPdf(q)}
          disabled={!!pdfTarget}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} PDF
        </button>
        <button
          type="button"
          onClick={() => exportSalesQuotationToExcel(q as any)}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          <FileSpreadsheet size={12} /> Excel
        </button>
        {isLatest && (
          <Link
            href={`/dashboard/sales-quotation/${q.id}/amend`}
            className={`${btn} border-amber-200 text-amber-700 hover:bg-amber-50`}
          >
            <FilePenLine size={12} /> Amend
          </Link>
        )}
        <Link
          href={`/dashboard/sales-quotation/${q.id}/duplicate`}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          <Copy size={12} /> Duplicate
        </Link>
        <Link
          href={`/dashboard/sales-quotation/${q.id}/history`}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          <History size={12} /> History
        </Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Sales Quotation</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Create, download, and convert Vithram Sales Quotations into orders
          </p>
        </div>
        <Link
          href="/dashboard/sales-quotation/new"
          className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          <Plus size={15} /> New Sales Quotation
        </Link>
      </div>

      <div className="px-6 py-5 space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Quotations', value: total, color: 'text-blue-600', bg: 'bg-blue-50', icon: FileText },
            { label: 'Orders Generated', value: linkedCount, color: 'text-green-600', bg: 'bg-green-50', icon: PackageCheck },
            { label: 'Pending Conversion', value: total - linkedCount, color: 'text-orange-500', bg: 'bg-orange-50', icon: FileSpreadsheet },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
              <div className={`w-10 h-10 rounded-full ${c.bg} ${c.color} flex items-center justify-center shrink-0`}>
                <c.icon size={20} />
              </div>
              <div>
                <p className={`text-2xl font-bold ${c.color}`}>{c.value}</p>
                <p className="text-xs text-gray-500">{c.label}</p>
              </div>
            </div>
          ))}
          <div className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-700">{money(totalValue)}</p>
              <p className="text-xs text-gray-500">Total Quoted Value</p>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap gap-3 items-end">
          <div className="flex flex-col gap-1 flex-1 min-w-48">
            <label htmlFor="sq-search" className="text-xs font-medium text-gray-600">
              Search
            </label>
            <input
              id="sq-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="SQ Number, customer, product / item name, item code, description..."
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-gray-400">
              Searches every saved version, including earlier amendments. Separate words must all match.
            </p>
          </div>
          <button
            onClick={() => setSearch('')}
            className="flex items-center gap-1.5 border border-gray-300 text-gray-600 text-sm px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <Search size={14} /> Clear
          </button>
        </div>

        {pdfError && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">
            {pdfError}
          </p>
        )}

        {/* Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-700">
              Sales Quotations
              <span className="ml-2 text-xs font-normal text-gray-400">
                Showing {filtered.length} of {total}
              </span>
            </p>
            <button onClick={() => mutate()} className="text-gray-400 hover:text-gray-600" aria-label="Refresh">
              <RefreshCw size={14} />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500 font-semibold uppercase tracking-wide">
                  <th className="text-left px-4 py-3 whitespace-nowrap">SQ Number</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Amend.</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">SQ Date</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Customer</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Product / Item</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Items</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Total Amount</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Order Status</th>
                  <th className="text-center px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {isLoading ? (
                  <tr>
                    <td colSpan={9} className="text-center py-16 text-gray-400">
                      <RefreshCw size={20} className="animate-spin mx-auto mb-2" />
                      Loading...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-16">
                      <FileText size={32} className="mx-auto text-gray-300 mb-3" />
                      <p className="text-sm text-gray-400 font-medium">
                        {searching ? 'No quotations match your search' : 'No sales quotations found'}
                      </p>
                      {!searching && (
                        <Link
                          href="/dashboard/sales-quotation/new"
                          className="inline-flex items-center gap-1.5 mt-4 bg-blue-600 text-white text-xs font-medium px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                        >
                          <Plus size={13} /> New Sales Quotation
                        </Link>
                      )}
                    </td>
                  </tr>
                ) : (
                  filtered.map((g) => {
                    const q = g.latest
                    const matchingEarlier = searching ? g.earlier.filter((e) => versionMatches(e, tokens)) : []
                    const latestMatches = !searching || versionMatches(q, tokens)
                    // When only an older amendment matched, open the group so it is visible.
                    const autoOpen = searching && !latestMatches && matchingEarlier.length > 0
                    const isOpen = expanded[g.key] ?? autoOpen
                    const chips = latestMatches ? matchedFieldLabels(q, search) : []
                    return (
                      <Fragment key={g.key}>
                        <tr className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              {g.earlier.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setExpanded((prev) => ({ ...prev, [g.key]: !isOpen }))}
                                  aria-expanded={isOpen}
                                  aria-label={`${isOpen ? 'Hide' : 'Show'} earlier amendments of ${q.sq_number || 'quotation'}`}
                                  className="text-gray-400 hover:text-gray-700"
                                >
                                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                </button>
                              ) : (
                                <span className="w-3.5" />
                              )}
                              <span className="font-medium text-blue-600">{q.sq_number || q.title || 'Untitled'}</span>
                              {g.earlier.length > 0 && (
                                <span className="text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded px-1.5 py-0.5">
                                  {g.earlier.length + 1} versions
                                </span>
                              )}
                            </div>
                            {chips.length > 0 && searching && (
                              <div className="ml-5 mt-1 flex gap-1 flex-wrap">
                                {chips.map((c) => (
                                  <span key={c} className="text-[10px] bg-blue-50 text-blue-700 rounded px-1.5 py-0.5">
                                    {c}
                                  </span>
                                ))}
                              </div>
                            )}
                            {!latestMatches && matchingEarlier.length > 0 && (
                              <p className="ml-5 mt-1 text-[10px] text-amber-700">
                                Match found in earlier amendment
                                {matchingEarlier.length > 1 ? 's' : ''}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">
                            {q.amendment || '0'}
                            <span className="ml-1.5 text-[10px] font-medium text-green-700 bg-green-50 rounded px-1.5 py-0.5">
                              Latest
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{formatDate(q.sq_date)}</td>
                          <td className="px-4 py-3 text-gray-700 max-w-[200px] truncate">{q.buyer_name || '—'}</td>
                          <td className="px-4 py-3">
                            <ItemCell q={q} tokens={latestMatches ? tokens : []} />
                          </td>
                          <td className="px-4 py-3 text-right text-gray-700 font-medium">{q.rows?.length ?? 0}</td>
                          <td className="px-4 py-3 text-right font-semibold text-gray-800">
                            {money(Number.parseFloat(q.total_amount) || 0)}
                          </td>
                          <td className="px-4 py-3">
                            {q.order_id ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
                                Order Generated
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600">
                                Not Converted
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">{renderActions(q, true)}</td>
                        </tr>

                        {isOpen &&
                          g.earlier.map((e) => {
                            const matches = !searching || versionMatches(e, tokens)
                            return (
                              <tr key={e.id} className={`bg-slate-50/70 ${searching && !matches ? 'opacity-60' : ''}`}>
                                <td className="pl-12 pr-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">
                                  {e.sq_number || q.sq_number}
                                  {searching && matches && (
                                    <span className="ml-2 text-[10px] bg-blue-50 text-blue-700 rounded px-1.5 py-0.5">
                                      Match
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-gray-600 text-xs whitespace-nowrap">
                                  {e.amendment || '0'}
                                </td>
                                <td className="px-4 py-2.5 text-gray-600 text-xs whitespace-nowrap">
                                  {formatDate(e.sq_date)}
                                </td>
                                <td className="px-4 py-2.5 text-gray-600 text-xs max-w-[200px] truncate">
                                  {e.buyer_name || '—'}
                                </td>
                                <td className="px-4 py-2.5 text-xs">
                                  <ItemCell q={e} tokens={matches ? tokens : []} />
                                </td>
                                <td className="px-4 py-2.5 text-right text-gray-600 text-xs">{e.rows?.length ?? 0}</td>
                                <td className="px-4 py-2.5 text-right text-gray-600 text-xs">
                                  {money(Number.parseFloat(e.total_amount) || 0)}
                                </td>
                                <td className="px-4 py-2.5 text-[11px] text-gray-400">
                                  Saved {formatDate(e.created_at)}
                                </td>
                                <td className="px-4 py-2.5 text-center">{renderActions(e, false)}</td>
                              </tr>
                            )
                          })}
                      </Fragment>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {pdfTarget && <SalesQuotationPdfCapture quotation={pdfTarget as any} onDone={handlePdfDone} />}
    </div>
  )
}
