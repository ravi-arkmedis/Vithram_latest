import { VITHRAM_BANK, VITHRAM_COMPANY } from '@/lib/constants/vithram-company'
import { LEGACY_GST_RATE, buildOcCalc, numberToIndianWords, type OcOrder } from './ocListHelpers'

const dateGb = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-GB') : '')

/**
 * Downloads one OC version as an .xlsx laid out like the printed Order Confirmation:
 * supplier / buyer / shipping blocks, OC details, line items with tax, and the amount summary.
 * `xlsx` is imported dynamically so it stays out of the initial bundle.
 */
export async function exportOcToExcel(order: OcOrder) {
  const { utils, writeFile } = await import('xlsx')
  const items = (order.line_items || []) as Record<string, any>[]
  const saved = buildOcCalc(order)
  const interstate = saved ? saved.interstate : (order.state || '').trim().toLowerCase() !== 'tamil nadu'
  const taxableTotal = items.reduce((s, li) => s + (Number(li.totalValue) || 0), 0)
  const legacyTax = taxableTotal * (LEGACY_GST_RATE / 100)
  const grandTotal = saved ? saved.grandTotal : taxableTotal + legacyTax
  const place = [order.state, order.pincode].filter(Boolean).join(' - ')

  const supplier = [
    VITHRAM_COMPANY.name,
    VITHRAM_COMPANY.address,
    'Contact Person: V Support Vithram',
    'Email: vsupport@vithram.com',
    `GSTIN: ${VITHRAM_COMPANY.gstin}`,
    'Contact No: 9788747541',
  ].join('\n')
  const buyer = [
    order.customer_name,
    order.billing_address,
    place,
    order.country,
    order.email && `Email: ${order.email}`,
    order.mobile_number && `Contact No: ${order.mobile_number}`,
    order.gst_number && `GSTIN: ${order.gst_number}`,
  ].filter(Boolean).join('\n')
  const shipping = [
    'Primary Delivery Address',
    order.shipping_address || order.billing_address,
    place,
    order.country,
    order.gst_number && `GSTIN: ${order.gst_number}`,
  ].filter(Boolean).join('\n')

  const aoa: (string | number)[][] = [
    ['Order Confirmation', '', '', '', '', '', '', order.order_number || ''],
    [],
    ['Supplier Details', '', '', 'Buyer Details', '', '', 'Shipping Details', ''],
    [supplier, '', '', buyer, '', '', shipping, ''],
    [],
    ['OC Details'],
    ['OC Number', order.order_number || '', '', 'OC Date', dateGb(order.created_at)],
    ['OC Amendment', order.oc_amendment_number ?? 0, '', 'Delivery/Dispatch Date', dateGb(order.required_delivery_date)],
    ['PO Number', order.customer_po_number || '', '', 'PO Date', dateGb(order.po_date)],
  ]
  if (order.quotation_number) {
    aoa.push(['Quotation Number', order.quotation_number, '', 'Quotation Date', dateGb(order.quotation_date)])
    aoa.push(['Quotation Amendment No', order.quotation_amendment || '0'])
  }
  aoa.push(['Payment Terms', order.payment_terms || '', '', 'No of Items', items.length])
  aoa.push([])
  aoa.push(['#', 'Item Code', 'Description', 'HSN/SAC', 'Quantity', 'UOM', 'Rate', 'Taxable Amount', `${interstate ? 'IGST' : 'CGST + SGST'} %`, 'Tax Amount', 'Total'])

  items.forEach((li, idx) => {
    const lr = saved?.lines[idx]
    const taxable = lr ? lr.taxableAfterDiscount : Number(li.totalValue) || 0
    const tax = lr ? lr.cgstAmount + lr.sgstAmount + lr.igstAmount : taxable * (LEGACY_GST_RATE / 100)
    const rateLabel = saved
      ? saved.interstate
        ? Number(li.igstRate) || 0
        : (Number(li.cgstRate) || 0) + (Number(li.sgstRate) || 0)
      : LEGACY_GST_RATE
    aoa.push([
      idx + 1,
      li.productCode || '',
      [li.description || li.productDescription || li.productName || '', li.comments && `Comments: ${li.comments}`]
        .filter(Boolean)
        .join('\n'),
      li.hsnCode || '',
      Number(li.quantity) || 0,
      li.uom || 'Nos',
      Number(li.rate) || 0,
      Number(taxable.toFixed(2)),
      rateLabel,
      Number(tax.toFixed(2)),
      Number((taxable + tax).toFixed(2)),
    ])
  })

  aoa.push([])
  if (saved) {
    aoa.push(['', '', '', '', '', '', '', 'Product/Component Subtotal', saved.subtotal])
    aoa.push(['', '', '', '', '', '', '', 'Discount', -saved.discountAmount])
    aoa.push(['', '', '', '', '', '', '', 'Taxable After Discount', saved.taxableAfterDiscount])
    aoa.push(['', '', '', '', '', '', '', 'Packing Charges', saved.packing.amount])
    aoa.push(['', '', '', '', '', '', '', 'Freight Charges', saved.freight.amount])
    aoa.push(['', '', '', '', '', '', '', 'Total Taxable Amount', saved.totalTaxable])
    if (saved.interstate) {
      aoa.push(['', '', '', '', '', '', '', 'IGST', saved.igstTotal])
    } else {
      aoa.push(['', '', '', '', '', '', '', 'CGST', saved.cgstTotal])
      aoa.push(['', '', '', '', '', '', '', 'SGST', saved.sgstTotal])
    }
    aoa.push(['', '', '', '', '', '', '', 'Total Before Round Off', saved.grandTotalBeforeRoundOff])
    aoa.push(['', '', '', '', '', '', '', 'Round-off Adjustment', saved.roundOffAdjustment])
    aoa.push(['', '', '', '', '', '', '', 'Grand Total', saved.grandTotal])
    aoa.push(['Amount in words', saved.words.total])
  } else {
    aoa.push(['', '', '', '', '', '', '', 'Total (before Tax)', taxableTotal])
    aoa.push(['', '', '', '', '', '', '', 'Total Tax', legacyTax])
    aoa.push(['', '', '', '', '', '', '', 'Grand Total', grandTotal])
    aoa.push(['Amount in words', numberToIndianWords(grandTotal)])
  }

  const comments = order.special_requirements || order.customer_specifications
  if (comments) {
    aoa.push([])
    aoa.push(['Comments', comments])
  }
  aoa.push([])
  aoa.push(['Terms And Conditions', 'This is a computer generated document'])
  aoa.push([])
  aoa.push(['Bank Details'])
  aoa.push(['Bank Name', VITHRAM_BANK.bank_name])
  aoa.push(['A/C Name', VITHRAM_BANK.ac_name])
  aoa.push(['A/C Number', VITHRAM_BANK.ac_number])
  aoa.push(['Branch', VITHRAM_BANK.branch])
  aoa.push(['IFSC', VITHRAM_BANK.ifsc_code])
  aoa.push(['MICR', VITHRAM_BANK.micr_code])
  aoa.push(['SWIFT Code', VITHRAM_BANK.swift_code])
  aoa.push([])
  aoa.push(['For Vithram India'])
  aoa.push(['Authorised Signatory'])

  const ws = utils.aoa_to_sheet(aoa)
  ws['!cols'] = [
    { wch: 24 }, { wch: 22 }, { wch: 44 }, { wch: 30 }, { wch: 12 }, { wch: 8 },
    { wch: 30 }, { wch: 26 }, { wch: 16 }, { wch: 14 }, { wch: 14 },
  ]
  const wb = utils.book_new()
  utils.book_append_sheet(wb, ws, 'Order Confirmation')
  writeFile(wb, `OC-${order.order_number || order.id}-Amd-${order.oc_amendment_number ?? 0}.xlsx`)
}
