import { NextResponse } from 'next/server'
import { dbError, isDate, isUuid, num, requireCrm, str, writeAudit } from '@/lib/crm/server'

const OUTCOMES = ['opportunity', 'quotation_required', 'order_won', 'follow_up', 'lost', 'no_interest']
const PRIORITIES = ['low', 'medium', 'high']

// POST /api/crm/visit-outputs — record the output of a visit (marks it completed).
// Body: { visit_id, person_met, discussion_summary, customer_requirement, product_ids[],
//         estimated_value, expected_closing_date, outcome, next_action,
//         actions: [{ description, owner_id, due_date, priority }],
//         add_to_forecast: { confidence } | null }
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  if (!isUuid(body.visit_id)) return NextResponse.json({ error: 'Visit id is required.' }, { status: 400 })
  if (!OUTCOMES.includes(body.outcome)) return NextResponse.json({ error: 'Select a visit outcome.' }, { status: 400 })

  const { data: visit, error: visitError } = await service
    .from('crm_visits')
    .select('*, customer:customer_master(customer_name)')
    .eq('id', body.visit_id)
    .maybeSingle()
  if (visitError) return dbError(visitError)
  if (!visit) return NextResponse.json({ error: 'Visit not found.' }, { status: 404 })
  if (ctx.level === 'sales_manager' && visit.sales_manager_id !== ctx.userId) {
    return NextResponse.json({ error: 'You can only record output for your own visits.' }, { status: 403 })
  }
  if (visit.status === 'cancelled') return NextResponse.json({ error: 'This visit was cancelled.' }, { status: 400 })

  const estimatedValue = Math.max(0, num(body.estimated_value))
  const closing = isDate(body.expected_closing_date) ? body.expected_closing_date : null

  const { data: output, error } = await service
    .from('crm_visit_outputs')
    .upsert(
      {
        visit_id: visit.id,
        person_met: str(body.person_met),
        discussion_summary: str(body.discussion_summary),
        customer_requirement: str(body.customer_requirement),
        estimated_value: estimatedValue,
        expected_closing_date: closing,
        outcome: body.outcome,
        next_action: str(body.next_action),
        created_by: ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'visit_id' },
    )
    .select()
    .single()
  if (error) return dbError(error)

  await service
    .from('crm_visits')
    .update({
      status: 'completed',
      actual_visit_at: visit.actual_visit_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', visit.id)

  // Products actually discussed
  if (Array.isArray(body.product_ids)) {
    const ids: string[] = body.product_ids.filter(isUuid)
    await service.from('crm_visit_products').delete().eq('visit_id', visit.id).eq('kind', 'discussed')
    if (ids.length > 0) {
      await service
        .from('crm_visit_products')
        .insert(ids.map((product_id) => ({ visit_id: visit.id, product_id, kind: 'discussed' })))
    }
  }

  // New action points go to the central action list.
  const party = visit.customer?.customer_name ?? visit.prospect_name ?? null
  const actions = (Array.isArray(body.actions) ? body.actions : []).filter(
    (a: { description?: unknown }) => str(a?.description),
  )
  if (actions.length > 0) {
    const { error: aErr } = await service.from('crm_action_points').insert(
      actions.map((a: Record<string, unknown>) => ({
        source: 'visit',
        visit_id: visit.id,
        customer_id: visit.customer_id,
        party_name: party,
        description: str(a.description),
        sales_manager_id: visit.sales_manager_id,
        owner_id: isUuid(a.owner_id) ? a.owner_id : visit.sales_manager_id,
        due_date: isDate(a.due_date) ? a.due_date : null,
        priority: PRIORITIES.includes(a.priority as string) ? a.priority : 'medium',
        created_by: ctx.userId,
      })),
    )
    if (aErr) console.error('[v0] CRM action insert failed:', aErr.message)
  }

  // Optional: push the opportunity into the forecast (one live forecast per visit / quotation).
  let forecast: Record<string, unknown> | null = null
  if (body.add_to_forecast && estimatedValue > 0 && closing && ['opportunity', 'quotation_required'].includes(body.outcome)) {
    const { data: existing } = await service
      .from('crm_forecasts')
      .select('id')
      .eq('visit_id', visit.id)
      .eq('status', 'open')
      .maybeSingle()
    if (!existing) {
      let quotationId: string | null = visit.quotation_id
      if (quotationId) {
        const { data: dup } = await service
          .from('crm_forecasts')
          .select('id')
          .eq('quotation_id', quotationId)
          .eq('status', 'open')
          .maybeSingle()
        if (dup) quotationId = null
      }
      const { data: fc, error: fErr } = await service
        .from('crm_forecasts')
        .insert({
          month: `${closing.slice(0, 7)}-01`,
          channel: 'direct',
          sales_manager_id: visit.sales_manager_id,
          customer_id: visit.customer_id,
          description: str(body.customer_requirement) ?? party,
          amount: estimatedValue,
          expected_closing_date: closing,
          confidence: ['high', 'medium', 'low'].includes(body.add_to_forecast.confidence) ? body.add_to_forecast.confidence : 'medium',
          quotation_id: quotationId,
          visit_id: visit.id,
          created_by: ctx.userId,
        })
        .select()
        .single()
      if (fErr) console.error('[v0] CRM forecast insert failed:', fErr.message)
      else {
        forecast = fc
        await writeAudit(service, { entity: 'forecast', entityId: fc.id, action: 'create', newData: fc, by: ctx.userId })
      }
    }
  }

  return NextResponse.json({ output, forecast })
}
