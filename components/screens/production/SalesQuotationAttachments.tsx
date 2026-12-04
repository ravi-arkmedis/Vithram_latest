'use client'

import React, { useRef, useState } from 'react'
import { Download, Loader2, Paperclip, Trash2, Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  PO_ATTACHMENT_ACCEPT,
  PO_ATTACHMENT_BUCKET,
  PO_ATTACHMENT_LIMITS_TEXT,
  PO_ATTACHMENT_MAX_COUNT,
  PO_ATTACHMENT_TYPES,
  attachmentExtension,
  formatFileSize,
  validateAttachmentFile,
} from '@/lib/po-attachments'
import type { SqAttachment } from '@/lib/sales-quotation-extras'

function downloadHref(a: SqAttachment): string {
  return `/api/sales-quotations/attachments?path=${encodeURIComponent(a.path)}&name=${encodeURIComponent(a.name)}`
}

/**
 * Attachments for a Sales Quotation version. In edit mode, files are uploaded
 * straight to storage and the list is held on the form until the quotation or
 * amendment is saved; removing a file only drops it from this version's list,
 * so earlier saved versions keep their own files.
 */
export function SalesQuotationAttachments({
  attachments,
  editable,
  onChange,
}: {
  attachments: SqAttachment[]
  editable: boolean
  onChange?: (list: SqAttachment[]) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(0)
  const [problems, setProblems] = useState<string[]>([])

  const uploadOne = async (file: File): Promise<SqAttachment> => {
    const prepRes = await fetch('/api/sales-quotations/attachments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'prepare', name: file.name, size: file.size }),
    })
    const prep = await prepRes.json().catch(() => ({}))
    if (!prepRes.ok) throw new Error(prep.error ?? `"${file.name}" could not be uploaded.`)

    const { error } = await createClient()
      .storage.from(PO_ATTACHMENT_BUCKET)
      .uploadToSignedUrl(prep.path, prep.token, file)
    if (error) throw new Error(`"${file.name}" failed to upload: ${error.message}`)

    return {
      id: prep.fileId,
      name: file.name,
      size: file.size,
      type: PO_ATTACHMENT_TYPES[attachmentExtension(file.name)] ?? file.type,
      path: prep.path,
      uploaded_at: new Date().toISOString(),
    }
  }

  const handleFiles = async (files: File[]) => {
    const issues: string[] = []
    let slots = PO_ATTACHMENT_MAX_COUNT - attachments.length
    const accepted: File[] = []
    for (const f of files) {
      const invalid = validateAttachmentFile(f.name, f.size)
      if (invalid) {
        issues.push(invalid)
      } else if (slots <= 0) {
        issues.push(`"${f.name}" was not added. A quotation can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.`)
      } else {
        accepted.push(f)
        slots -= 1
      }
    }

    setUploading((n) => n + accepted.length)
    const added: SqAttachment[] = []
    for (const f of accepted) {
      try {
        added.push(await uploadOne(f))
      } catch (e) {
        issues.push(e instanceof Error ? e.message : `"${f.name}" could not be uploaded.`)
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (added.length > 0) onChange?.([...attachments, ...added])
    setProblems(issues)
  }

  return (
    <div>
      <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1.5">
        <Paperclip size={14} /> Attachments
      </h3>

      {editable && (
        <div className="mb-3">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={PO_ATTACHMENT_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ''
              if (files.length > 0) void handleFiles(files)
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading > 0}
            className="flex items-center gap-1.5 border border-slate-300 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
          >
            {uploading > 0 ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {uploading > 0 ? 'Uploading...' : 'Add Files'}
          </button>
          <p className="text-[11px] text-slate-400 mt-1.5">{PO_ATTACHMENT_LIMITS_TEXT}</p>
        </div>
      )}

      {problems.length > 0 && (
        <ul className="mb-3 space-y-1 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}

      {attachments.length === 0 ? (
        <p className="text-sm text-slate-400">No attachments.</p>
      ) : (
        <ul className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
          {attachments.map((a) => (
            <li key={a.id || a.path} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-slate-800 truncate">{a.name}</p>
                <p className="text-[11px] text-slate-400">{formatFileSize(a.size)}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={downloadHref(a)}
                  className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 px-2 py-1 rounded hover:bg-blue-50"
                >
                  <Download size={13} /> Download
                </a>
                {editable && (
                  <button
                    type="button"
                    onClick={() => onChange?.(attachments.filter((x) => x.path !== a.path))}
                    className="flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50"
                    aria-label={`Remove ${a.name}`}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
