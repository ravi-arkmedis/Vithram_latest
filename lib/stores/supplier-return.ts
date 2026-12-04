import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension } from '@/lib/po-attachments'
import { RMT_REPORT_TYPES } from '@/lib/qc/raw-material-testing'

export const SUPPLIER_RETURN_BUCKET = 'stores-supplier-returns'
export const SUPPLIER_RETURN_SETUP_HINT = 'Record Supplier Return needs database script 166 to be run first. Nothing was recorded.'
export const CORRECTION_SETUP_HINT = 'Correct Return needs database script 167 to be run first. Nothing was changed.'
export const SUPPLIER_RETURN_DOC_REF_MAX = 200
export const CORRECTION_REASON_MAX = 500

// Return documents follow the same rules as laboratory reports: PDF, JPG or PNG, up to the shared 20 MB attachment limit.
export const SUPPLIER_RETURN_FILE_TYPES = RMT_REPORT_TYPES
export const SUPPLIER_RETURN_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png'

export function validateSupplierReturnFile(name: string, size: number): string | null {
  const ext = attachmentExtension(name)
  if (!SUPPLIER_RETURN_FILE_TYPES[ext]) return `"${name}" is not allowed. Only PDF, JPG and PNG files can be attached.`
  if (!Number.isFinite(size) || size <= 0) return `"${name}" is empty.`
  if (size > PO_ATTACHMENT_MAX_BYTES) return `"${name}" is larger than 20 MB.`
  return null
}
