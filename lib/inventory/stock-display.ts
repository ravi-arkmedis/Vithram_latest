import { roundStock } from '@/lib/inventory/stock-rules'

// One shared, read-only calculation of the three stock quantities shown on the Inventory list
// and the Item Detail Stock Levels section:
//   Available Stock = Current Stock - Reserved Stock
// Both inputs come from the same Item's stock record, so they share one UOM and stock scope.
// Available Stock is never stored or entered separately.
//
// A quantity that is missing or invalid is returned as null. Callers must show null as
// "unavailable" - never as zero, and never by substituting Current Stock for Available Stock.

export interface StockDisplay {
  available: number | null
  reserved: number | null
  current: number | null
}

function toFiniteOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function computeStockDisplay(row: {
  current_stock?: unknown
  reserved_stock?: unknown
}): StockDisplay {
  const currentRaw = toFiniteOrNull(row.current_stock)
  const reservedRaw = toFiniteOrNull(row.reserved_stock)

  const current = currentRaw === null ? null : roundStock(currentRaw)
  const reserved = reservedRaw === null || reservedRaw < 0 ? null : roundStock(reservedRaw)

  // A reservation larger than the stock on hand is an invalid state: Available Stock is
  // reported as unavailable instead of being clamped to zero.
  const available =
    current === null || reserved === null || reserved > current
      ? null
      : roundStock(current - reserved)

  return { available, reserved, current }
}
