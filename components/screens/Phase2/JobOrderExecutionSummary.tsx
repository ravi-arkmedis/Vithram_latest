'use client'

import React from 'react'
import useSWR from 'swr'

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Could not load execution quantities.')
  return json
}

const fmtQty = (n: number | null | undefined) => (n == null ? 'Unavailable' : String(Math.round(Number(n) * 1000) / 1000))

function Figure({ label, value, uom, hint }: { label: string; value: number | null; uom: string | null; hint?: string }) {
  return (
    <div>
      <div className="text-[10px] text-gray-500 mb-0.5">{label}</div>
      <div className={`text-sm font-bold ${value == null ? 'text-amber-600' : 'text-gray-900'}`}>
        {fmtQty(value)}
        {value != null && uom ? <span className="text-xs font-normal text-gray-500"> {uom}</span> : null}
      </div>
      {hint ? <div className="text-[10px] text-gray-400 mt-0.5">{hint}</div> : null}
    </div>
  )
}

// Read-only execution quantities for a saved, sent Job Order; refreshed from the source records on every open.
export function JobOrderExecutionSummary({ joId }: { joId: string }) {
  const { data, error } = useSWR(`/api/job-orders/${joId}/execution-summary`, fetcher, {
    revalidateOnFocus: true,
    revalidateOnMount: true,
  })
  const s = data?.summary

  return (
    <div className="mt-4 pt-3 border-t border-gray-100" aria-live="polite">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 mb-2">Execution Quantities</div>
      {error ? (
        <div className="text-xs text-amber-700">{error.message} Quantities are unavailable.</div>
      ) : !s ? (
        <div className="text-xs text-gray-400">Loading quantities…</div>
      ) : !s.applicable ? (
        <div className="text-xs text-gray-500">No execution quantities yet. This Job Order has not been sent.</div>
      ) : (
        <>
          <div className="grid grid-cols-5 gap-3">
            <Figure label="At Vendor" value={s.at_vendor} uom={s.uom} />
            <Figure label="Pending QC Qty" value={s.pending_qc} uom={s.uom} />
            <Figure label="Rework Pending Qty" value={s.rework_pending} uom={s.uom} />
            <Figure label={s.ready_label} value={s.ready_qty} uom={s.uom} />
            <Figure label={s.moved_label} value={s.moved_qty} uom={s.uom} />
            <Figure label="Non-reusable Qty" value={s.non_reusable} uom={s.uom} />
          </div>
          {Array.isArray(s.warnings) && s.warnings.length > 0 && (
            <ul className="mt-2 text-[11px] text-amber-700 list-disc pl-4">
              {s.warnings.map((w: string) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
