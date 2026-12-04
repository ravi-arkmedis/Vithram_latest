import { createClient as createServiceClient } from '@supabase/supabase-js'

export function getBomServiceClient() {
  return createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export function isActiveStatus(status: unknown) {
  return String(status ?? '').trim().toLowerCase() === 'active'
}

/** Next numeric Rev No ("00", "01", ...) after the highest numeric one in `existing`. */
export function nextNumericRevNo(existing: Array<string | null | undefined>): string {
  let max = -1
  for (const r of existing) {
    const t = String(r ?? '').trim()
    if (/^\d+$/.test(t)) max = Math.max(max, parseInt(t, 10))
  }
  return String(max + 1).padStart(2, '0')
}

type UomRel = { name?: string; abbreviation?: string }
type InvRow = {
  id: string
  item_code: string
  item_name: string | null
  status: string | null
  moc_material_grade: string | null
  inventory_uoms: UomRel | UomRel[] | null
}

const INV_SELECT = 'id, item_code, item_name, status, moc_material_grade, inventory_uoms(name, abbreviation)'

/**
 * Validates BOM lines and re-fetches every Inventory-owned value (Item Code, Item Name,
 * Material/MOC, UOM) from the linked active Inventory Item. Typed replacements, unknown or
 * inactive Item Codes and a UOM that differs from the Inventory UOM are rejected.
 * Used by every BOM save path (manual, import, new revision, customized copy).
 */
export async function validateAndResolveBomRows(
  rows: Record<string, string>[],
): Promise<{ rows: Record<string, string>[] } | { error: string }> {
  if (rows.length === 0) return { error: 'Add at least one part row before saving.' }

  const seenPos = new Set<string>()
  for (const row of rows) {
    const pos = (row.pos_no ?? '').trim()
    if (!pos) return { error: 'Every part row needs a BOM Line No.' }
    if (seenPos.has(pos.toLowerCase())) {
      return { error: `Duplicate BOM Line No. "${pos}". BOM Line No. must be unique within the BOM.` }
    }
    seenPos.add(pos.toLowerCase())
    if (!(row.item_id ?? '').trim() && !(row.item_code ?? '').trim()) {
      return { error: `BOM Line No. "${pos}" needs an Inventory Item selected.` }
    }
    const qty = Number((row.qty ?? '').trim())
    if (!(row.qty ?? '').trim() || !Number.isFinite(qty) || qty <= 0) {
      return { error: `Quantity for BOM Line No. "${pos}" is required and must be greater than zero.` }
    }
  }

  const service = getBomServiceClient()
  const ids = Array.from(new Set(rows.map((r) => (r.item_id ?? '').trim()).filter(Boolean)))
  const codes = Array.from(
    new Set(rows.filter((r) => !(r.item_id ?? '').trim()).map((r) => (r.item_code ?? '').trim()).filter(Boolean)),
  )

  const byId = new Map<string, InvRow>()
  const byCode = new Map<string, InvRow>()
  if (ids.length > 0) {
    const { data, error } = await service.from('inventory_items').select(INV_SELECT).in('id', ids)
    if (error) return { error: `Could not verify Inventory Items: ${error.message}` }
    for (const it of (data ?? []) as unknown as InvRow[]) byId.set(it.id, it)
  }
  if (codes.length > 0) {
    const results = await Promise.all(
      codes.map((code) => service.from('inventory_items').select(INV_SELECT).ilike('item_code', escapeLike(code))),
    )
    for (const res of results) {
      if (res.error) return { error: `Could not verify Inventory Items: ${res.error.message}` }
      for (const it of (res.data ?? []) as unknown as InvRow[]) byCode.set(it.item_code.trim().toLowerCase(), it)
    }
  }

  const resolved: Record<string, string>[] = []
  const seenItems = new Map<string, string>()
  for (const row of rows) {
    const pos = row.pos_no.trim()
    const submittedCode = (row.item_code ?? '').trim()
    const itemId = (row.item_id ?? '').trim()
    const item = itemId ? byId.get(itemId) : byCode.get(submittedCode.toLowerCase())
    if (!item) {
      return {
        error: itemId
          ? `BOM Line No. "${pos}": the linked Inventory Item was not found.`
          : `BOM Line No. "${pos}": Item Code "${submittedCode}" was not found in Inventory Master.`,
      }
    }
    if (itemId && submittedCode && submittedCode.toLowerCase() !== item.item_code.trim().toLowerCase()) {
      return {
        error: `BOM Line No. "${pos}": Item Code "${submittedCode}" does not match the linked Inventory Item "${item.item_code}".`,
      }
    }
    if (!isActiveStatus(item.status)) {
      return { error: `BOM Line No. "${pos}": Inventory Item "${item.item_code}" is not Active.` }
    }
    const uomRel = Array.isArray(item.inventory_uoms) ? item.inventory_uoms[0] : item.inventory_uoms
    const masterUom = uomRel?.abbreviation || uomRel?.name || ''
    const submittedUom = (row.uom ?? '').trim()
    if (submittedUom && masterUom && submittedUom.toLowerCase() !== masterUom.trim().toLowerCase()) {
      return {
        error: `BOM Line No. "${pos}": UOM "${submittedUom}" does not match the Inventory UOM "${masterUom}" for Item Code "${item.item_code}".`,
      }
    }
    const previousLine = seenItems.get(item.id)
    if (previousLine !== undefined) {
      return { error: `Inventory Item "${item.item_code}" is repeated at BOM Line Nos. "${previousLine}" and "${pos}". Use one row per component with the full quantity per finished Product.` }
    }
    seenItems.set(item.id, pos)
    resolved.push({
      ...row,
      item_id: item.id,
      item_code: item.item_code,
      part_name: item.item_name ?? '',
      material: item.moc_material_grade ?? '',
      uom: masterUom || submittedUom,
    })
  }
  return { rows: resolved }
}

/** Fetches the Product Master record a BOM must be linked to. Its Product Code must be present. */
export async function resolveLinkedProduct(
  productId: unknown,
): Promise<{ product: { id: string; product_code: string; product_name: string } } | { error: string }> {
  const id = typeof productId === 'string' ? productId.trim() : ''
  if (!id) return { error: 'Select a Product from Product Master. A BOM must stay linked to its Product.' }
  const service = getBomServiceClient()
  const { data, error } = await service
    .from('product_master')
    .select('id, product_code, product_name')
    .eq('id', id)
    .maybeSingle()
  if (error) return { error: `Could not verify the Product: ${error.message}` }
  if (!data) return { error: 'The selected Product was not found in Product Master.' }
  const code = String(data.product_code ?? '').trim()
  const name = String(data.product_name ?? '').trim()
  if (!code) return { error: `Product "${name}" has no valid Product Code in Product Master, so a BOM cannot be saved for it.` }
  if (!name) return { error: 'The selected Product has no name in Product Master.' }
  return { product: { id: String(data.id), product_code: code, product_name: name } }
}

export async function nextRevNoForProduct(productId: string): Promise<string> {
  const service = getBomServiceClient()
  const { data } = await service.from('bom_master').select('rev_no').eq('product_id', productId)
  return nextNumericRevNo((data ?? []).map((r: { rev_no: string | null }) => r.rev_no))
}
