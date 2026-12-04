// Shared server-side preparation of the editable Work Order values (Sections 3-6) for a
// Draft edit and for an amendment. It applies the same rules as creation:
//   - component details always come from Inventory (a component that is unchanged keeps its saved details)
//   - quantity is entered manually and validated
//   - routing is frozen when the component is unchanged, and re-resolved from the Routing Master when it changes
//   - Release-level validation applies whenever the result is (or stays) Released
import {
  checkWoQtyFormat,
  computeShortageQty,
  resolveWoComponent,
  type ResolvedWoComponent,
} from '@/lib/work-order-component'
import {
  computeEstimatedHours,
  resolveComponentRouting,
  snapshotOperations,
  type WoRoutingResolution,
} from '@/lib/work-order-routing'

import { prepareWoMaterials } from '@/lib/work-order-materials'

export type WoInstructionResult =
  | { values: Record<string, any> }
  | { error: string; status: number }

const isValidDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const fail = (error: string, status = 400): WoInstructionResult => ({ error, status })

export async function prepareWoInstruction(
  service: any,
  body: Record<string, any>,
  opts: { requestedStatus: 'Draft' | 'Released'; existing?: Record<string, any> | null },
): Promise<WoInstructionResult> {
  const release = opts.requestedStatus === 'Released'
  const existing = opts.existing ?? null
  const itemId = String(body.inventory_item_id ?? '').trim()

  // Component
  const sameComponent = !!existing && !!itemId && existing.inventory_item_id === itemId
  let component: ResolvedWoComponent | null = null
  let frozenIdentity: Record<string, any> | null = null
  let stock: { current: number; min: number | null } | null = null

  if (itemId) {
    const resolved = await resolveWoComponent(service, itemId)
    if (sameComponent) {
      // Unchanged component keeps its saved identity; only the stock position is refreshed.
      frozenIdentity = {
        inventory_item_id: existing!.inventory_item_id,
        component_code: existing!.component_code,
        component_name: existing!.component_name,
        component_category: existing!.component_category,
        uom: existing!.uom,
        qc_required: existing!.qc_required ?? 'No',
      }
      if (resolved.component) stock = { current: resolved.component.current_stock, min: resolved.component.min_level }
    } else {
      if (resolved.error || !resolved.component) return fail(resolved.error ?? 'Invalid component.', resolved.status ?? 400)
      component = resolved.component
      stock = { current: component.current_stock, min: component.min_level }
    }
  } else if (release) {
    return fail('Select an eligible component Item to release a work order.')
  }

  // Quantity
  const rawQty = body.work_order_qty
  const woQty = rawQty === '' || rawQty === null || rawQty === undefined ? 0 : Number(rawQty)
  const qtyError = checkWoQtyFormat(woQty)
  if (qtyError) return fail(qtyError)
  if (release && !(woQty > 0)) return fail('Work Order Qty must be greater than zero to release a work order.')

  // Routing
  let routing: Record<string, any> = {
    routing_id: null, routing_code: null, routing_name: null, routing_revision: null,
    total_operations: 0, estimated_hours: 0, operations: [],
  }
  const pickedRoutingId = String(body.routing_id ?? '').trim()
  const canFreeze =
    sameComponent && !!existing!.routing_id && Array.isArray(existing!.operations) && existing!.operations.length > 0 &&
    (!pickedRoutingId || pickedRoutingId === existing!.routing_id)
  if (canFreeze) {
    const ops = existing!.operations as any[]
    const totalStd = ops.reduce((s, o) => s + (Number(o.std_time) || 0), 0)
    const totalSetup = ops.reduce((s, o) => s + (Number(o.setup_time) || 0), 0)
    routing = {
      routing_id: existing!.routing_id,
      routing_code: existing!.routing_code,
      routing_name: existing!.routing_name,
      routing_revision: existing!.routing_revision,
      total_operations: ops.length,
      estimated_hours: computeEstimatedHours(woQty, totalStd, totalSetup, ops.length) ?? 0,
      operations: ops,
    }
  } else if (itemId) {
    const code = component?.component_code ?? frozenIdentity?.component_code ?? null
    const res: WoRoutingResolution = await resolveComponentRouting(service, itemId, code, pickedRoutingId || null)
    if (release && (!res.routing || res.error)) {
      return fail(res.error ?? 'No applicable routing could be resolved for the selected component.')
    }
    if (res.routing && !res.error) {
      const qc = (component?.qc_required ?? frozenIdentity?.qc_required) as 'Yes' | 'No' | undefined
      routing = {
        routing_id: res.routing.id,
        routing_code: res.routing.routing_code,
        routing_name: res.routing.component_name ?? null,
        routing_revision: res.routing.revision ?? null,
        total_operations: res.operations.length,
        estimated_hours: computeEstimatedHours(woQty, res.total_std_min, res.total_setup_min, res.operations.length) ?? 0,
        operations: snapshotOperations(res.operations, qc),
      }
    }
  }

  // Planning
  const planningOwner = String(body.planning_owner_id ?? '').trim()
  const productionOwner = String(body.production_owner_id ?? '').trim()
  const start = String(body.planned_start_date ?? '').trim()
  const target = String(body.target_completion_date ?? '').trim()
  if (start && !isValidDate(start)) return fail('Planned Start Date is not a valid date.')
  if (target && !isValidDate(target)) return fail('Target Completion Date is not a valid date.')
  if (release) {
    if (!productionOwner) return fail('Production Owner is required to release a work order.')
    if (!start) return fail('Planned Start Date is required to release a work order.')
    if (!target) return fail('Target Completion Date is required to release a work order.')
  }
  if (start && target && target < start) return fail('Target Completion Date must be on or after the Planned Start Date.')
  const ownerIds = [planningOwner, productionOwner].filter(Boolean)
  if (ownerIds.length > 0) {
    const { data: found, error } = await service.from('profiles').select('id').in('id', ownerIds)
    if (error) return fail(error.message, 500)
    const ids = new Set((found ?? []).map((p: { id: string }) => p.id))
    if (planningOwner && !ids.has(planningOwner)) return fail('The selected Planning Owner is not a valid user.')
    if (productionOwner && !ids.has(productionOwner)) return fail('The selected Production Owner is not a valid user.')
  }

  // Raw Materials (Section 8): validated against Inventory. A Draft may be incomplete; Release
  // needs a complete, duplicate-free plan. Nothing here reserves or moves stock.
  const materials = await prepareWoMaterials(service, body.raw_materials, release, existing?.raw_materials)
  if ('error' in materials) return fail(materials.error, materials.status)
  // Only written when needed so a Draft keeps saving before script 160 has been run.
  const writeMaterials = materials.provided && (materials.rows.length > 0 || (!!existing && 'raw_materials' in existing))

  const identity = component
    ? {
        inventory_item_id: component.inventory_item_id,
        component_code: component.component_code,
        component_name: component.component_name,
        component_category: component.component_category,
        uom: component.uom,
        qc_required: component.qc_required,
      }
    : frozenIdentity ?? {
        inventory_item_id: null, component_code: null, component_name: null,
        component_category: null, uom: null, qc_required: 'No',
      }

  return {
    values: {
      priority: String(body.priority ?? '').trim() || existing?.priority || 'Medium',
      customer_order_no: String(body.customer_order_no ?? '').trim() || null,
      customer_name: String(body.customer_name ?? '').trim() || null,
      bom_line_no: String(body.bom_line_no ?? '').trim() || null,
      ...identity,
      available_qty: stock ? stock.current : Number(existing?.available_qty) || 0,
      shortage_qty: stock ? (computeShortageQty(stock.current, stock.min) ?? 0) : Number(existing?.shortage_qty) || 0,
      work_order_qty: woQty,
      ...routing,
      ...(writeMaterials ? { raw_materials: materials.rows } : {}),
      planning_owner_id: planningOwner || null,
      production_owner_id: productionOwner || null,
      planned_start_date: start || null,
      target_completion_date: target || null,
    },
  }
}
