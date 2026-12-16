import React from 'react'
import type { OrderOrigin } from '@/lib/inventory/order-origin'

/** Purpose of the exact saved PO/WO source, never the owner of a stock reservation. */
export function OrderOriginLabel({origin, label}: {origin?:OrderOrigin|null; label?:string}) {
  const kind=origin?.source_type?.trim()
  if(!kind)return <span className="text-gray-400">—</span>
  return <div className="text-xs text-gray-700">
    {label&&<span className="text-gray-500">{label}: </span>}
    <span>{kind}</span>
    {origin?.stock_need_no&&<div className="font-medium">{origin.stock_need_no}</div>}
    {kind==='Customer Shortage'&&<div className="text-gray-500">
      {origin.oc_number??'—'} · Product Line {origin.product_line??'—'} · BOM Line {origin.bom_line_no??'—'}
    </div>}
  </div>
}
