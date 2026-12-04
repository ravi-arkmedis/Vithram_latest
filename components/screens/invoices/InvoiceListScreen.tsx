'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import useSWR from 'swr'
import { AlertTriangle, Banknote, Download, Eye, FilePlus2, FileText, History, Pencil, PlayCircle, RefreshCw, X } from 'lucide-react'
import { CreateInvoiceFlow } from './CreateInvoiceFlow'
import { creationModeLabel, formatDate, jsonFetcher, money } from './shared'

type InvoiceRow = {
  id: string
  order_id: string
  oc_number: string
  customer_name: string | null
  status: 'draft' | 'issued'
  creation_mode: 'full' | 'partial'
  invoice_number: string | null
  manual_invoice_number: string | null
  invoice_date: string | null
  amendment_number: number
  grand_total: number | string | null
  currency: string | null
  line_count: number
  search_text?: string
  outstanding?: number | string | null
  updated_at: string
}

type StatusFilter = 'all' | 'issued' | 'draft'

const norm = (v: unknown) => String(v ?? '').toLowerCase()

const actionClass =
  'inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 text-gray-600 hover:bg-gray-100 text-xs whitespace-nowrap'

export function InvoiceListScreen() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId') || ''

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [creating, setCreating] = useState(false)

  const url = orderId ? `/api/invoices?orderId=${encodeURIComponent(orderId)}` : '/api/invoices'
  const { data, error, isLoading, mutate } = useSWR(url, jsonFetcher, { keepPreviousData: true })

  const invoices = useMemo(() => (data?.invoices ?? []) as InvoiceRow[], [data])
  const setupRequired = !!data?.setupRequired

  const tokens = useMemo(() => norm(search).trim().split(/\s+/).filter(Boolean), [search])
  const filtered = useMemo(
    () =>
      invoices.filter((inv) => {
        if (status !== 'all' && inv.status !== status) return false
        if (dateFrom || dateTo) {
          // Drafts have no Invoice Date yet, so their last-saved date is used for the range.
          const day = String(inv.invoice_date ?? inv.updated_at ?? '').slice(0, 10)
          if (!day) return false
          if (dateFrom && day < dateFrom) return false
          if (dateTo && day > dateTo) return false
        }
        if (tokens.length === 0) return true
        const hay = [inv.invoice_number, inv.manual_invoice_number, inv.oc_number, inv.customer_name, inv.search_text]
          .map(norm)
          .join(' ')
        return tokens.every((t) => hay.includes(t))
      }),
    [invoices, status, tokens, dateFrom, dateTo],
  )

  const filteredOcNumber = orderId ? invoices[0]?.oc_number : ''
  const issuedCount = invoices.filter((i) => i.status === 'issued').length
  const draftCount = invoices.length - issuedCount

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Invoices</h1>
          <p className="text-xs text-gray-500 mt-0.5">Saved Invoices and drafts prepared from Order Confirmations</p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          disabled={setupRequired}
          className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
        >
          <FilePlus2 size={15} /> Create Invoice
        </button>
      </div>

      <div className="px-6 py-5 space-y-5">
        {setupRequired && (
          <div role="alert" className="flex gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <span>{data?.message}</span>
          </div>
        )}

        {orderId && (
          <div className="flex items-center justify-between gap-3 text-sm text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5">
            <span>
              Showing Invoices and drafts for OC <strong>{filteredOcNumber || 'selected OC'}</strong>
            </span>
            <button
              type="button"
              onClick={() => router.push('/dashboard/invoices')}
              className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
            >
              <X size={12} /> Show all Invoices
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {[
            { label: 'Total', value: invoices.length },
            { label: 'Created Invoices', value: issuedCount },
            { label: 'Drafts', value: draftCount },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-gray-200 rounded-xl p-4">
              <p className="text-2xl font-bold text-gray-800">{c.value}</p>
              <p className="text-xs text-gray-500">{c.label}</p>
            </div>
          ))}
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap gap-3 items-end">
          <div className="flex flex-col gap-1 flex-1 min-w-48">
            <label htmlFor="invoice-search" className="text-xs font-medium text-gray-600">
              Search
            </label>
            <input
              id="invoice-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Invoice Number, OC Number, customer, Item ID or description..."
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="invoice-date-from" className="text-xs font-medium text-gray-600">
              Invoice Date From
            </label>
            <input
              id="invoice-date-from"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => setDateFrom(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="invoice-date-to" className="text-xs font-medium text-gray-600">
              Invoice Date To
            </label>
            <input
              id="invoice-date-to"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => setDateTo(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="invoice-status" className="text-xs font-medium text-gray-600">
              Status
            </label>
            <select
              id="invoice-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All</option>
              <option value="issued">Created</option>
              <option value="draft">Drafts</option>
            </select>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-700">
              Invoices
              <span className="ml-2 text-xs font-normal text-gray-400">
                Showing {filtered.length} of {invoices.length}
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
                  <th className="text-left px-4 py-3 whitespace-nowrap">Invoice Number</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Amend.</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">OC Number</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Customer</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Invoice Date</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Type</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Grand Total</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Outstanding Balance</th>
                  <th className="text-center px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {isLoading ? (
                  <tr>
                    <td colSpan={10} className="text-center py-16 text-gray-400">
                      <RefreshCw size={20} className="animate-spin mx-auto mb-2" />
                      Loading...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={10} className="text-center py-12 text-sm text-red-600">
                      {(error as Error).message}
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-16">
                      <FileText size={32} className="mx-auto text-gray-300 mb-3" />
                      <p className="text-sm text-gray-400 font-medium">
                        {invoices.length > 0 ? 'No Invoices match your search' : 'No Invoices or drafts yet'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filtered.map((inv) => {
                    const isDraft = inv.status === 'draft'
                    return (
                      <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isDraft ? (
                            <span className="text-gray-400 text-xs">Not issued yet</span>
                          ) : (
                            <span className="font-medium text-blue-600">{inv.invoice_number}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-gray-600 text-xs">{isDraft ? '—' : inv.amendment_number}</td>
                        <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{inv.oc_number}</td>
                        <td className="px-4 py-3 text-gray-700 max-w-[220px] truncate">{inv.customer_name || '—'}</td>
                        <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{formatDate(inv.invoice_date)}</td>
                        <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{creationModeLabel(inv.creation_mode)}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                              isDraft ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'
                            }`}
                          >
                            {isDraft ? 'Draft' : 'Created'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-gray-800 whitespace-nowrap">
                          {isDraft ? '—' : money(inv.grand_total, inv.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-gray-800 whitespace-nowrap">
                          {isDraft || inv.outstanding == null ? '—' : money(inv.outstanding, inv.currency)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-center gap-1.5">
                            {isDraft ? (
                              <Link href={`/dashboard/invoices/${inv.id}`} className={actionClass}>
                                <PlayCircle size={12} /> Resume
                              </Link>
                            ) : (
                              <>
                                <Link href={`/dashboard/invoices/${inv.id}`} className={actionClass}>
                                  <Eye size={12} /> View
                                </Link>
                                <Link href={`/dashboard/invoices/${inv.id}?action=download`} className={actionClass}>
                                  <Download size={12} /> Download
                                </Link>
                                <Link href={`/dashboard/invoices/${inv.id}?amend=1`} className={actionClass}>
                                  <Pencil size={12} /> Amend
                                </Link>
                                <Link href={`/dashboard/invoices/${inv.id}?action=pay`} className={actionClass}>
                                  <Banknote size={12} /> Record Payment
                                </Link>
                                <Link href={`/dashboard/invoices/${inv.id}?action=history`} className={actionClass}>
                                  <History size={12} /> History
                                </Link>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {creating && <CreateInvoiceFlow onClose={() => setCreating(false)} />}
    </div>
  )
}
