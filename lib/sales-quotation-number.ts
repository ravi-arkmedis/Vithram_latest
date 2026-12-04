// Server-side helpers for SQ Number uniqueness and automatic generation.

export type SqNumberMode = 'automatic' | 'manual'

export const SQ_NUMBER_MAX_LENGTH = 60

export function normalizeSqNumberMode(v: unknown): SqNumberMode {
  return v === 'manual' ? 'manual' : 'automatic'
}

function escapeLike(v: string) {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/**
 * Finds another quotation already using this SQ Number (case-insensitive,
 * whichever mode created it). Amendment versions share their quotation's
 * number and are never a clash for themselves, so callers pass the ids of the
 * same version group in `excludeGroupIds`.
 */
export async function findSqNumberClash(
  supabase: any,
  sqNumber: string,
  excludeGroupIds: string[] = [],
): Promise<{ clash: boolean; error?: string }> {
  const { data, error } = await supabase
    .from('sales_quotations')
    .select('id, root_id')
    .ilike('sq_number', escapeLike(sqNumber.trim()))
    .limit(20)
  if (error) return { clash: false, error: error.message }
  const others = (data ?? []).filter(
    (row: { id: string; root_id: string | null }) =>
      !excludeGroupIds.includes(row.id) && !(row.root_id && excludeGroupIds.includes(row.root_id)),
  )
  return { clash: others.length > 0 }
}

/** Automatic format SQ-YYYY-NNNNN, numbered after the highest one already used this year. */
export async function generateAutomaticSqNumber(supabase: any): Promise<{ number?: string; error?: string }> {
  const year = new Date().getFullYear()
  const prefix = `SQ-${year}-`
  const { data, error } = await supabase
    .from('sales_quotations')
    .select('sq_number')
    .ilike('sq_number', `${prefix}%`)
    .order('sq_number', { ascending: false })
    .limit(50)
  if (error) return { error: error.message }

  const pattern = new RegExp(`^SQ-${year}-(\\d{5,})$`)
  let highest = 0
  for (const row of data ?? []) {
    const m = pattern.exec(String(row.sq_number ?? '').trim())
    if (m) highest = Math.max(highest, Number.parseInt(m[1], 10))
  }

  for (let attempt = 1; attempt <= 10; attempt++) {
    const candidate = `${prefix}${String(highest + attempt).padStart(5, '0')}`
    const { clash, error: clashError } = await findSqNumberClash(supabase, candidate)
    if (clashError) return { error: clashError }
    if (!clash) return { number: candidate }
  }
  return { error: 'Could not generate a unique SQ Number. Please try again.' }
}
