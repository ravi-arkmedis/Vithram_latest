import { getUomDecimals, validateQuantity } from '@/lib/inventory/stock-rules'
import { ADDL_UUID } from '@/lib/wo-additional-material'

export type ValidatedRequestBody =
  | { error: string }
  | { purpose: string; replacementLineId: string | null; reason: string; lines: { inventory_item_id: string; qty: number }[] }

/** Server-side input checks shared by create and edit. The database function re-checks everything against saved records. */
export async function validateRequestBody(service: any, workOrderId: string, body: any): Promise<ValidatedRequestBody> {
  const purpose = typeof body?.purpose === 'string' ? body.purpose : ''
  if (purpose !== 'Replacement' && purpose !== 'Original material insufficient') return { error: 'Choose a purpose for the request.' }
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
  if (!reason) return { error: 'Enter a reason for the request.' }
  if (reason.length > 1000) return { error: 'The reason is too long (1000 characters at most).' }
  const replacementLineId =
    typeof body?.replacement_grn_line_item_id === 'string' && body.replacement_grn_line_item_id ? body.replacement_grn_line_item_id : null
  if (purpose === 'Replacement' && (!replacementLineId || !ADDL_UUID.test(replacementLineId))) {
    return { error: 'Select the Replacement Required entry this request is for.' }
  }
  if (purpose !== 'Replacement' && replacementLineId) return { error: 'A replacement link applies only to the Replacement purpose.' }

  const input = Array.isArray(body?.lines) ? body.lines : []
  const { data: wo } = await service.from('work_orders').select('raw_materials').eq('id', workOrderId).maybeSingle()
  const plan = (Array.isArray(wo?.raw_materials) ? wo.raw_materials : []) as Record<string, any>[]
  const lines: { inventory_item_id: string; qty: number }[] = []
  for (const l of input) {
    const itemId = String(l?.inventory_item_id ?? '')
    const text = String(l?.qty ?? '').trim()
    if (text === '') continue
    const planned = plan.find(p => String(p.inventory_item_id ?? '') === itemId)
    if (!ADDL_UUID.test(itemId) || !planned) return { error: 'A requested material is not on this Work Order\u2019s plan.' }
    const check = validateQuantity(text, getUomDecimals(planned.uom ?? null, null), 'Additional Qty', planned.uom ?? null)
    if (!check.ok) return { error: `${planned.item_code ?? 'Material'}: ${check.error}` }
    if (check.value <= 0) return { error: `${planned.item_code ?? 'Material'}: Additional Qty must be greater than zero.` }
    lines.push({ inventory_item_id: itemId, qty: check.value })
  }
  if (lines.length === 0) return { error: 'Enter an additional quantity for at least one material.' }
  return { purpose, replacementLineId, reason, lines }
}
