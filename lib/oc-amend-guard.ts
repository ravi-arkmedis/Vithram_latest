import type { SupabaseClient } from '@supabase/supabase-js'

export interface OcAmendBlock {
  blocked: boolean
  reason: string | null
  /** True when downstream use could not be verified; callers must fail closed. */
  checkFailed?: boolean
}

// Documents that mean the OC has been "used" and must no longer be amended.
const DOWNSTREAM_CHECKS: Array<{ table: string; label: string; kind: 'invoice' | 'production' }> = [
  { table: 'proforma_invoice_reports', label: 'Proforma Invoice', kind: 'invoice' },
  { table: 'debit_note_invoice_reports', label: 'Debit Note Invoice', kind: 'invoice' },
  { table: 'invoices', label: 'Invoice', kind: 'invoice' },
  { table: 'work_orders', label: 'Work Order', kind: 'production' },
  { table: 'job_orders', label: 'Job Order', kind: 'production' },
  { table: 'assembly_orders', label: 'Assembly Order', kind: 'production' },
  { table: 'dispatch_orders', label: 'Dispatch Order', kind: 'production' },
]

const MISSING_TABLE_CODES = new Set(['42P01', 'PGRST205'])

/**
 * Read-only check of whether an OC has been used for a created Invoice or for
 * production work. Used both when opening and when saving an amendment.
 */
export async function getOcAmendBlock(service: SupabaseClient, orderId: string): Promise<OcAmendBlock> {
  for (const check of DOWNSTREAM_CHECKS) {
    const { count, error } = await service
      .from(check.table)
      .select('id', { count: 'exact', head: true })
      .eq('order_id', orderId)

    if (error) {
      if (error.code && MISSING_TABLE_CODES.has(error.code)) continue
      return {
        blocked: true,
        checkFailed: true,
        reason: 'Could not verify whether this OC has been used for an Invoice or production work, so it cannot be amended right now. Please try again.',
      }
    }

    if ((count ?? 0) > 0) {
      const what = check.kind === 'invoice' ? 'a created Invoice' : 'production work'
      return {
        blocked: true,
        reason: `This OC cannot be amended because it has already been used for ${what} (${check.label} exists). Only an OC that is not yet used for an Invoice or production work can be amended.`,
      }
    }
  }
  return { blocked: false, reason: null }
}
