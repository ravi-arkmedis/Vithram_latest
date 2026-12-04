'use client'

import React from 'react'
import { LINE_TYPE_LABELS, type LineType } from '@/lib/sales-quotation-calc'

/** A Product Master or Inventory Master record a quotation line can be built from. */
export interface LineItemOption {
  id: string
  item_id: string
  description: string
  unit: string
  rate: string
  hsn_code: string
  cgst_rate: string
  sgst_rate: string
  igst_rate: string
}

/**
 * Optional controls for the line-item picker. When omitted, the form and
 * sheet keep their previous free-text line behaviour (used by screens that
 * still handle older quotations).
 */
export interface SalesQuotationLineItemControls {
  products: LineItemOption[]
  components: LineItemOption[]
  loading: boolean
  loadError: boolean
  onLineTypeChange: (rowIndex: number, lineType: string) => void
  onMasterSelect: (rowIndex: number, masterId: string) => void
}

interface PickerRow {
  line_type?: string
  master_id?: string
  item_id: string
  description: string
}

export function LineTypeSelect({
  row,
  rowIndex,
  controls,
  className,
}: {
  row: PickerRow
  rowIndex: number
  controls: SalesQuotationLineItemControls
  className?: string
}) {
  return (
    <select
      value={row.line_type ?? ''}
      onChange={(e) => controls.onLineTypeChange(rowIndex, e.target.value)}
      className={className}
      aria-label={`Line ${rowIndex + 1} item type`}
    >
      <option value="">Select type...</option>
      {(Object.keys(LINE_TYPE_LABELS) as LineType[]).map((t) => (
        <option key={t} value={t}>
          {LINE_TYPE_LABELS[t]}
        </option>
      ))}
    </select>
  )
}

export function MasterItemSelect({
  row,
  rowIndex,
  controls,
  className,
}: {
  row: PickerRow
  rowIndex: number
  controls: SalesQuotationLineItemControls
  className?: string
}) {
  const lineType = row.line_type ?? ''
  const options =
    lineType === 'product' ? controls.products : lineType === 'component' ? controls.components : []
  const masterId = row.master_id ?? ''
  // A saved line may point at a record that is no longer listed (e.g. made
  // inactive since); keep it visible instead of silently blanking it.
  const missing = masterId !== '' && !options.some((o) => o.id === masterId)
  const noun = lineType === 'component' ? 'component' : 'product'

  return (
    <select
      value={masterId}
      disabled={lineType === '' || (controls.loading && options.length === 0)}
      onChange={(e) => controls.onMasterSelect(rowIndex, e.target.value)}
      className={className}
      aria-label={`Line ${rowIndex + 1} ${noun}`}
    >
      <option value="">
        {lineType === ''
          ? 'Select a type first'
          : controls.loading
            ? 'Loading...'
            : `Select ${noun}...`}
      </option>
      {missing && (
        <option value={masterId}>
          {[row.item_id, row.description].filter(Boolean).join(' - ') || 'Saved selection'}
        </option>
      )}
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {[o.item_id, o.description].filter(Boolean).join(' - ')}
        </option>
      ))}
    </select>
  )
}
