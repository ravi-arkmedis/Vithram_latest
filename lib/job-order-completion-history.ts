import { deriveJoListStates } from '@/lib/job-order-list-status'

export const JO_COMPLETED_EVENT = 'Completed (system)'
export const JO_IN_PROGRESS_EVENT = 'In Progress (system)'

/**
 * Records one History Log entry when a sent Job Order's derived status actually changes between In Progress and
 * Completed. Call it only after a real source action has been saved (GRN save, QC save), never from a view or a
 * refresh. The entry is a system-derived result: it names the triggering source and any correction reason, and it is
 * not attributed to the person who saved the GRN / QC.
 *
 * The last recorded system transition is the comparison point (a sent JO starts as In Progress), so repeating the call
 * without a real change writes nothing. Failures never break the action that already succeeded.
 */
export async function syncJoCompletionHistory(
  service: any,
  joId: string | null | undefined,
  trigger: { source: string; reason?: string | null },
): Promise<void> {
  try {
    if (!joId) return
    const { data: jo } = await service.from('job_orders').select('*').eq('id', joId).maybeSingle()
    if (!jo) return

    const today = new Date().toISOString().slice(0, 10)
    const states = await deriveJoListStates(service, [jo], today)
    const current = states.get(jo.id)?.list_status
    if (current !== 'Completed' && current !== 'In Progress') return

    const { data: last } = await service
      .from('job_order_history')
      .select('action')
      .eq('jo_id', jo.id)
      .in('action', [JO_COMPLETED_EVENT, JO_IN_PROGRESS_EVENT])
      .order('event_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const previous = last?.action === JO_COMPLETED_EVENT ? 'Completed' : 'In Progress'
    if (previous === current) return

    const reason = trigger.reason?.trim() || null
    const details = `System-derived from: ${trigger.source}`
    const base = {
      jo_id: jo.id,
      user_id: null,
      user_name: 'System',
      action: current === 'Completed' ? JO_COMPLETED_EVENT : JO_IN_PROGRESS_EVENT,
    }
    let { error } = await service.from('job_order_history').insert({ ...base, details, ...(reason ? { reason } : {}) })
    if (error && reason) {
      // Script 181 not yet run: keep the reason inside the details text
      ;({ error } = await service
        .from('job_order_history')
        .insert({ ...base, details: `${details}. Reason: ${reason}` }))
    }
  } catch {
    // The history entry is best effort; the GRN / QC save it follows has already been committed.
  }
}

/** The Job Order a receipt belongs to, or null for a Purchase Order receipt. */
export async function joIdOfGrn(service: any, grnId: string): Promise<string | null> {
  try {
    const { data } = await service.from('grn').select('source_type, source_id').eq('id', grnId).maybeSingle()
    return data?.source_type === 'JO' ? (data.source_id ?? null) : null
  } catch {
    return null
  }
}
