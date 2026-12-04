import type { DeliveryNoteData } from './DeliveryNoteSheet'

function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Downloads a saved Delivery Note as an .xlsx file, laid out to mirror
 * the printed form: letterhead + Delivery Note No/Dated block, Bill To /
 * Delivery To, the line-items table with a computed TOTAL row, the
 * charges summary (Packing & Forwarding, Freight, CGST/SGST/IGST,
 * Transit Insurance, Rounded Off, Grand Total), and the signatory footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDeliveryNoteToExcel(data: DeliveryNoteData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VITHRAM INDIA', '', '', 'ORIGINAL'],
    ['', '', '', ''],
    ['DELIVERY NOTE', '', '', ''],
    ['Delivery Note No.', data.dn_number, 'Dated', data.dn_date],
    ['Despatched through', data.despatched_through, 'Required Date', data.required_date],
    ["Supplier's Ref", data.suppliers_ref, 'Other Reference(s)', data.other_reference],
    ['Despatch Document No.', data.despatch_doc_no, 'Dated', data.despatch_doc_date],
    ['Bill To', data.bill_to, 'Delivery To', data.delivery_to],
    ['', '', '', ''],
    ['Sr No', 'Product Particulars / Work Order / Item Code', 'Qty (Nos)', 'Unit Price (Rs)'],
  ]

  let totalQty = 0
  let totalAmount = 0
  data.rows.forEach((row, i) => {
    const qty = num(row.qty)
    const amount = qty * num(row.unit_price)
    totalQty += qty
    totalAmount += amount
    aoa.push([
      i + 1,
      `${row.product_particulars}${row.work_order ? ` | WO: ${row.work_order}` : ''}${row.item_code ? ` | Code: ${row.item_code}` : ''}`,
      `${qty} ${row.unit || 'Nos'}`,
      num(row.unit_price),
    ])
  })

  aoa.push(['TOTAL', '', `${totalQty} Nos`, totalAmount])
  aoa.push(['', '', '', ''])

  const packing = num(data.packing_forwarding)
  const freight = num(data.freight)
  const cgstAmount = totalAmount * (num(data.cgst_rate) / 100)
  const sgstAmount = totalAmount * (num(data.sgst_rate) / 100)
  const igstAmount = totalAmount * (num(data.igst_rate) / 100)
  const transitInsurance = num(data.transit_insurance)
  const roundedOff = num(data.rounded_off)
  const grandTotal = totalAmount + packing + freight + cgstAmount + sgstAmount + igstAmount + transitInsurance + roundedOff

  aoa.push([data.purpose_note || '', 'Packing & Forwarding', '', packing])
  aoa.push(['', 'Freight', '', freight])
  aoa.push(['', `CGST (${data.cgst_rate || 0}%)`, '', cgstAmount])
  aoa.push(['', `SGST (${data.sgst_rate || 0}%)`, '', sgstAmount])
  aoa.push(['', `IGST (${data.igst_rate || 0}%)`, '', igstAmount])
  aoa.push(['', 'Transit Insurance', '', transitInsurance])
  aoa.push(['', 'Rounded Off', '', roundedOff])
  aoa.push(['', 'Grand Total', '', grandTotal])
  aoa.push(['', '', '', ''])
  aoa.push(['Recd. in Good Condition', '', 'for VITHRAM INDIA', data.prepared_by])

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [{ wch: 22 }, { wch: 40 }, { wch: 16 }, { wch: 16 }]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Delivery Note')

  const safeTitle = (data.title || data.dn_number || 'delivery-note').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Delivery-Note-${safeTitle || 'report'}.xlsx`)
}
