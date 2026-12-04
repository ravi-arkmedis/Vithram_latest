'use client'

import React, { useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Download, Eye, Loader2, Paperclip, RotateCcw, X, AlertCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  PO_ATTACHMENT_ACCEPT,
  PO_ATTACHMENT_LIMITS_TEXT,
  PO_ATTACHMENT_MAX_COUNT,
  attachmentExtension,
  formatFileSize,
  validateAttachmentFile,
  type PoAttachment,
} from '@/lib/po-attachments'
import { WO_ATTACHMENT_BUCKET, type WoHistoryEvent } from '@/lib/work-order-history'

const fetcher = (url: string) => fetch(url).then(async r => {
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(json.error ?? 'Request failed')
  return json
})

export interface SavedWorkOrderRef {
  id: string
  wo_number: string
  status: string
}

export interface FailedUpload {
  file: File
  error: string
}

/** Uploads one file to a saved Draft work order: prepare -> storage -> confirm. */
export async function uploadWoAttachment(woId: string, file: File, initial = false): Promise<void> {
  const prepRes = await fetch(`/api/work-orders/${woId}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'prepare', name: file.name, size: file.size, initial }),
  })
  const prep = await prepRes.json().catch(() => ({}))
  if (!prepRes.ok) throw new Error(prep.error ?? `"${file.name}" could not be uploaded.`)

  const { error: upErr } = await createClient()
    .storage.from(WO_ATTACHMENT_BUCKET)
    .uploadToSignedUrl(prep.path, prep.token, file)
  if (upErr) throw new Error(`"${file.name}" failed to upload: ${upErr.message}`)

  const confRes = await fetch(`/api/work-orders/${woId}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'confirm', fileId: prep.fileId, name: file.name, initial }),
  })
  const conf = await confRes.json().catch(() => ({}))
  if (!confRes.ok) throw new Error(conf.error ?? `"${file.name}" could not be saved.`)
}

export interface StagedAmendFile {
  id: string
  name: string
  size: number
}

/** Amendment upload: storage only. The file joins the work order when Save Amendment succeeds. */
export async function stageWoAmendmentFile(woId: string, file: File): Promise<StagedAmendFile> {
  const prepRes = await fetch(`/api/work-orders/${woId}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'prepare', name: file.name, size: file.size, amend: true }),
  })
  const prep = await prepRes.json().catch(() => ({}))
  if (!prepRes.ok) throw new Error(prep.error ?? `"${file.name}" could not be uploaded.`)
  const { error: upErr } = await createClient()
    .storage.from(WO_ATTACHMENT_BUCKET)
    .uploadToSignedUrl(prep.path, prep.token, file)
  if (upErr) throw new Error(`"${file.name}" failed to upload: ${upErr.message}`)
  return { id: prep.fileId, name: file.name, size: file.size }
}

export interface AmendAttachmentState {
  removedIds: string[]
  onRemovedChange: (ids: string[]) => void
  added: StagedAmendFile[]
  onAddedChange: (files: StagedAmendFile[]) => void
}

const VIEWABLE = new Set(['pdf', 'jpg', 'jpeg', 'png'])

function formatEventTime(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  })
}

// ─── Attachments ─────────────────────────────────────────────────────────────
export function WorkOrderAttachmentsPanel({
  savedWo, pending, onPendingChange, failed, onFailedChange, readOnly = false, amend,
}: {
  savedWo: SavedWorkOrderRef | null
  pending: File[]
  onPendingChange: (files: File[]) => void
  failed: FailedUpload[]
  onFailedChange: (items: FailedUpload[]) => void
  readOnly?: boolean
  amend?: AmendAttachmentState
}) {
  const { mutate: globalMutate } = useSWRConfig()
  const inputRef = useRef<HTMLInputElement>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const listKey = savedWo ? `/api/work-orders/${savedWo.id}/attachments` : null
  const { data, error: listError, mutate } = useSWR<{ attachments: PoAttachment[] }>(listKey, fetcher)
  const saved = data?.attachments ?? []
  const isDraft = savedWo?.status === 'Draft'
  const stagedAdded = amend?.added ?? []
  const removedIds = amend?.removedIds ?? []
  const total = saved.length - removedIds.length + stagedAdded.length + pending.length + failed.length

  async function stageForAmendment(files: File[]) {
    if (!savedWo || !amend) return
    setBusy(true)
    const newFailures: FailedUpload[] = []
    const ok: StagedAmendFile[] = []
    for (const file of files) {
      try {
        ok.push(await stageWoAmendmentFile(savedWo.id, file))
      } catch (e: any) {
        newFailures.push({ file, error: e?.message ?? `"${file.name}" could not be uploaded.` })
      }
    }
    if (ok.length) amend.onAddedChange([...amend.added, ...ok])
    onFailedChange([...failed, ...newFailures])
    setBusy(false)
  }

  async function uploadToSaved(files: File[]) {
    if (!savedWo) return
    setBusy(true)
    const newFailures: FailedUpload[] = []
    for (const file of files) {
      try {
        await uploadWoAttachment(savedWo.id, file)
      } catch (e: any) {
        newFailures.push({ file, error: e?.message ?? `"${file.name}" could not be uploaded.` })
      }
    }
    onFailedChange([...failed, ...newFailures])
    await mutate()
    globalMutate(`/api/work-orders/${savedWo.id}/history`)
    setBusy(false)
  }

  async function handleSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (picked.length === 0) return

    const rejected: string[] = []
    const accepted: File[] = []
    let count = total
    for (const file of picked) {
      const invalid = validateAttachmentFile(file.name, file.size)
      if (invalid) { rejected.push(invalid); continue }
      if (count >= PO_ATTACHMENT_MAX_COUNT) {
        rejected.push(`"${file.name}" was not added. A work order can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.`)
        continue
      }
      accepted.push(file)
      count++
    }
    setProblems(rejected)
    if (accepted.length === 0) return

    if (amend) await stageForAmendment(accepted)
    else if (savedWo && isDraft) await uploadToSaved(accepted)
    else onPendingChange([...pending, ...accepted])
  }

  async function retry(item: FailedUpload) {
    if (!savedWo) return
    onFailedChange(failed.filter(f => f !== item))
    setBusy(true)
    try {
      await uploadWoAttachment(savedWo.id, item.file, !isDraft)
    } catch (e: any) {
      onFailedChange([...failed.filter(f => f !== item), { file: item.file, error: e?.message ?? item.error }])
    }
    await mutate()
    globalMutate(`/api/work-orders/${savedWo.id}/history`)
    setBusy(false)
  }

  const canAdd = !readOnly && (!savedWo || isDraft || !!amend)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-gray-700">
            Attachments ({saved.length - removedIds.length + pending.length + stagedAdded.length})
            {savedWo && <span className="ml-2 font-normal text-gray-500">for {savedWo.wo_number}</span>}
          </div>
          {!readOnly && <div className="text-[11px] text-gray-500 mt-0.5">{PO_ATTACHMENT_LIMITS_TEXT}</div>}
        </div>
        {!readOnly && (
          <div>
            <input ref={inputRef} type="file" multiple accept={PO_ATTACHMENT_ACCEPT} className="sr-only" onChange={handleSelect} />
            <button
              type="button"
              disabled={!canAdd || busy || total >= PO_ATTACHMENT_MAX_COUNT}
              onClick={() => inputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-xs text-gray-700 bg-white hover:bg-gray-50 transition-colors font-medium disabled:opacity-50"
            >
              {busy ? <Loader2 size={12} className="animate-spin" /> : <Paperclip size={12} />}
              Add Files
            </button>
          </div>
        )}
      </div>

      {!readOnly && !canAdd && (
        <div className="text-[11px] text-gray-500">
          Files can only be added while the work order is a Draft or being amended.
        </div>
      )}
      {amend && (
        <div className="text-[11px] text-gray-500">
          Added and removed files take effect only when you Save Amendment. Leaving the form keeps the saved files unchanged.
        </div>
      )}
      {!savedWo && pending.length > 0 && (
        <div className="text-[11px] text-gray-500">
          Selected files are uploaded and attached when the work order is saved.
        </div>
      )}

      {problems.length > 0 && (
        <div className="flex flex-col gap-1 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
          {problems.map(p => (
            <div key={p} className="flex items-start gap-2"><AlertCircle size={13} className="mt-0.5 shrink-0" />{p}</div>
          ))}
        </div>
      )}
      {listError && (
        <div className="flex items-start gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
          <AlertCircle size={13} className="mt-0.5 shrink-0" />{listError.message}
        </div>
      )}

      {total === 0 ? (
        <div className="text-xs text-gray-400 py-8 text-center border border-dashed border-gray-200 rounded-lg">
          No attachments added.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {['File Name', 'Type', 'Size', 'Status', ''].map(h => (
                  <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold text-gray-600 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {saved.map(a => {
                const ext = attachmentExtension(a.name)
                const base = `/api/work-orders/${savedWo?.id}/attachments?fileId=${encodeURIComponent(a.id)}`
                const markedRemoved = removedIds.includes(a.id)
                return (
                  <tr key={a.id} className={`border-b border-gray-100 ${markedRemoved ? 'bg-red-50/50' : ''}`}>
                    <td className={`px-3 py-2 break-all ${markedRemoved ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{a.name}</td>
                    <td className="px-3 py-2 text-gray-600 uppercase">{ext}</td>
                    <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{formatFileSize(a.size)}</td>
                    <td className="px-3 py-2">
                      {markedRemoved
                        ? <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[11px] font-medium">Removed on save</span>
                        : <span className="px-2 py-0.5 rounded bg-green-100 text-green-700 text-[11px] font-medium">Saved</span>}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2 justify-end">
                        {amend && (
                          markedRemoved ? (
                            <button type="button" onClick={() => amend.onRemovedChange(removedIds.filter(x => x !== a.id))}
                              className="flex items-center gap-1 text-blue-600 hover:underline">
                              <RotateCcw size={12} />Undo
                            </button>
                          ) : (
                            <button type="button" onClick={() => amend.onRemovedChange([...removedIds, a.id])}
                              className="flex items-center gap-1 text-gray-500 hover:text-red-600">
                              <X size={12} />Remove
                            </button>
                          )
                        )}
                        {VIEWABLE.has(ext) && (
                          <a href={`${base}&mode=view`} target="_blank" rel="noopener noreferrer"
                            className="flex items-center gap-1 text-blue-600 hover:underline">
                            <Eye size={12} />View
                          </a>
                        )}
                        <a href={`${base}&mode=download`} className="flex items-center gap-1 text-blue-600 hover:underline">
                          <Download size={12} />Download
                        </a>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {stagedAdded.map(f => (
                <tr key={f.id} className="border-b border-gray-100">
                  <td className="px-3 py-2 text-gray-800 break-all">{f.name}</td>
                  <td className="px-3 py-2 text-gray-600 uppercase">{attachmentExtension(f.name)}</td>
                  <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{formatFileSize(f.size)}</td>
                  <td className="px-3 py-2"><span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-[11px] font-medium">Added on save</span></td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end">
                      <button type="button" onClick={() => amend?.onAddedChange(stagedAdded.filter(x => x.id !== f.id))}
                        className="flex items-center gap-1 text-gray-500 hover:text-red-600">
                        <X size={12} />Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {pending.map((f, i) => (
                <tr key={`${f.name}-${f.size}-${i}`} className="border-b border-gray-100">
                  <td className="px-3 py-2 text-gray-800 break-all">{f.name}</td>
                  <td className="px-3 py-2 text-gray-600 uppercase">{attachmentExtension(f.name)}</td>
                  <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{formatFileSize(f.size)}</td>
                  <td className="px-3 py-2"><span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-[11px] font-medium">Not saved yet</span></td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end">
                      <button type="button" onClick={() => onPendingChange(pending.filter((_, j) => j !== i))}
                        className="flex items-center gap-1 text-gray-500 hover:text-red-600">
                        <X size={12} />Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {failed.map((item, i) => (
                <tr key={`${item.file.name}-${item.file.size}-f${i}`} className="border-b border-gray-100 bg-red-50/50">
                  <td className="px-3 py-2 text-gray-800 break-all">
                    {item.file.name}
                    <div className="text-[11px] text-red-600">{item.error}</div>
                  </td>
                  <td className="px-3 py-2 text-gray-600 uppercase">{attachmentExtension(item.file.name)}</td>
                  <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{formatFileSize(item.file.size)}</td>
                  <td className="px-3 py-2"><span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[11px] font-medium">Upload failed</span></td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2 justify-end">
                      <button type="button" disabled={busy || !savedWo} onClick={() => retry(item)}
                        className="flex items-center gap-1 text-blue-600 hover:underline disabled:opacity-50">
                        <RotateCcw size={12} />Retry
                      </button>
                      <button type="button" onClick={() => onFailedChange(failed.filter(f => f !== item))}
                        className="flex items-center gap-1 text-gray-500 hover:text-red-600">
                        <X size={12} />Dismiss
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── History ─────────────────────────────────────────────────────────────────
export function WorkOrderHistoryPanel({ savedWo }: { savedWo: SavedWorkOrderRef | null }) {
  const { data, error, isLoading } = useSWR<{ history: WoHistoryEvent[] }>(
    savedWo ? `/api/work-orders/${savedWo.id}/history` : null,
    fetcher,
  )

  if (!savedWo) {
    return (
      <div className="text-xs text-gray-400 py-8 text-center border border-dashed border-gray-200 rounded-lg">
        History is recorded automatically once the work order is saved.
      </div>
    )
  }
  if (isLoading) {
    return <div className="text-xs text-gray-400 py-8 text-center">Loading history…</div>
  }
  if (error) {
    return (
      <div className="flex items-start gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
        <AlertCircle size={13} className="mt-0.5 shrink-0" />{error.message}
      </div>
    )
  }
  const events = data?.history ?? []
  if (events.length === 0) {
    return (
      <div className="text-xs text-gray-400 py-8 text-center border border-dashed border-gray-200 rounded-lg">
        No history events recorded for {savedWo.wo_number}.
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-200">
            {['Date & Time (IST)', 'User', 'Action', 'Details'].map(h => (
              <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold text-gray-600 whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {events.map(ev => (
            <tr key={ev.id} className="border-b border-gray-100 align-top">
              <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{formatEventTime(ev.event_at)}</td>
              <td className="px-3 py-2 text-gray-700">{ev.user_name ?? '—'}</td>
              <td className="px-3 py-2 font-medium text-gray-800 whitespace-nowrap">
                {ev.action}
                {ev.amendment_no != null && <span className="ml-1 text-[11px] font-normal text-gray-500">(Amendment {ev.amendment_no})</span>}
              </td>
              <td className="px-3 py-2 text-gray-700">
                {ev.details && <div className="whitespace-pre-line">{ev.details}</div>}
                {ev.reason && <div className="text-gray-500">Reason: {ev.reason}</div>}
                {ev.changes && ev.changes.length > 0 && (
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {ev.changes.map((c, i) => (
                      <li key={i} className="text-[11px] text-gray-600">
                        {c.field}: {String(c.previous ?? '—')} → {String(c.new ?? '—')}
                      </li>
                    ))}
                  </ul>
                )}
                {!ev.details && !ev.reason && !(ev.changes && ev.changes.length > 0) && '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
