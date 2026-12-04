'use client'

import React from 'react'
import { AlertTriangle } from 'lucide-react'

export type IssueHistoryLine = {
  line_no: number
  item_code: string | null
  item_name: string | null
  old_grn_number: string | null
  old_heat_no: string | null
  new_grn_number: string | null
  new_heat_no: string | null
  source_changed: boolean
}

export type IssueHistoryEntry = {
  kind: 'original' | 'correction'
  correction_no: number
  issue_date: string
  old_issue_date?: string
  reason: string | null
  by: string | null
  at: string
  lines: IssueHistoryLine[]
}

const formatDate = (value: string | null | undefined) => {
  if (!value) return '—'
  const d = new Date(value.length <= 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const formatDateTime = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const th = 'text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200'

interface Props {
  entries: IssueHistoryEntry[] | null
  unavailable: string | null
}

// Read-only: it renders saved records and offers no edit or delete.
export default function StoresIssueHistory({ entries, unavailable }: Props) {
  return (
    <section aria-label="Issue History" className="space-y-2">
      <h4 className="text-xs font-bold text-gray-800">History</h4>
      {unavailable ? (
        <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 rounded px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>History could not be shown. {unavailable}</span>
        </div>
      ) : !entries ? (
        <p className="text-xs text-gray-500">History is unavailable.</p>
      ) : (
        <div className="max-h-64 overflow-auto border border-gray-200 rounded">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                {['Event', 'Material', 'Previous GRN / Heat', 'New GRN / Heat', 'Issue Date', 'Reason', 'By', 'Recorded At'].map(h => (
                  <th key={h} scope="col" className={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entries.flatMap(e => {
                const isOriginal = e.kind === 'original'
                const rows = e.lines.length > 0 ? e.lines : [null]
                return rows.map((l, i) => (
                  <tr key={`${e.correction_no}-${l?.line_no ?? 'x'}-${i}`} className="border-b border-gray-100 last:border-b-0 align-top">
                    <td className="px-3 py-2 text-gray-900 font-medium whitespace-nowrap">
                      {i === 0 ? (isOriginal ? 'Original recording' : `Correction ${e.correction_no}`) : ''}
                    </td>
                    <td className="px-3 py-2">
                      {l ? (
                        <>
                          <span className="font-mono text-gray-600">{l.item_code ?? '—'}</span>
                          <span className="block text-gray-900">{l.item_name ?? '—'}</span>
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-2 font-mono text-gray-700">
                      {isOriginal || !l ? '—' : l.source_changed ? `${l.old_grn_number ?? '—'} / ${l.old_heat_no ?? '—'}` : 'Unchanged'}
                    </td>
                    <td className="px-3 py-2 font-mono text-gray-900">
                      {l ? `${l.new_grn_number ?? '—'} / ${l.new_heat_no ?? '—'}` : '—'}
                    </td>
                    <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                      {i === 0
                        ? isOriginal
                          ? formatDate(e.issue_date)
                          : e.old_issue_date && e.old_issue_date !== e.issue_date
                            ? `${formatDate(e.old_issue_date)} → ${formatDate(e.issue_date)}`
                            : `${formatDate(e.issue_date)} (unchanged)`
                        : ''}
                    </td>
                    <td className="px-3 py-2 text-gray-700">{i === 0 ? (e.reason ?? '—') : ''}</td>
                    <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{i === 0 ? (e.by ?? '—') : ''}</td>
                    <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{i === 0 ? formatDateTime(e.at) : ''}</td>
                  </tr>
                ))
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
