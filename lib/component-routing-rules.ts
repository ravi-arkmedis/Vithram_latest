// Shared eligibility rules for Component Routing Master.
// - Component: Active Inventory Item, Preferred Fulfillment Method = Production — Outsourced,
//   and not a Raw Material / Bought-Out Component / Consumable / Packing Material Item Type.
// - Operation: Active Operations Master entry.
// - Work Centre: Active Work Centre whose Allowed Operations (comma-separated codes) includes the Operation.

import { isActiveItemStatus, productionGroupOf } from '@/lib/work-order-component'

const EXCLUDED_ITEM_TYPES = ['raw material', 'bought out component', 'consumable', 'packing material']

function normalizeTypeName(name: unknown): string {
  return String(name ?? '').trim().toLowerCase().replace(/[\s\-–—]+/g, ' ')
}

export function isExcludedMaterialType(itemTypeName: unknown): boolean {
  return EXCLUDED_ITEM_TYPES.includes(normalizeTypeName(itemTypeName))
}

export function isEligibleRoutingComponent(item: {
  status?: unknown
  fulfillment_name?: unknown
  item_type_name?: unknown
}): boolean {
  return (
    isActiveItemStatus(item.status) &&
    productionGroupOf(item.fulfillment_name) === 'outsourced' &&
    !isExcludedMaterialType(item.item_type_name)
  )
}

export function parseAllowedOperationCodes(value: unknown): string[] {
  if (!value) return []
  return String(value).split(',').map(s => s.trim()).filter(Boolean)
}

export function isActiveOperationStatus(status: unknown): boolean {
  return String(status ?? '').trim().toLowerCase() === 'active'
}

export function isActiveWorkCentre(wc: { status?: unknown; record_mode?: unknown }): boolean {
  return (
    String(wc.status ?? '').trim().toLowerCase() === 'active' &&
    String(wc.record_mode ?? 'active').trim().toLowerCase() !== 'draft'
  )
}

export function workCentreAllowsOperation(wc: { allowed_operations?: unknown }, operationCode: string): boolean {
  return parseAllowedOperationCodes(wc.allowed_operations).includes(operationCode)
}

type Failure = { error: string; status: number }

export async function resolveRoutingComponent(
  service: any,
  inventoryItemId: string,
): Promise<{ component: { id: string; code: string; name: string; category: string | null } } | Failure> {
  const { data, error } = await service
    .from('inventory_items')
    .select(`
      id, item_code, item_name, status,
      inventory_item_types ( name ),
      inventory_fulfillment_methods ( name )
    `)
    .eq('id', inventoryItemId)
    .maybeSingle()

  if (error) return { error: error.message, status: 500 }
  if (!data) return { error: 'The selected component Item was not found in Inventory.', status: 400 }

  const row: any = data
  const typeName = row.inventory_item_types?.name ?? null
  if (!isEligibleRoutingComponent({
    status: row.status,
    fulfillment_name: row.inventory_fulfillment_methods?.name,
    item_type_name: typeName,
  })) {
    return {
      error: `Item ${row.item_code} is not eligible. A Component Routing needs an Active Item with Preferred Fulfillment Method Production — Outsourced that is not a Raw Material, Bought-Out Component, Consumable or Packing Material.`,
      status: 400,
    }
  }
  return { component: { id: row.id, code: row.item_code, name: row.item_name, category: typeName } }
}

export async function resolveRoutingOperation(
  service: any,
  operationMasterId: string,
): Promise<{ operation: { id: string; code: string; name: string } } | Failure> {
  const { data, error } = await service
    .from('operations_master')
    .select('id, operation_code, operation_name, status')
    .eq('id', operationMasterId)
    .maybeSingle()
  if (error) return { error: error.message, status: 500 }
  if (!data) return { error: 'The selected Operation was not found in Operations Master.', status: 400 }
  if (!isActiveOperationStatus(data.status)) {
    return { error: `Operation ${data.operation_code} is not Active and cannot be selected.`, status: 400 }
  }
  return { operation: { id: data.id, code: data.operation_code, name: data.operation_name } }
}

export async function resolveRoutingWorkCentre(
  service: any,
  workCentreId: string,
  operationCode: string,
): Promise<{ workCentre: { id: string; code: string } } | Failure> {
  const { data, error } = await service
    .from('work_centers')
    .select('id, wc_code, status, record_mode, allowed_operations')
    .eq('id', workCentreId)
    .maybeSingle()
  if (error) return { error: error.message, status: 500 }
  if (!data) return { error: 'The selected Work Centre was not found.', status: 400 }
  if (!isActiveWorkCentre(data)) {
    return { error: `Work Centre ${data.wc_code} is not Active and cannot be selected.`, status: 400 }
  }
  if (!workCentreAllowsOperation(data, operationCode)) {
    return {
      error: `Work Centre ${data.wc_code} does not allow operation ${operationCode}. Choose a mapped Work Centre or update its Allowed Operations in Work Centre Master.`,
      status: 400,
    }
  }
  return { workCentre: { id: data.id, code: data.wc_code } }
}
