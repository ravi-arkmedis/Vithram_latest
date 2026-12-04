import type { SupabaseClient } from '@supabase/supabase-js'

export const WO_ATTACHMENT_BUCKET = 'wo-attachments'

export interface WoHistoryEvent {
  id: string
  wo_id: string
  event_at: string
  user_id: string | null
  user_name: string | null
  action: string
  reason: string | null
  details: string | null
  amendment_no: number | null
  amendment_ref: string | null
  changes: { field: string; previous: unknown; new: unknown }[] | null
}

interface RecordEventInput {
  woId: string
  userId: string
  action: string
  reason?: string | null
  details?: string | null
  amendmentNo?: number
  amendmentRef?: string
  changes?: { field: string; previous: unknown; new: unknown }[]
}

/**
 * Records one real Work Order event. Called only after the underlying action has succeeded,
 * so a failed action never appears as a successful event. The event time is the database time.
 * A failure here (e.g. script 156 not yet run) must never break the action that already happened,
 * so the error is returned instead of thrown.
 */
export async function recordWoEvent(service: SupabaseClient, input: RecordEventInput): Promise<string | null> {
  try {
    const { data: profile } = await service
      .from('profiles')
      .select('name, email')
      .eq('id', input.userId)
      .maybeSingle()
    const { error } = await service.from('work_order_history').insert({
      wo_id: input.woId,
      user_id: input.userId,
      user_name: profile?.name || profile?.email || null,
      action: input.action,
      reason: input.reason || null,
      details: input.details || null,
      ...(input.amendmentNo !== undefined ? { amendment_no: input.amendmentNo } : {}),
      ...(input.amendmentRef ? { amendment_ref: input.amendmentRef } : {}),
      ...(input.changes ? { changes: input.changes } : {}),
    })
    return error ? error.message : null
  } catch (e: any) {
    return e?.message ?? 'Could not record history event.'
  }
}
