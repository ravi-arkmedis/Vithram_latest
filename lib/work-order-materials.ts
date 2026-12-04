// Shared rules for the Work Order Raw Materials plan (Section 8). Used by the form (early
// feedback) and by the API (authoritative) so the two can never drift apart.
//
// The plan is only an instruction: it never reserves, allocates or moves stock.
import { getUomDecimals, validateQuantity } from '@/lib/inventory/stock-rules'

export const MATERIAL_SETUP_HINT =
  'Raw Materials need database script 160_work_order_raw_materials.sql to be run first.'

export const isRawMaterialType = (name: unknown) =>
  String(name ?? '').trim().toLowerCase() === 'raw material'

// What is saved on the Work Order for each row. Planned Qty is a whole-WO quantity in the
// material's own UOM. Available Stock is deliberately NOT stored: it is always read live.
export interface WoMaterialRow {
  inventory_item_id: string | null
  item_code: string | null
  item_name: string | null
  uom: string | null
  planned_qty: number | null
}

export interface MaterialInputRow {
  inventory_item_id?: string | null
  planned_qty?: string | number | null
}

export interface MaterialItemInfo {
  item_code: string
  item_name: string
  uom_abbr?: string | null
  uom_name?: string | null
  item_type_name?: string | null
}

export type MaterialCheck = { ok: true; rows: WoMaterialRow[] } | { ok: false; error: string }

const fail = (error: string): MaterialCheck => ({ ok: false, error })

export function validateMaterialRows(
  input: MaterialInputRow[],
  lookup: (itemId: string) => MaterialItemInfo | undefined,
  release: boolean,
): MaterialCheck {
  if (release && input.length === 0) {
    return fail('Raw Materials: add at least one raw material row before releasing the work order.')
  }

  const rows: WoMaterialRow[] = []
  const firstRowOf = new Map<string, number>()

  for (let i = 0; i < input.length; i++) {
    const n = i + 1
    const id = String(input[i].inventory_item_id ?? '').trim()
    const rawQty = input[i].planned_qty
    const blankQty = rawQty === null || rawQty === undefined || String(rawQty).trim() === ''

    if (!id) {
      if (release) return fail(`Raw Materials row ${n}: select a Raw Material Item.`)
      // Incomplete Draft row. Any quantity already typed must still be a valid number.
      let qty: number | null = null
      if (!blankQty) {
        const check = validateQuantity(rawQty, getUomDecimals(null, null), 'Planned Qty')
        if (!check.ok) return fail(`Raw Materials row ${n}: ${check.error}`)
        qty = check.value
      }
      rows.push({ inventory_item_id: null, item_code: null, item_name: null, uom: null, planned_qty: qty })
      continue
    }

    const info = lookup(id)
    if (!info) return fail(`Raw Materials row ${n}: the selected Item was not found in Inventory.`)
    if (!isRawMaterialType(info.item_type_name)) {
      return fail(
        `Raw Materials row ${n}: ${info.item_code} is not a Raw Material Item. Only Items whose Item Type is Raw Material can be planned.`,
      )
    }
    const earlier = firstRowOf.get(id)
    if (earlier !== undefined) {
      return fail(`Raw Materials row ${n}: ${info.item_code} is already on row ${earlier}. Only one row per Item is allowed.`)
    }
    firstRowOf.set(id, n)

    let qty: number | null = null
    if (blankQty) {
      if (release) return fail(`Raw Materials row ${n} (${info.item_code}): Planned Qty is required.`)
    } else {
      const decimals = getUomDecimals(info.uom_abbr, info.uom_name)
      const check = validateQuantity(rawQty, decimals, 'Planned Qty', info.uom_abbr ?? info.uom_name)
      if (!check.ok) return fail(`Raw Materials row ${n} (${info.item_code}): ${check.error}`)
      if (release && !(check.value > 0)) {
        return fail(`Raw Materials row ${n} (${info.item_code}): Planned Qty must be greater than zero.`)
      }
      qty = check.value
    }

    rows.push({
      inventory_item_id: id,
      item_code: info.item_code,
      item_name: info.item_name,
      uom: info.uom_abbr ?? info.uom_name ?? null,
      planned_qty: qty,
    })
  }

  return { ok: true, rows }
}

export function normalizeSavedRows(value: unknown): WoMaterialRow[] {
  if (!Array.isArray(value)) return []
  return value.map((r: any) => ({
    inventory_item_id: r?.inventory_item_id ? String(r.inventory_item_id) : null,
    item_code: r?.item_code ?? null,
    item_name: r?.item_name ?? null,
    uom: r?.uom ?? null,
    planned_qty: r?.planned_qty === null || r?.planned_qty === undefined ? null : Number(r.planned_qty),
  }))
}

// One line for the amendment History evidence (previous / new).
export function summarizeMaterialRows(rows: WoMaterialRow[]): string {
  if (rows.length === 0) return '—'
  return rows
    .map(r => `${r.item_code ?? '(no item)'} \u00d7 ${r.planned_qty ?? '—'}${r.uom ? ` ${r.uom}` : ''}`)
    .join('; ')
}

// Server side: resolves the Items from Inventory (never trusting names sent by the client)
// and applies the same validation. When the client sent no list, a Draft keeps what is saved;
// a Release validates the saved list.
export async function prepareWoMaterials(
  service: any,
  raw: unknown,
  release: boolean,
  existingRows: unknown,
): Promise<{ provided: boolean; rows: WoMaterialRow[] } | { error: string; status: number }> {
  const provided = Array.isArray(raw)
  if (!provided && !release) return { provided: false, rows: [] }

  const input: MaterialInputRow[] = provided
    ? (raw as any[]).map(r => ({ inventory_item_id: r?.inventory_item_id ?? null, planned_qty: r?.planned_qty ?? null }))
    : normalizeSavedRows(existingRows).map(r => ({ inventory_item_id: r.inventory_item_id, planned_qty: r.planned_qty }))

  const ids = Array.from(new Set(input.map(r => String(r.inventory_item_id ?? '').trim()).filter(Boolean)))
  const infoById = new Map<string, MaterialItemInfo>()
  if (ids.length > 0) {
    const { data, error } = await service
      .from('inventory_items')
      .select('id, item_code, item_name, inventory_item_types ( name ), inventory_uoms ( name, abbreviation )')
      .in('id', ids)
    if (error) return { error: error.message, status: 500 }
    for (const it of (data ?? []) as any[]) {
      const type = Array.isArray(it.inventory_item_types) ? it.inventory_item_types[0] : it.inventory_item_types
      const uom = Array.isArray(it.inventory_uoms) ? it.inventory_uoms[0] : it.inventory_uoms
      infoById.set(it.id, {
        item_code: it.item_code,
        item_name: it.item_name,
        item_type_name: type?.name ?? null,
        uom_abbr: uom?.abbreviation ?? null,
        uom_name: uom?.name ?? null,
      })
    }
  }

  const result = validateMaterialRows(input, id => infoById.get(id), release)
  if (!result.ok) return { error: result.error, status: 400 }
  return { provided, rows: result.rows }
}

// ── Form-side row model ───────────────────────────────────────────────────────
export interface MaterialUiRow {
  key: string
  inventory_item_id: string | null
  item_code: string | null
  item_name: string | null
  uom: string | null
  qtyText: string
}

let rowCounter = 0
export const newMaterialRowKey = () => `mat-${Date.now().toString(36)}-${rowCounter++}`

export const newMaterialRow = (): MaterialUiRow => ({
  key: newMaterialRowKey(),
  inventory_item_id: null,
  item_code: null,
  item_name: null,
  uom: null,
  qtyText: '',
})

export function toUiRows(saved: unknown): MaterialUiRow[] {
  return normalizeSavedRows(saved).map(r => ({
    key: newMaterialRowKey(),
    inventory_item_id: r.inventory_item_id,
    item_code: r.item_code,
    item_name: r.item_name,
    uom: r.uom,
    qtyText: r.planned_qty === null || !Number.isFinite(r.planned_qty) ? '' : String(r.planned_qty),
  }))
}

export function toPayloadRows(rows: MaterialUiRow[]): MaterialInputRow[] {
  return rows.map(r => ({
    inventory_item_id: r.inventory_item_id,
    planned_qty: r.qtyText.trim() === '' ? null : r.qtyText.trim(),
  }))
}
