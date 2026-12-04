// Shared helpers for Work Order creation header (number mode, date, source).

export type WoNumberMode = 'automatic' | 'manual'

export const WO_NUMBER_MAX_LENGTH = 60
export const DIRECT_MANUAL_SOURCE = 'Direct / Manual'

export function normalizeWoNumberMode(v: unknown): WoNumberMode {
  return v === 'manual' ? 'manual' : 'automatic'
}

/** Today's calendar date (YYYY-MM-DD) in India time, matching the rest of the app. */
export function todayInIst(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function escapeLike(v: string) {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/** Finds another work order already using this number (case-insensitive). */
export async function findWoNumberClash(
  service: any,
  woNumber: string,
): Promise<{ clash: boolean; error?: string }> {
  const { data, error } = await service
    .from('work_orders')
    .select('id')
    .ilike('wo_number', escapeLike(woNumber.trim()))
    .limit(1)
  if (error) return { clash: false, error: error.message }
  return { clash: (data ?? []).length > 0 }
}
