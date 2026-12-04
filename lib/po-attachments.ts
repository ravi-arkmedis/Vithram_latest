export const PO_ATTACHMENT_BUCKET = 'po-attachments'
export const PO_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024
export const PO_ATTACHMENT_MAX_COUNT = 10

export const PO_ATTACHMENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

export const PO_ATTACHMENT_ACCEPT = Object.keys(PO_ATTACHMENT_TYPES).map(e => `.${e}`).join(',')
export const PO_ATTACHMENT_LIMITS_TEXT = 'PDF, JPG, PNG, DOCX, XLSX · max 20 MB per file · max 10 files'

export interface PoAttachment {
  id: string
  name: string
  size: number
  type: string
  path: string
  uploaded_at: string
}

export function attachmentExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase()
}

/** Returns an error message, or null when the file may be uploaded. */
export function validateAttachmentFile(name: string, size: number): string | null {
  const ext = attachmentExtension(name)
  if (!PO_ATTACHMENT_TYPES[ext]) {
    return `"${name}" is not allowed. Only PDF, JPG, PNG, DOCX and XLSX files can be attached.`
  }
  if (!Number.isFinite(size) || size <= 0) return `"${name}" is empty.`
  if (size > PO_ATTACHMENT_MAX_BYTES) return `"${name}" is larger than 20 MB.`
  return null
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
