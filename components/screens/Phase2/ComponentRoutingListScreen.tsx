'use client'

import React, { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react'

interface RoutingRow {
  id: string
  routing_code: string
  component_code: string | null
  component_name: string | null
  component_category: string | null
  revision: string | null
  effective_from: string | null
  effective_to: string | null
  status: string
  priority: string | null
  updated_at: string | null
}

const PAGE_SIZE = 10

const selClass =
  'border border-slate-300 rounded text-xs text-slate-700 px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 appearance-none pr-7'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json()
  if (!res.ok) throw new Error(json.error ?? 'Failed to load component routings.')
  return json
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    Active: 'bg-green-100 text-green-700',
    Inactive: 'bg-slate-100 text-slate-500',
    Draft: 'bg-yellow-100 text-yellow-700',
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${map[status] ?? 'bg-slate-100 text-slate-500'}`}>
      {status}
    </span>
  )
}

function fmtDate(value: string | null): string {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function ComponentRoutingListScreen() {
  const router = useRouter()
  const { data, error, isLoading, mutate, isValidating } = useSWR<{ routings: RoutingRow[] }>('/api/component-routings', fetcher)
  const routings = data?.routings ?? []

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [status, setStatus] = useState('All')
  const [revision, setRevision] = useState('All')
  const [page, setPage] = useState(1)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null)

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(routings.map(r => r.component_category).filter(Boolean) as string[]))],
    [routings],
  )
  const revisions = useMemo(
    () => ['All', ...Array.from(new Set(routings.map(r => r.revision).filter(Boolean) as string[]))],
    [routings],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return routings.filter(r => {
      if (category !== 'All' && r.component_category !== category) return false
      if (status !== 'All' && r.status !== status) return false
      if (revision !== 'All' && r.revision !== revision) return false
      if (q) {
        const hay = `${r.routing_code} ${r.component_code ?? ''} ${r.component_name ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [routings, search, category, status, revision])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const resetFilters = () => {
    setSearch('')
    setCategory('All')
    setStatus('All')
    setRevision('All')
    setPage(1)
  }

  const openRouting = (id: string) => router.push(`/dashboard/component-routing-master?routing_id=${encodeURIComponent(id)}`)
  const editRouting = (id: string) => router.push(`/dashboard/component-routing-master/new?routing_id=${encodeURIComponent(id)}`)

  const deleteRouting = async (r: RoutingRow) => {
    if (!confirm(`Delete routing ${r.routing_code} and all of its operations? This cannot be undone.`)) return
    setDeletingId(r.id)
    setMessage(null)
    try {
      const res = await fetch(`/api/component-routings?id=${encodeURIComponent(r.id)}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ type: 'error', text: json.error ?? 'Failed to delete routing.' })
        return
      }
      setMessage({ type: 'success', text: `Routing ${r.routing_code} deleted.` })
      await mutate()
    } catch {
      setMessage({ type: 'error', text: 'Failed to delete routing.' })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col w-full min-h-screen bg-slate-50">
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Component Routing Master</h1>
            <p className="text-xs text-slate-500">All routing revisions. Open one to view operations, or edit and delete it here.</p>
          </div>
          <button
            onClick={() => router.push('/dashboard/component-routing-master/new')}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Create New Routing
          </button>
        </div>

        <div className="flex items-end gap-4 flex-wrap">
          <div className="flex flex-col gap-1">
            <label htmlFor="routing-search" className="text-xs font-medium text-slate-600">Search</label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                id="routing-search"
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1) }}
                placeholder="Routing code, component code or name..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded text-xs text-slate-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-72"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="routing-category" className="text-xs font-medium text-slate-600">Component Category</label>
            <div className="relative">
              <select id="routing-category" value={category} onChange={e => { setCategory(e.target.value); setPage(1) }} className={selClass}>
                {categories.map(c => <option key={c}>{c}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="routing-status" className="text-xs font-medium text-slate-600">Routing Status</label>
            <div className="relative">
              <select id="routing-status" value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className={selClass}>
                <option>All</option>
                <option>Active</option>
                <option>Inactive</option>
                <option>Draft</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="routing-revision" className="text-xs font-medium text-slate-600">Revision</label>
            <div className="relative">
              <select id="routing-revision" value={revision} onChange={e => { setRevision(e.target.value); setPage(1) }} className={selClass}>
                {revisions.map(r => <option key={r}>{r}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>

          <div className="flex-1" />

          <button
            onClick={() => mutate()}
            className="p-1.5 border border-slate-300 rounded text-slate-500 hover:bg-slate-50"
            title="Refresh routings"
            aria-label="Refresh routings"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isValidating ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={resetFilters}
            className="flex items-center gap-1.5 px-4 py-1.5 border border-slate-300 rounded text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {error.message}
          </div>
        )}
        {message && (
          <div
            role="status"
            className={`mt-3 flex items-center gap-2 text-xs rounded px-3 py-2 border ${
              message.type === 'error' ? 'text-red-600 bg-red-50 border-red-200' : 'text-green-700 bg-green-50 border-green-200'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {message.text}
          </div>
        )}
      </div>

      <div className="flex-1 px-6 py-5">
        <div className="bg-white border border-slate-200 rounded-lg shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  {['Routing Code', 'Component Code', 'Component Name', 'Category', 'Revision', 'Status', 'Effective From', 'Effective To', 'Last Updated', 'Actions'].map(h => (
                    <th key={h} className="px-3 py-2.5 text-left font-semibold text-slate-700 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" /> Loading routings…
                    </td>
                  </tr>
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400 italic">
                      {routings.length === 0 ? 'No component routings found. Create one to get started.' : 'No routings match the current filters.'}
                    </td>
                  </tr>
                ) : (
                  pageRows.map(r => (
                    <tr
                      key={r.id}
                      onClick={() => openRouting(r.id)}
                      className="border-b border-slate-100 hover:bg-blue-50 transition-colors cursor-pointer"
                    >
                      <td className="px-3 py-2.5 font-semibold text-blue-700 whitespace-nowrap">{r.routing_code}</td>
                      <td className="px-3 py-2.5 text-slate-800 whitespace-nowrap">{r.component_code ?? '-'}</td>
                      <td className="px-3 py-2.5 text-slate-700">{r.component_name ?? '-'}</td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{r.component_category ?? '-'}</td>
                      <td className="px-3 py-2.5 text-slate-700">{r.revision ?? '-'}</td>
                      <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{fmtDate(r.effective_from)}</td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{fmtDate(r.effective_to)}</td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{fmtDate(r.updated_at)}</td>
                      <td className="px-3 py-2.5" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => openRouting(r.id)}
                            className="p-1 rounded hover:bg-slate-100 text-slate-600 transition-colors"
                            title="View operations"
                            aria-label={`View ${r.routing_code}`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => editRouting(r.id)}
                            className="p-1 rounded hover:bg-blue-100 text-blue-600 transition-colors"
                            title="Edit routing"
                            aria-label={`Edit ${r.routing_code}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteRouting(r)}
                            disabled={deletingId === r.id}
                            className="p-1 rounded hover:bg-red-100 text-red-500 transition-colors disabled:opacity-40"
                            title="Delete routing"
                            aria-label={`Delete ${r.routing_code}`}
                          >
                            {deletingId === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 text-xs text-slate-600">
            <span>
              {filtered.length === 0
                ? '0 routings'
                : `Showing ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filtered.length)} of ${filtered.length}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage <= 1}
                className="p-1 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span>Page {currentPage} of {pageCount}</span>
              <button
                onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
                disabled={currentPage >= pageCount}
                className="p-1 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
