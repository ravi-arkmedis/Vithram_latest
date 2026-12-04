import type { SupabaseClient } from '@supabase/supabase-js'

export type PoHistoryAction =
  | 'PO Created'
  | 'Saved Draft'
  | 'PO Released'
  | 'Amendment Draft Created'
  | 'Amendment Released'

export interface PoHistoryEntry {
  id: string
  event_at: string
  user_name: string | null
  action: string
  remarks: string | null
  amendment_no: number | null
}

export const PO_TERMS_MAX_LENGTH = 550
export const PO_COMMENTS_MAX_LENGTH = 250

/**
 * Returns an error message when Terms & Conditions or Comments exceed the allowed length,
 * Advance Payment % is outside 0-100, or Freight Terms is not an allowed option.
 */
export function validateTerms(body: Record<string, any>): string | null {
  const terms = body?.terms_conditions
  if (typeof terms === 'string' && terms.length > PO_TERMS_MAX_LENGTH) {
    return `Terms & Conditions cannot exceed ${PO_TERMS_MAX_LENGTH} characters.`
  }
  const comments = body?.remark
  if (typeof comments === 'string' && comments.length > PO_COMMENTS_MAX_LENGTH) {
    return `Comments cannot exceed ${PO_COMMENTS_MAX_LENGTH} characters.`
  }
  const advance = body?.advance_payment_pct
  if (advance !== undefined && advance !== null && advance !== '') {
    const pct = Number(advance)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return 'Advance Payment % must be between 0 and 100.'
    }
  }
  const freight = body?.freight_terms
  if (typeof freight === 'string' && freight && !['To Pay', 'Prepaid'].includes(freight)) {
    return 'Freight Terms must be To Pay or Prepaid.'
  }
  const supply = body?.supply_type
  if (supply !== undefined && supply !== null && supply !== '' && !['Within State', 'Interstate'].includes(supply)) {
    return 'Supply Type must be Within State or Interstate.'
  }
  return null
}

/**
 * Records one successful lifecycle event. Call only AFTER the operation has succeeded.
 * A logging failure (for example the history table not being created yet) never fails the
 * operation it describes.
 */
export async function logPoHistory(
  service: SupabaseClient,
  event: {
    poId: string
    userId: string
    action: PoHistoryAction
    remarks?: string
    amendmentNo?: number | null
  },
): Promise<void> {
  try {
    const { data: profile } = await service
      .from('profiles')
      .select('name, email')
      .eq('id', event.userId)
      .maybeSingle()

    const { error } = await service.from('purchase_order_history').insert({
      po_id: event.poId,
      user_id: event.userId,
      user_name: profile?.name || profile?.email || null,
      action: event.action,
      remarks: event.remarks ?? null,
      amendment_no: event.amendmentNo ?? null,
    })
    if (error) console.error('[po-history] insert failed:', error.message)
  } catch (e: any) {
    console.error('[po-history] insert failed:', e?.message ?? e)
  }
}

/** Newest first. Returns an empty list if the history table does not exist yet. */
export async function getPoHistory(service: SupabaseClient, poId: string): Promise<PoHistoryEntry[]> {
  const { data, error } = await service
    .from('purchase_order_history')
    .select('id, event_at, user_name, action, remarks, amendment_no')
    .eq('po_id', poId)
    .order('event_at', { ascending: false })
  if (error) return []
  return (data ?? []) as PoHistoryEntry[]
}
