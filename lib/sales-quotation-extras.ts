/** Transit Insurance scope, and the file attachments stored with a Sales Quotation version. */

export const TRANSIT_INSURANCE_OPTIONS = ['Our Scope', 'Your Scope'] as const
export type TransitInsurance = (typeof TRANSIT_INSURANCE_OPTIONS)[number]

export const SQ_ATTACHMENT_PREFIX = 'sq/'

export interface SqAttachment {
  id: string
  name: string
  size: number
  type: string
  path: string
  uploaded_at: string
}

export function isTransitInsurance(v: unknown): v is TransitInsurance {
  return typeof v === 'string' && (TRANSIT_INSURANCE_OPTIONS as readonly string[]).includes(v)
}

/** Keeps only well-formed attachment entries that point at this feature's storage folder. */
export function sanitizeAttachments(value: unknown): SqAttachment[] {
  if (!Array.isArray(value)) return []
  const out: SqAttachment[] = []
  for (const item of value) {
    const a = (item ?? {}) as Record<string, unknown>
    const path = String(a.path ?? '')
    if (!path.startsWith(SQ_ATTACHMENT_PREFIX) || path.includes('..')) continue
    const name = String(a.name ?? '').trim()
    if (!name) continue
    out.push({
      id: String(a.id ?? ''),
      name,
      size: Number(a.size) || 0,
      type: String(a.type ?? ''),
      path,
      uploaded_at: String(a.uploaded_at ?? ''),
    })
  }
  return out.slice(0, 10)
}

/**
 * Transit Insurance and Attachments live in columns added by a later SQL
 * script, so they are only written when there is something to store (or, for
 * an amendment, when the previous version already has those columns). Saving
 * a quotation that does not use them therefore never depends on the columns.
 */
export function sqOptionalColumns(
  body: Record<string, unknown>,
  source?: Record<string, unknown> | null,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}

  if (isTransitInsurance(body.transit_insurance)) {
    out.transit_insurance = body.transit_insurance
  } else if (source && 'transit_insurance' in source) {
    out.transit_insurance = null
  }

  const attachments = sanitizeAttachments(body.attachments)
  if (attachments.length > 0 || (source && 'attachments' in source)) {
    out.attachments = attachments
  }

  return out
}
