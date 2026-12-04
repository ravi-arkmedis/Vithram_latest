'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Plus,
  X,
  Trash2,
  Printer,
  AlertCircle,
  Loader2,
  Boxes,
  Upload,
  Download,
  Eye,
  Pencil,
  Table2,
  FileText,
  Search,
  Link2,
  Unlink,
  Lock,
  CopyPlus,
  Layers,
} from 'lucide-react'
import { BomEditorPage, type BomEditorMode } from '@/components/screens/bom/BomEditorPage'
import { downloadPopulatedBom } from '@/lib/bom-excel'

// ─── Types ─────────────────────────────────────────────────────────────────

export interface BomRow {
  pos_no: string
  item_id: string
  item_code: string
  part_name: string
  drawing_no: string
  drawing_reviewed_date: string
  dimension: string
  material: string
  qty: string
  uom: string
  remarks: string
  /** UI-only: the in-progress search text typed for this row's Item Code picker. Never persisted. */
  _query?: string
}

export interface BomMasterData {
  product_id: string
  product_name: string
  product_code: string
  doc_no: string
  rev_no: string
  report_date: string
  rev_date: string
  rows: BomRow[]
  /** 'customized' for a BOM saved under an OC-created Customized Item ID (script 195). Absent/'standard' otherwise. */
  bom_kind?: 'standard' | 'customized' | null
  customized_item_id?: string | null
  source_rev_no?: string | null
  source_product_code?: string | null
  source_product_name?: string | null
}

export interface BomMasterRecord extends BomMasterData {
  id: string
  created_at: string
  updated_at: string
  /**
   * Set once an Order Confirmation has used this Rev No. A locked BOM is
   * read-only — Edit/Delete are blocked both here and server-side
   * (app/api/bom-master/[id]/route.ts). Further changes require
   * "Create New Revision" instead. Nothing in this codebase sets this yet
   * (no OC module exists) — this is lock infrastructure only.
   */
  locked_by_oc?: boolean
  locked_at?: string | null
}

// ─── Main Screen ─────────────────────────────────────────────────────────────

export function BOMMasterScreen() {
  const [boms, setBoms] = useState<BomMasterRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [view, setView] = useState<'table' | 'report'>('table')

  const [showFormModal, setShowFormModal] = useState(false)
  const [editingBom, setEditingBom] = useState<BomMasterRecord | null>(null)
  // Set when the user clicks "New Revision" on a locked (OC-used) BOM — opens
  // the same form pre-filled from that BOM, but as a brand-new record (a new
  // Rev No is required) rather than an edit of the locked one.
  const [duplicatingBom, setDuplicatingBom] = useState<BomMasterRecord | null>(null)
  const [viewingBom, setViewingBom] = useState<BomMasterRecord | null>(null)
  // Set when the user clicks "Create Customized Product BOM" on a standard BOM.
  const [customizingFrom, setCustomizingFrom] = useState<BomMasterRecord | null>(null)
  const [search, setSearch] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const printAreaRef = useRef<HTMLDivElement>(null)

  const fetchBoms = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch('/api/bom-master')
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load BOM Master records.')
        return
      }
      setBoms(json.boms ?? [])
    } catch {
      setLoadError('Failed to load BOM Master records.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchBoms()
  }, [fetchBoms])

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this BOM? This cannot be undone.')) return
    setDeletingId(id)
    try {
      const res = await fetch(`/api/bom-master/${id}`, { method: 'DELETE' })
      const json = await res.json()
      if (!res.ok) {
        window.alert(json.error ?? 'Failed to delete BOM.')
        return
      }
      setBoms((prev) => prev.filter((b) => b.id !== id))
    } catch {
      window.alert('Unexpected error while deleting BOM.')
    } finally {
      setDeletingId(null)
    }
  }

  const searchTerm = search.trim().toLowerCase()
  const visibleBoms = searchTerm
    ? boms.filter((b) =>
        [b.product_name, b.product_code, b.customized_item_id, b.doc_no]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(searchTerm)),
      )
    : boms
  const customizedEditing = editingBom?.bom_kind === 'customized' ? editingBom : null
  const customizedRevising = duplicatingBom?.bom_kind === 'customized' ? duplicatingBom : null

  function closeCustomizedModals() {
    setCustomizingFrom(null)
    setEditingBom(null)
    setDuplicatingBom(null)
  }

  const editorMode: BomEditorMode | null = customizingFrom
    ? 'customized-create'
    : customizedRevising
      ? 'customized-revision'
      : customizedEditing
        ? 'customized-edit'
        : duplicatingBom
          ? 'revision'
          : editingBom
            ? 'edit'
            : showFormModal
              ? 'new'
              : null

  function closeEditor() {
    setShowFormModal(false)
    closeCustomizedModals()
  }

  if (editorMode) {
    return (
      <BomEditorPage
        key={`${editorMode}-${customizingFrom?.id ?? duplicatingBom?.id ?? editingBom?.id ?? 'new'}`}
        mode={editorMode}
        sourceBom={customizingFrom}
        bom={duplicatingBom ?? editingBom}
        existingBoms={boms}
        onCancel={closeEditor}
        onSaved={(saved) => {
          closeEditor()
          fetchBoms()
          setViewingBom(saved)
        }}
        onOpenExisting={(existing) => {
          closeEditor()
          setViewingBom(existing)
        }}
      />
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">BOM Master</h1>
          <p className="text-slate-500 mt-2">
            Maintain the Bill of Materials for each product — type it in manually or import
            directly from an Excel/CSV file.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="flex items-center rounded-lg border border-slate-200 p-1 bg-slate-50">
            <button
              onClick={() => setView('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                view === 'table' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Table2 className="w-4 h-4" />
              Table View
            </button>
            <button
              onClick={() => setView('report')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                view === 'report' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <FileText className="w-4 h-4" />
              Report View
            </button>
          </div>
          <Button onClick={() => setShowFormModal(true)} className="gap-2">
            <Plus className="w-4 h-4" />
            New BOM
          </Button>
        </div>
      </div>

      {boms.length > 0 && (
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, code or Customized Item ID..."
            className="w-full border border-slate-300 rounded-md pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
      )}

      {/* List */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading BOM Master records...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load BOM Master records</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : boms.length === 0 ? (
        <Card className="p-10 text-center">
          <Boxes className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No BOMs yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New BOM&quot; to create one manually or import it from Excel/CSV.
          </p>
        </Card>
      ) : view === 'table' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Product / Item</th>
                <th className="px-4 py-3 font-medium">Product Code</th>
                <th className="px-4 py-3 font-medium">Doc No</th>
                <th className="px-4 py-3 font-medium">Rev No</th>
                <th className="px-4 py-3 font-medium text-center">Parts</th>
                <th className="px-4 py-3 font-medium">Last Updated</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleBoms.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                    No BOMs match your search.
                  </td>
                </tr>
              )}
              {visibleBoms.map((b) => (
                <tr key={b.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    <div className="flex items-center gap-1.5">
                      <span>{b.product_name}</span>
                      {b.bom_kind === 'customized' && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-700">
                          Customized
                        </span>
                      )}
                    </div>
                    {b.bom_kind === 'customized' && (
                      <p className="text-[11px] font-normal text-slate-500 mt-0.5">
                        Source: {b.source_product_name || b.source_product_code || '—'}
                        {b.source_rev_no ? ` · Rev ${b.source_rev_no}` : ''}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{b.product_code || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{b.doc_no || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <span>{b.rev_no || '—'}</span>
                      {b.locked_by_oc && (
                        <span
                          title="Used by an Order Confirmation — read-only. Use New Revision to make changes."
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700"
                        >
                          <Lock className="w-2.5 h-2.5" />
                          Locked
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center text-slate-600">{b.rows?.length ?? 0}</td>
                  <td className="px-4 py-3 text-slate-500">
                    {b.updated_at ? new Date(b.updated_at).toLocaleDateString('en-GB') : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setViewingBom(b)}>
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </Button>
                      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => downloadPopulatedBom(b)}>
                        <Download className="w-3.5 h-3.5" />
                        Excel
                      </Button>
                      {b.bom_kind !== 'customized' && (
                        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCustomizingFrom(b)}>
                          <Layers className="w-3.5 h-3.5" />
                          Create Customized Product BOM
                        </Button>
                      )}
                      {b.locked_by_oc ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => setDuplicatingBom(b)}
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                          New Revision
                        </Button>
                      ) : (
                        <>
                          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditingBom(b)}>
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 text-red-600 hover:text-red-700"
                            disabled={deletingId === b.id}
                            onClick={() => handleDelete(b.id)}
                          >
                            {deletingId === b.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            Delete
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="space-y-6">
          {visibleBoms.length === 0 && (
            <Card className="p-6 text-center text-slate-400 text-sm">No BOMs match your search.</Card>
          )}
          {visibleBoms.map((b) => (
            <div key={b.id} className="space-y-2">
              <div className="flex items-center justify-end gap-2 print:hidden">
                {b.locked_by_oc && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700">
                    <Lock className="w-2.5 h-2.5" />
                    Locked — used by an Order Confirmation
                  </span>
                )}
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setViewingBom(b)}>
                  <Eye className="w-3.5 h-3.5" />
                  View
                </Button>
                {b.bom_kind !== 'customized' && (
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCustomizingFrom(b)}>
                    <Layers className="w-3.5 h-3.5" />
                    Create Customized Product BOM
                  </Button>
                )}
                {b.locked_by_oc ? (
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setDuplicatingBom(b)}>
                    <CopyPlus className="w-3.5 h-3.5" />
                    New Revision
                  </Button>
                ) : (
                  <>
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditingBom(b)}>
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 text-red-600 hover:text-red-700"
                      disabled={deletingId === b.id}
                      onClick={() => handleDelete(b.id)}
                    >
                      {deletingId === b.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      Delete
                    </Button>
                  </>
                )}
              </div>
              <BomReportCard data={b} />
            </div>
          ))}
        </div>
      )}

      {/* View / print modal */}
      {viewingBom && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingBom(null)
          }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">BOM — {viewingBom.product_name}</h2>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="gap-2" onClick={() => downloadPopulatedBom(viewingBom)}>
                  <Download className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button
                  size="sm"
                  className="gap-2"
                  disabled={downloadingPdf}
                  onClick={async () => {
                    if (!printAreaRef.current || downloadingPdf) return
                    setDownloadingPdf(true)
                    try {
                      const { downloadBomPdf } = await import('@/lib/bom-pdf')
                      const safeName = (viewingBom.product_name || 'bom').replace(/[^a-z0-9-_]+/gi, '_')
                      await downloadBomPdf(viewingBom, `BOM_${safeName}_Rev${viewingBom.rev_no}.pdf`)
                    } catch (err) {
                      console.error('[v0] Failed to generate BOM PDF:', err)
                    } finally {
                      setDownloadingPdf(false)
                    }
                  }}
                >
                  <Printer className="w-4 h-4" />
                  {downloadingPdf ? 'Preparing PDF…' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setViewingBom(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div ref={printAreaRef} data-print-area className="overflow-x-auto">
              <BomReportCard data={viewingBom} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Report / paper-style card ───────────────────────────────────────────────

function BomReportCard({ data }: { data: BomMasterData }) {
  return (
    <Card className="p-0 overflow-hidden border-2 border-slate-800">
      {/* Letterhead */}
      <div className="grid grid-cols-[1fr_auto] border-b-2 border-slate-800">
        <div className="flex items-center justify-center px-6 py-4 border-r-2 border-slate-800">
          <span className="text-lg font-bold text-slate-900 uppercase tracking-wide">Vithram India</span>
        </div>
        <div className="grid grid-cols-2 text-xs">
          <div className="px-4 py-2 border-b border-slate-800 font-semibold text-slate-700">Doc No:</div>
          <div className="px-4 py-2 border-b border-l border-slate-800 text-slate-600">{data.doc_no || '—'}</div>
          <div className="px-4 py-2 border-b border-slate-800 font-semibold text-slate-700">Rev No:</div>
          <div className="px-4 py-2 border-b border-l border-slate-800 text-slate-600">{data.rev_no || '00'}</div>
          <div className="px-4 py-2 font-semibold text-slate-700">Date:</div>
          <div className="px-4 py-2 border-l border-slate-800 text-slate-600">{data.report_date || '—'}</div>
        </div>
      </div>

      {/* Part list for */}
      <div className="px-6 py-3 border-b-2 border-slate-800 text-sm">
        <span className="font-semibold text-slate-700">Part List For:</span>{' '}
        <span className="text-slate-900 font-medium">{data.product_name}</span>
        {data.product_code && <span className="text-slate-500"> ({data.product_code})</span>}
        {data.rev_date && (
          <span className="ml-4 text-slate-500">
            Rev Date: <span className="text-slate-700">{data.rev_date}</span>
          </span>
        )}
        {data.bom_kind === 'customized' && (
          <p className="mt-1 text-xs text-slate-600">
            <span className="font-semibold">Customized Item ID:</span> {data.customized_item_id || '—'}
            <span className="ml-4">
              <span className="font-semibold">Source standard BOM:</span>{' '}
              {data.source_product_name || data.source_product_code || '—'}
              {data.source_rev_no ? ` (Rev ${data.source_rev_no})` : ''}
            </span>
          </p>
        )}
      </div>

      {/* Rows table */}
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-slate-100 text-slate-700 text-left">
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold w-16">BOM Line No.</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold">Item Code</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold">Item Name</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold">Drawing No.</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold">Drawing Reviewed Date</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold">Dimension</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold">Material</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold w-16">Qty</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold w-16">UOM</th>
            <th className="px-3 py-2 border-b-2 border-slate-800 font-semibold">Remarks</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.length === 0 ? (
            <tr>
              <td colSpan={10} className="px-3 py-6 text-center text-slate-400">
                No parts added yet.
              </td>
            </tr>
          ) : (
            data.rows.map((r, i) => (
              <tr key={i} className="border-b border-slate-200 last:border-0">
                <td className="px-3 py-2 text-slate-600">{r.pos_no}</td>
                <td className="px-3 py-2 text-slate-600">{r.item_code || '—'}</td>
                <td className="px-3 py-2 text-slate-900 font-medium">{r.part_name}</td>
                <td className="px-3 py-2 text-slate-600">{r.drawing_no}</td>
                <td className="px-3 py-2 text-slate-600">{r.drawing_reviewed_date}</td>
                <td className="px-3 py-2 text-slate-600">{r.dimension}</td>
                <td className="px-3 py-2 text-slate-600">{r.material}</td>
                <td className="px-3 py-2 text-slate-600">{r.qty}</td>
                <td className="px-3 py-2 text-slate-600">{r.uom}</td>
                <td className="px-3 py-2 text-slate-600">{r.remarks}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </Card>
  )
}
