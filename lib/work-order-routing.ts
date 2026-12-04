// Shared rules for the routing a Work Order uses.
//
// A component has ONE Component Routing, kept as revisions (separate component_routings rows
// that share the same component). The applicable revision is the one that is Active and whose
// Effective From / Effective To window covers today. The highest revision number or the most
// recently saved row is never assumed to be applicable.

import { todayInIst } from '@/lib/work-order-header'

export type WoRoutingHeader = {
  id: string
  routing_code: string
  component_code: string | null
  component_name: string | null
  revision: string | null
  status: string
  effective_from: string | null
  effective_to: string | null
}

export type WoRoutingOperation = {
  id: string
  seq_no: number
  operation_code: string
  operation_name: string
  work_center_id: string | null
  work_center_code: string | null
  std_time_min: number
  setup_time_min: number
  qc_checkpoint: boolean
  outsource: boolean
}

export type WoRoutingResolution = {
  routing: WoRoutingHeader | null
  operations: WoRoutingOperation[]
  total_std_min: number
  total_setup_min: number
  error: string | null
  // Active revisions the user may choose from (more than one when several revisions are Active).
  candidates?: WoRoutingHeader[]
  // Non-blocking notice, e.g. the chosen revision is outside its effective window.
  warning?: string | null
}

export const ROUTING_FIX_HINT = 'Correct it in Component Routing Master.'

function emptyResolution(error: string): WoRoutingResolution {
  return { routing: null, operations: [], total_std_min: 0, total_setup_min: 0, error, candidates: [], warning: null }
}

// Newest first: latest Effective From, then highest revision, then routing code.
function compareRevisionsDesc(a: WoRoutingHeader, b: WoRoutingHeader): number {
  const fa = a.effective_from ?? ''
  const fb = b.effective_from ?? ''
  if (fa !== fb) return fa < fb ? 1 : -1
  const ra = String(a.revision ?? '')
  const rb = String(b.revision ?? '')
  const byRev = rb.localeCompare(ra, undefined, { numeric: true })
  if (byRev !== 0) return byRev
  return String(b.routing_code).localeCompare(String(a.routing_code), undefined, { numeric: true })
}

function inEffectiveWindow(r: { effective_from: string | null; effective_to: string | null }, today: string): boolean {
  if (r.effective_from && r.effective_from > today) return false
  if (r.effective_to && r.effective_to < today) return false
  return true
}

function minutes(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

// Estimated Hours = [(Work Order Qty × total Standard Time) + total Setup Time] ÷ 60,
// with one setup per operation (Setup Time is never multiplied by quantity).
// Returns null when the estimate cannot be calculated, so it is never shown as a real value.
export function computeEstimatedHours(
  workOrderQty: number,
  totalStdMin: number,
  totalSetupMin: number,
  operationCount: number,
): number | null {
  if (!Number.isFinite(workOrderQty) || !(workOrderQty > 0)) return null
  if (operationCount <= 0) return null
  const hours = (workOrderQty * totalStdMin + totalSetupMin) / 60
  if (!Number.isFinite(hours)) return null
  return Math.round((hours + Number.EPSILON) * 100) / 100
}

// Finds the applicable Component Routing revision for an Inventory Item and loads its
// ordered operations. Association is by the component's Inventory Item (component_id);
// rows saved without a component_id fall back to the exact Item Code — never to the name.
export async function resolveComponentRouting(
  service: any,
  inventoryItemId: string,
  itemCode: string | null,
  preferredRoutingId?: string | null,
): Promise<WoRoutingResolution> {
  const select = 'id, routing_code, component_code, component_name, revision, status, effective_from, effective_to'

  const byId = await service.from('component_routings').select(select).eq('component_id', inventoryItemId)
  if (byId.error) return emptyResolution(byId.error.message)

  let linked: WoRoutingHeader[] = byId.data ?? []

  if (itemCode) {
    const byCode = await service
      .from('component_routings')
      .select(select)
      .is('component_id', null)
      .eq('component_code', itemCode)
    if (byCode.error) return emptyResolution(byCode.error.message)
    linked = [...linked, ...((byCode.data ?? []) as WoRoutingHeader[])]
  }

  const label = itemCode ? `component ${itemCode}` : 'the selected component'

  if (linked.length === 0) {
    return emptyResolution(`No Component Routing is linked to ${label}. ${ROUTING_FIX_HINT}`)
  }

  const today = todayInIst()
  const active = linked.filter(r => String(r.status).trim() === 'Active')
  if (active.length === 0) {
    return emptyResolution(`${label[0].toUpperCase()}${label.slice(1)} has no Active routing revision. ${ROUTING_FIX_HINT}`)
  }

  // Revisions covering today come first. When none does, every Active revision is offered so the
  // user can still pick one (with a warning) instead of being blocked.
  const inWindow = active.filter(r => inEffectiveWindow(r, today))
  const outsideWindow = inWindow.length === 0
  const candidates = [...(outsideWindow ? active : inWindow)].sort(compareRevisionsDesc)

  const picked = preferredRoutingId ? candidates.find(r => r.id === preferredRoutingId) : undefined
  const routing = picked ?? candidates[0]
  const warning = outsideWindow
    ? `No Active revision of ${label} covers today's date. Using ${routing.routing_code}${routing.revision ? ` (Rev ${routing.revision})` : ''} — review its Effective From / To dates in Component Routing Master.`
    : null
  const opsResult = await service
    .from('component_routing_operations')
    .select('id, seq_no, operation_code, operation_name, work_center_id, work_center_code, std_time_min, setup_time_min, qc_checkpoint, outsource')
    .eq('routing_id', routing.id)
    .order('seq_no', { ascending: true })
  if (opsResult.error) return emptyResolution(opsResult.error.message)

  const operations = ((opsResult.data ?? []) as WoRoutingOperation[]).map(op => ({
    ...op,
    std_time_min: minutes(op.std_time_min),
    setup_time_min: minutes(op.setup_time_min),
  }))
  if (operations.length === 0) {
    return emptyResolution(`Routing ${routing.routing_code} has no operations. ${ROUTING_FIX_HINT}`)
  }

  return {
    routing,
    operations,
    total_std_min: operations.reduce((s, o) => s + o.std_time_min, 0),
    total_setup_min: operations.reduce((s, o) => s + o.setup_time_min, 0),
    error: null,
    candidates,
    warning,
  }
}

// Frozen operation facts stored on the Work Order (same shape the Work Order screens already read).
// Standard Time is minutes per piece; Setup Time is minutes per setup (one setup per operation).
// QC applicability is inherited from the component's Inventory Master QC Required value when given,
// so a routing operation's own checkpoint flag never becomes a second QC authority.
export function snapshotOperations(operations: WoRoutingOperation[], componentQcRequired?: 'Yes' | 'No') {
  return operations.map(op => ({
    _id: op.id,
    seq: op.seq_no,
    op_code: op.operation_code,
    op_name: op.operation_name,
    wc_id: op.work_center_id ?? '',
    wc_code: op.work_center_code ?? '',
    std_time: String(op.std_time_min),
    std_time_unit: 'min_per_piece',
    setup_time: String(op.setup_time_min),
    setup_time_unit: 'min_per_setup',
    move_time: '0',
    inspection: componentQcRequired === undefined ? (op.qc_checkpoint ?? false) : componentQcRequired === 'Yes',
    outsource: op.outsource ?? false,
    status: 'Pending',
  }))
}

// Writes the released Work Order's frozen operations (work_orders.operations) into its fixed
// operation records (work_order_routing_operations), which the Operations screen and the Job Order
// selector both read. It never rewrites rows that already exist and never reads the current master route.
// Returns an error message when the records could not be saved, otherwise null.
export async function saveFixedOperationRows(
  service: { from: (table: string) => any },
  workOrderId: string,
  frozenOperations: unknown,
  userId: string | null,
): Promise<string | null> {
  const ops = Array.isArray(frozenOperations) ? (frozenOperations as any[]) : []
  if (ops.length === 0) return null

  const { count, error: countErr } = await service
    .from('work_order_routing_operations')
    .select('id', { count: 'exact', head: true })
    .eq('work_order_id', workOrderId)
  if (countErr) return countErr.message
  if ((count ?? 0) > 0) return null

  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const minutes = (v: unknown) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  const rows = ops.map((op, i) => ({
    work_order_id: workOrderId,
    seq_no: Number.isFinite(Number(op.seq)) ? Number(op.seq) : (i + 1) * 10,
    operation_code: String(op.op_code ?? '').trim() || `OP-${i + 1}`,
    operation_name: String(op.op_name ?? '').trim() || `Operation ${i + 1}`,
    work_center_code: String(op.wc_code ?? '').trim() || null,
    work_center_id: uuid.test(String(op.wc_id ?? '')) ? String(op.wc_id) : null,
    std_time_min: minutes(op.std_time),
    setup_time_min: minutes(op.setup_time),
    move_time_min: minutes(op.move_time),
    qc_required: op.inspection === true,
    outsource_allowed: op.outsource === true,
    created_by: userId,
    updated_by: userId,
  }))
  const { error } = await service.from('work_order_routing_operations').insert(rows)
  return error ? error.message : null
}
