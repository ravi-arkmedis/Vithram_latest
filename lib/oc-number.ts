// Server-side helpers for OC Number uniqueness and automatic generation.

export type OcNumberMode = 'automatic' | 'manual'

export const OC_NUMBER_MAX_LENGTH = 60

export function normalizeOcNumberMode(v: unknown): OcNumberMode {
  return v === 'manual' ? 'manual' : 'automatic'
}

function escapeLike(v: string) {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/**
 * Finds another OC already using this number (case-insensitive). Versions of
 * the same OC live in order_amendments, not orders, so they never clash.
 */
export async function findOcNumberClash(
  service: any,
  ocNumber: string,
  excludeOrderId?: string,
): Promise<{ clash: boolean; error?: string }> {
  const { data, error } = await service
    .from('orders')
    .select('id')
    .ilike('order_number', escapeLike(ocNumber.trim()))
    .limit(5)
  if (error) return { clash: false, error: error.message }
  const others = (data ?? []).filter((row: { id: string }) => row.id !== excludeOrderId)
  return { clash: others.length > 0 }
}

/** Existing automatic format (VT-YYYY-NNNNN), retried until it is unused. */
export async function generateAutomaticOcNumber(service: any): Promise<{ number?: string; error?: string }> {
  const year = new Date().getFullYear()
  for (let attempt = 0; attempt < 10; attempt++) {
    const rand = String(Math.floor(Math.random() * 90000) + 10000)
    const candidate = `VT-${year}-${rand}`
    const { clash, error } = await findOcNumberClash(service, candidate)
    if (error) return { error }
    if (!clash) return { number: candidate }
  }
  return { error: 'Could not generate a unique OC Number. Please try again.' }
}
