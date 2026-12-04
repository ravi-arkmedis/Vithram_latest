'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Plus,
  X,
  Printer,
  AlertCircle,
  Loader2,
  FlaskConical,
  FileSpreadsheet,
} from 'lucide-react'
import {
  SpecialProcessValidationReportSheet,
  makeEmptySpecialProcessValidationReport,
  makeEmptySpvGroup,
  makeEmptySpvItem,
  type SpecialProcessValidationReportData,
  type SpvSectionKey,
} from './production/SpecialProcessValidationReportSheet'
import { exportSpecialProcessValidationReportToExcel } from './production/exportSpecialProcessValidationReport'

interface SpvRecord extends SpecialProcessValidationReportData {
  id: string
  created_at: string
}

export function SpecialProcessValidationReportReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<SpvRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<SpvRecord | null>(null)

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/special-process-validation-reports?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load special process validation reports.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load special process validation reports.')
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Special Process Validation Reports</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Special Process Validation Report&quot; (Doc No:
            PRD/R/05) forms as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Validation Report
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading special process validation reports...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load special process validation reports</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <FlaskConical className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No special process validation reports yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Validation Report&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900 uppercase">
                  Validation - {r.process_title || 'Untitled'}
                </span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">Doc No:</span> {r.doc_no} &nbsp;
                  <span className="text-slate-500">Rev:</span> {r.rev_no}
                </p>
                {r.process && (
                  <p>
                    <span className="text-slate-500">Process:</span> {r.process}
                  </p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 gap-2 self-start"
                onClick={() => setViewingReport(r)}
              >
                View / Download
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* New validation report modal */}
      {showNewModal && (
        <NewSpvReportModal
          orderId={orderId}
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            setShowNewModal(false)
            fetchReports()
          }}
        />
      )}

      {/* View / print / export modal */}
      {viewingReport && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingReport(null)
          }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">
                Special Process Validation Report {viewingReport.process_title ? `— ${viewingReport.process_title}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportSpecialProcessValidationReportToExcel(viewingReport)}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button size="sm" className="gap-2" onClick={() => window.print()}>
                  <Printer className="w-4 h-4" />
                  Print / Download PDF
                </Button>
                <button
                  onClick={() => setViewingReport(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div data-print-area className="overflow-x-auto">
              <SpecialProcessValidationReportSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewSpvReportModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<SpecialProcessValidationReportData>(() => makeEmptySpecialProcessValidationReport())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (
    field: keyof Omit<SpecialProcessValidationReportData, 'section1' | 'section2'>,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSectionOperatorChange = (
    sectionKey: SpvSectionKey,
    field: 'operator_label' | 'operator_value',
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [sectionKey]: { ...prev[sectionKey], [field]: value } }))
  }

  const handleGroupLabelChange = (sectionKey: SpvSectionKey, groupIndex: number, value: string) => {
    setForm((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        groups: prev[sectionKey].groups.map((g, gi) => (gi !== groupIndex ? g : { ...g, group_label: value })),
      },
    }))
  }

  const handleGroupItemChange = (
    sectionKey: SpvSectionKey,
    groupIndex: number,
    itemIndex: number,
    field: 'label' | 'value',
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        groups: prev[sectionKey].groups.map((g, gi) =>
          gi !== groupIndex
            ? g
            : { ...g, items: g.items.map((it, ii) => (ii !== itemIndex ? it : { ...it, [field]: value })) },
        ),
      },
    }))
  }

  const handleAddGroup = (sectionKey: SpvSectionKey) => {
    setForm((prev) => ({
      ...prev,
      [sectionKey]: { ...prev[sectionKey], groups: [...prev[sectionKey].groups, makeEmptySpvGroup()] },
    }))
  }

  /** Removes a group. Always leaves at least one empty group in the section. */
  const handleRemoveGroup = (sectionKey: SpvSectionKey, groupIndex: number) => {
    setForm((prev) => {
      const groups = prev[sectionKey].groups.filter((_, gi) => gi !== groupIndex)
      return { ...prev, [sectionKey]: { ...prev[sectionKey], groups: groups.length > 0 ? groups : [makeEmptySpvGroup()] } }
    })
  }

  const handleAddGroupItem = (sectionKey: SpvSectionKey, groupIndex: number) => {
    setForm((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        groups: prev[sectionKey].groups.map((g, gi) =>
          gi !== groupIndex ? g : { ...g, items: [...g.items, makeEmptySpvItem()] },
        ),
      },
    }))
  }

  /** Removes an item. Always leaves at least one empty item in the group. */
  const handleRemoveGroupItem = (sectionKey: SpvSectionKey, groupIndex: number, itemIndex: number) => {
    setForm((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        groups: prev[sectionKey].groups.map((g, gi) => {
          if (gi !== groupIndex) return g
          const items = g.items.filter((_, ii) => ii !== itemIndex)
          return { ...g, items: items.length > 0 ? items : [makeEmptySpvItem()] }
        }),
      },
    }))
  }

  const handleSave = async () => {
    setError(null)
    setSaving(true)
    try {
      const res = await fetch('/api/special-process-validation-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save special process validation report.')
        return
      }
      onSaved()
    } catch {
      setError('Unexpected error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">New Special Process Validation Report</h2>
          <button
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5 text-slate-600" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg mb-4 flex gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <SpecialProcessValidationReportSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onSectionOperatorChange={handleSectionOperatorChange}
            onGroupLabelChange={handleGroupLabelChange}
            onGroupItemChange={handleGroupItemChange}
            onAddGroup={handleAddGroup}
            onRemoveGroup={handleRemoveGroup}
            onAddGroupItem={handleAddGroupItem}
            onRemoveGroupItem={handleRemoveGroupItem}
          />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Validation Report'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
