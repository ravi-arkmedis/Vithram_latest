export const GRN_DESTINATIONS = ['Stores', 'Assembly', 'Direct to WO'] as const

export interface GrnLineQtyFields {
  qc_required: boolean | null
  inspection_status?: string | null
  received_qty?: number | string | null
  accepted_qty?: number | string | null
  stock_received_qty?: number | string | null
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Quantity of one GRN Item line that is ready to be added to inventory.
 * Mirrors public.grn_line_ready_qty() (scripts/121, updated by scripts/154_grn_ready_qty_partial_qc.sql).
 *   QC Required = No      -> Received Qty
 *   QC Required = Yes     -> saved cumulative Accepted Qty (0 until QC saves a result), so a
 *                            partly inspected line already counts its cleared quantity
 *   QC Required not set   -> 0 (never assumed to be No)
 * minus whatever was already added to inventory.
 */
export function lineReadyQty(l: GrnLineQtyFields): number {
  let base = 0
  if (l.qc_required === false) base = num(l.received_qty)
  else if (l.qc_required === true) base = num(l.accepted_qty)
  return Math.max(0, Number((base - num(l.stock_received_qty)).toFixed(3)))
}

export function qcResultRecorded(l: { qc_required: boolean | null; inspection_status?: string | null }): boolean {
  return l.qc_required === true && (l.inspection_status ?? 'Pending') !== 'Pending'
}
