'use client'

import { useCallback, useMemo } from 'react'
import useSWR from 'swr'
import type { SalesQuotationData, SalesQuotationRow } from './SalesQuotationSheet'
import type { LineItemOption, SalesQuotationLineItemControls } from './SalesQuotationLineItemControls'

const fetcher = (url: string) =>
  fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load'))))

const CLEARED_DETAILS: Partial<SalesQuotationRow> = {
  master_id: '',
  item_id: '',
  description: '',
  unit: '',
  rate: '',
  hsn_code: '',
  cgst_rate: '',
  sgst_rate: '',
  igst_rate: '',
}

/**
 * Wires the Product Master and Inventory Master into the quotation lines.
 * Picking a record copies its Item ID, Description, Unit, Rate, HSN/SAC and
 * default GST rates into the line (the user can still edit Description,
 * Rate, HSN/SAC and the tax rates afterwards — the master is never changed).
 */
export function useSalesQuotationLineItems(
  setForm: React.Dispatch<React.SetStateAction<SalesQuotationData>>,
): SalesQuotationLineItemControls {
  const products = useSWR<{ items: LineItemOption[] }>(
    '/api/sales-quotations/line-item-masters?type=product',
    fetcher,
    { revalidateOnFocus: false },
  )
  const components = useSWR<{ items: LineItemOption[] }>(
    '/api/sales-quotations/line-item-masters?type=component',
    fetcher,
    { revalidateOnFocus: false },
  )

  const productItems = useMemo(() => products.data?.items ?? [], [products.data])
  const componentItems = useMemo(() => components.data?.items ?? [], [components.data])

  // Changing the type discards the previous record and everything copied from
  // it; the user's Quantity, Delivery Date and Comments are kept.
  const onLineTypeChange = useCallback(
    (rowIndex: number, lineType: string) => {
      setForm((prev) => ({
        ...prev,
        rows: prev.rows.map((r, i) => (i !== rowIndex ? r : { ...r, ...CLEARED_DETAILS, line_type: lineType })),
      }))
    },
    [setForm],
  )

  const onMasterSelect = useCallback(
    (rowIndex: number, masterId: string) => {
      setForm((prev) => ({
        ...prev,
        rows: prev.rows.map((r, i) => {
          if (i !== rowIndex) return r
          const list = r.line_type === 'component' ? componentItems : productItems
          const option = list.find((o) => o.id === masterId)
          if (!option) return { ...r, ...CLEARED_DETAILS }
          return {
            ...r,
            master_id: option.id,
            item_id: option.item_id,
            description: option.description,
            unit: option.unit,
            rate: option.rate,
            hsn_code: option.hsn_code,
            cgst_rate: option.cgst_rate,
            sgst_rate: option.sgst_rate,
            igst_rate: option.igst_rate,
          }
        }),
      }))
    },
    [setForm, productItems, componentItems],
  )

  return {
    products: productItems,
    components: componentItems,
    loading: products.isLoading || components.isLoading,
    loadError: Boolean(products.error || components.error),
    onLineTypeChange,
    onMasterSelect,
  }
}
