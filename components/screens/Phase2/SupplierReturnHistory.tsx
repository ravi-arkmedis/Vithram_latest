'use client'

import React from 'react'
import useSWR from 'swr'

export interface ReturnChange {
  id: string
  field: 'return_date' | 'document_reference' | 'attachment'
  previous: string | null
  new: string | null
  previous_file_name: string | null
  new_file_name: string | null
  has_previous_file: boolean
  has_new_file: boolean
}

export interface ReturnCorrection {
  correction_no: number
  corrected_at: string
  corrected_by_name: string | null
  reason: string
  changes: ReturnChange[]
}

export interface SupplierReturnDetail {
  saved: {
    heat_source_id: string
    version: number
    grn_number: string | null
    supplier_name: string | null
    item_code: string | null
    item_name: string | null
    heat_no: string
    rejection_reason: string | null
    returned_qty: number
    uom: string | null
    return_date: string
    document_reference: string
    file_name: string | null
    has_file: boolean
    recorded_at: string | null
    recorded_by_name: string | null
    last_corrected_at: string | null
    last_corrected_by_name: string | null
    min_return_date: string | null
    max_return_date: string
  }
  original: {
    return_date: string
    document_reference: string
    file_name: string | null
    has_file: boolean
    recorded_at: string | null
    recorded_by_name: string | null
  }
  corrections: ReturnCorrection[]
}

export class ReturnDetailError extends Error {
  setup: boolean
  constructor(message: string, setup: boolean) {
    super(message)
    this.setup = setup
  }
}

export const supplierReturnDetailKey = (heatSourceId: string) => `/api/stores/receiving/return/${heatSourceId}`

const detailFetcher = async (url: string): Promise<SupplierReturnDetail> => {
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-store' })
  } catch {
    throw new ReturnDetailError('The saved return could not be reached. Check your connection and try again.', false)
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.saved) {
    throw new ReturnDetailError(body.error || `The saved return could not be loaded (status ${res.status}).`, !!body.setup_required)
  }
  return body as SupplierReturnDetail
}

// Always the latest saved state from the server, never a stale list row.
export function useSupplierReturnDetail(heatSourceId: string | null) {
  return useSWR<SupplierReturnDetail, ReturnDetailError>(heatSourceId ? supplierReturnDetailKey(heatSourceId) : null, detailFetcher, {
    revalidateOnFocus: false,
  })
}

const formatDate = (value: string | null | undefined) => {
  if (!value) return '—'
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const fileUrl = (heatSourceId: string, query: string, mode: 'view' | 'download') =>
  `/api/stores/receiving/return/${heatSourceId}/file?${query}&mode=${mode}`

function FileLinks({ heatSourceId, query, name }: { heatSourceId: string; query: string; name: string | null }) {
  return (
    <span>
      {name ?? 'Document'}{' '}
      <a href={fileUrl(heatSourceId, query, 'view')} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
        View
      </a>
      {' · '}
      <a href={fileUrl(heatSourceId, query, 'download')} className="text-blue-700 hover:underline">
        Download
      </a>
    </span>
  )
}

const FIELD_LABEL: Record<ReturnChange['field'], string> = {
  return_date: 'Return Date',
  document_reference: 'Return Document Reference',
  attachment: 'Return Document',
}

// Read-only History: the original recording, then every saved correction (newest first).
export function SupplierReturnHistory({ detail }: { detail: SupplierReturnDetail }) {
  const id = detail.saved.heat_source_id
  const corrections = [...detail.corrections].sort((a, b) => b.correction_no - a.correction_no)
  const original = detail.original

  return (
    <section aria-label="Supplier return History" className="space-y-2 text-xs">
      <h3 className="text-xs font-semibold text-gray-900">History</h3>

      <div className="rounded-lg border border-gray-200 bg-white p-3">
        <p className="font-medium text-gray-900">
          Original recording · {formatDateTime(original.recorded_at)}
          {original.recorded_by_name ? ` by ${original.recorded_by_name}` : ''}
        </p>
        <dl className="mt-1.5 grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1">
          <div>
            <dt className="text-gray-500">Return Date</dt>
            <dd className="text-gray-900">{formatDate(original.return_date)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Document Reference</dt>
            <dd className="text-gray-900 break-words">{original.document_reference || '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Document</dt>
            <dd className="text-gray-900">
              {original.has_file ? <FileLinks heatSourceId={id} query="original=1" name={original.file_name} /> : 'None attached'}
            </dd>
          </div>
        </dl>
      </div>

      {corrections.length === 0 ? (
        <p className="text-gray-500">No corrections have been made to this return.</p>
      ) : (
        corrections.map(c => (
          <div key={c.correction_no} className="rounded-lg border border-gray-200 bg-white p-3">
            <p className="font-medium text-gray-900">
              Correction {c.correction_no} · {formatDateTime(c.corrected_at)}
              {c.corrected_by_name ? ` by ${c.corrected_by_name}` : ''}
            </p>
            <p className="mt-1 text-gray-700 whitespace-pre-wrap">
              <span className="text-gray-500">Reason: </span>
              {c.reason}
            </p>
            <ul className="mt-1.5 space-y-1">
              {c.changes.map(ch => (
                <li key={ch.id} className="text-gray-900">
                  <span className="text-gray-500">{FIELD_LABEL[ch.field]}: </span>
                  {ch.field === 'attachment' ? (
                    <>
                      {ch.has_previous_file ? (
                        <FileLinks heatSourceId={id} query={`correction=${ch.id}&side=previous`} name={ch.previous_file_name} />
                      ) : (
                        'None attached'
                      )}
                      {' → '}
                      {ch.has_new_file ? (
                        <FileLinks heatSourceId={id} query={`correction=${ch.id}&side=new`} name={ch.new_file_name} />
                      ) : (
                        'None attached'
                      )}
                    </>
                  ) : ch.field === 'return_date' ? (
                    <>
                      {formatDate(ch.previous)} → {formatDate(ch.new)}
                    </>
                  ) : (
                    <>
                      {ch.previous ?? '—'} → {ch.new ?? '—'}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  )
}

// Used inside the expanded row: loads and shows the History of one returned heat.
export function SupplierReturnHistoryLoader({ heatSourceId }: { heatSourceId: string }) {
  const { data, error, isLoading, mutate } = useSupplierReturnDetail(heatSourceId)
  if (isLoading) return <p className="text-xs text-gray-500">Loading History…</p>
  if (error || !data) {
    return (
      <div role="alert" className="text-xs text-red-700">
        {error?.message ?? 'History could not be loaded.'}{' '}
        <button type="button" onClick={() => mutate()} className="underline">
          Try again
        </button>
      </div>
    )
  }
  return <SupplierReturnHistory detail={data} />
}
