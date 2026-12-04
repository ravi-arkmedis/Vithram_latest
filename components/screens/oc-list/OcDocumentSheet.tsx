'use client'

import { VITHRAM_BANK } from '@/lib/constants/vithram-company'
import { LEGACY_GST_RATE, buildOcCalc, numberToIndianWords, type OcOrder } from './ocListHelpers'

const fmt = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dateGb = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-GB') : '')

/** Read-only Order Confirmation document, laid out like the OC preview on the Orders screen. */
export function OcDocumentSheet({ order }: { order: OcOrder }) {
  const items = (order.line_items || []) as Record<string, any>[]
  const saved = buildOcCalc(order)
  const interstate = saved ? saved.interstate : (order.state || '').trim().toLowerCase() !== 'tamil nadu'
  const taxableTotal = items.reduce((s, li) => s + (li.totalValue || 0), 0)
  const taxAmount = saved ? saved.totalTax : taxableTotal * (LEGACY_GST_RATE / 100)
  const grandTotal = saved ? saved.grandTotal : taxableTotal + taxAmount
  const cgstAmount = saved ? saved.cgstTotal : interstate ? 0 : taxAmount / 2
  const sgstAmount = saved ? saved.sgstTotal : interstate ? 0 : taxAmount / 2
  const igstAmount = saved ? saved.igstTotal : interstate ? taxAmount : 0
  const place = [order.state, order.pincode].filter(Boolean).join(' - ')

  return (
    <div className="border border-slate-300 text-slate-900 text-sm bg-white">
      <div className="bg-slate-100 border-b border-slate-300 px-4 py-2 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-700">ORDER CONFIRMATION DETAILS</span>
        <span className="text-xs font-semibold text-slate-500">Main Stock Store</span>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-slate-900">Order Confirmation</h2>
          <img src="/images/vithram-logo.png" alt="Vithram" className="h-10 w-auto object-contain" crossOrigin="anonymous" />
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-3">
          <div>
            <p className="font-bold text-slate-900">Name and Address of Supplier</p>
            <p className="font-semibold">Vithram India</p>
            <p>338/3, Venkateshwara Industrial Estate,</p>
            <p>PKD Nagar, Peelamedu</p>
            <p>Coimbatore (Tamil Nadu - 33)</p>
            <p>India - 641004</p>
            <p>Contact Person: V Support Vithram</p>
            <p>Email: vsupport@vithram.com</p>
            <p>GSTIN: 33AALFV2868E1ZZ</p>
            <p>Contact No: 9788747541</p>
          </div>
          <div>
            <p className="font-bold text-slate-900">Name and Address of Buyer</p>
            <p className="font-semibold">{order.customer_name || ''}</p>
            <p className="whitespace-pre-line">{order.billing_address || ''}</p>
            <p>{place}</p>
            <p>{order.country || ''}</p>
            <p>Email: {order.email || ''}</p>
            <p>Contact No: {order.mobile_number || ''}</p>
            <p>GSTIN: {order.gst_number || ''}</p>
          </div>
          <div>
            <p className="font-bold text-slate-900">Shipping Details</p>
            <p className="font-semibold">Primary Delivery Address</p>
            <p className="whitespace-pre-line">{order.shipping_address || order.billing_address || ''}</p>
            <p>{place}</p>
            <p>{order.country || ''}</p>
            <p>GSTIN: {order.gst_number || ''}</p>
          </div>
        </div>

        <div className="border border-slate-300">
          <div className="bg-slate-200 text-center font-bold py-1.5">OC Details</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 p-3">
            {[
              ['OC Number', order.order_number],
              ['OC Date', dateGb(order.created_at)],
              ['Delivery/Dispatch Date', dateGb(order.required_delivery_date)],
              ['OC Amendment', order.oc_amendment_number ?? 0],
              ['PO Number', order.customer_po_number || ''],
              ['PO Date', dateGb(order.po_date)],
              ...(order.quotation_number
                ? [
                    ['Quotation Number', order.quotation_number],
                    ['Quotation Amendment No', order.quotation_amendment || '0'],
                    ['Quotation Date', dateGb(order.quotation_date)],
                  ]
                : []),
              ['No of Items', items.length],
              ['OC Amount', `₹${fmt(grandTotal)}`],
              ['Payment Terms', order.payment_terms || ''],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex justify-between gap-2">
                <span className="text-slate-500">{label}</span>
                <span className="font-semibold text-right">{value}</span>
              </div>
            ))}
          </div>
        </div>

        <table className="w-full border border-slate-300 text-xs">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-300 px-2 py-1.5 w-8">#</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Description</th>
              <th className="border border-slate-300 px-2 py-1.5">HSN/SAC Code</th>
              <th className="border border-slate-300 px-2 py-1.5">Quantity</th>
              <th className="border border-slate-300 px-2 py-1.5">Rate</th>
              <th className="border border-slate-300 px-2 py-1.5">Taxable Amount</th>
              <th className="border border-slate-300 px-2 py-1.5">{interstate ? 'IGST' : 'CGST + SGST'}</th>
              <th className="border border-slate-300 px-2 py-1.5">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((li, idx) => {
              const lr = saved?.lines[idx]
              const taxable = lr ? lr.taxableAfterDiscount : li.totalValue || 0
              const lineTax = lr ? lr.cgstAmount + lr.sgstAmount + lr.igstAmount : taxable * (LEGACY_GST_RATE / 100)
              const rateLabel = saved
                ? saved.interstate
                  ? Number(li.igstRate) || 0
                  : (Number(li.cgstRate) || 0) + (Number(li.sgstRate) || 0)
                : LEGACY_GST_RATE
              return (
                <tr key={idx}>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-slate-200 px-2 py-1.5">
                    {li.productCode && <p className="font-semibold">{li.productCode}</p>}
                    <p>{li.description || li.productDescription || li.productName || ''}</p>
                    {li.comments && <p className="text-slate-500 italic">Comments: {li.comments}</p>}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{li.hsnCode || ''}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{li.quantity} {li.uom || 'Nos'}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">₹{fmt(li.rate || 0)}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">₹{fmt(taxable)}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">{rateLabel}% · ₹{fmt(lineTax)}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-semibold">₹{fmt(taxable + lineTax)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <div className="grid grid-cols-2 gap-6">
          <div className="text-xs space-y-2">
            <div>
              <p className="text-slate-500">OC Amount</p>
              <p className="font-semibold">{saved ? saved.words.total : numberToIndianWords(grandTotal)}</p>
            </div>
            <div>
              <p className="text-slate-500">{interstate ? 'IGST' : 'CGST + SGST'}</p>
              <p className="font-semibold">{numberToIndianWords(taxAmount)}</p>
            </div>
          </div>
          {saved ? (
            <div className="text-xs space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">Product/Component Subtotal</span><span className="font-semibold">₹{fmt(saved.subtotal)}</span></div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Discount
                  {order.discount_type === 'percentage' && order.discount_value != null ? ` (${Number(order.discount_value)}%)` : ''}
                  {order.discount_type === 'fixed' ? ' (Fixed Amount)' : ''}
                </span>
                <span className="font-semibold">-₹{fmt(saved.discountAmount)}</span>
              </div>
              <div className="flex justify-between"><span className="text-slate-500">Taxable After Discount</span><span className="font-semibold">₹{fmt(saved.taxableAfterDiscount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Packing Charges</span><span className="font-semibold">₹{fmt(saved.packing.amount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Freight Charges</span><span className="font-semibold">₹{fmt(saved.freight.amount)}</span></div>
              <div className="flex justify-between border-t border-slate-300 pt-1"><span className="text-slate-500">Total Taxable Amount</span><span className="font-semibold">₹{fmt(saved.totalTaxable)}</span></div>
              {saved.interstate ? (
                <>
                  <div className="flex justify-between"><span className="text-slate-500">IGST</span><span className="font-semibold">₹{fmt(saved.igstTotal)}</span></div>
                  <p className="text-slate-500">{saved.words.igst}</p>
                </>
              ) : (
                <>
                  <div className="flex justify-between"><span className="text-slate-500">CGST</span><span className="font-semibold">₹{fmt(saved.cgstTotal)}</span></div>
                  <p className="text-slate-500">{saved.words.cgst}</p>
                  <div className="flex justify-between"><span className="text-slate-500">SGST</span><span className="font-semibold">₹{fmt(saved.sgstTotal)}</span></div>
                  <p className="text-slate-500">{saved.words.sgst}</p>
                </>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-1"><span className="text-slate-500">Total Before Round Off</span><span className="font-semibold">₹{fmt(saved.grandTotalBeforeRoundOff)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Round-off Adjustment</span><span className="font-semibold">{saved.roundOffAdjustment < 0 ? '-' : saved.roundOffAdjustment > 0 ? '+' : ''}₹{fmt(Math.abs(saved.roundOffAdjustment))}</span></div>
              <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-1"><span>Grand Total</span><span>₹{fmt(saved.grandTotal)}</span></div>
            </div>
          ) : (
            <div>
              <table className="w-full text-xs border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-1">CGST</th>
                    <th className="border border-slate-300 px-2 py-1">SGST</th>
                    <th className="border border-slate-300 px-2 py-1">IGST</th>
                    <th className="border border-slate-300 px-2 py-1">Cess</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-200 px-2 py-1 text-center">₹{fmt(cgstAmount)}</td>
                    <td className="border border-slate-200 px-2 py-1 text-center">₹{fmt(sgstAmount)}</td>
                    <td className="border border-slate-200 px-2 py-1 text-center">₹{fmt(igstAmount)}</td>
                    <td className="border border-slate-200 px-2 py-1 text-center">₹0.00</td>
                  </tr>
                </tbody>
              </table>
              <div className="text-xs mt-2 space-y-1">
                <div className="flex justify-between"><span className="text-slate-500">Total (before Tax)</span><span className="font-semibold">₹{fmt(taxableTotal)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Total Tax</span><span className="font-semibold">₹{fmt(taxAmount)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Total (after tax)</span><span className="font-semibold">₹{fmt(grandTotal)}</span></div>
                <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-1"><span>Grand Total</span><span>₹{fmt(grandTotal)}</span></div>
              </div>
            </div>
          )}
        </div>

        {(order.special_requirements || order.customer_specifications) && (
          <div>
            <p className="text-xs font-bold text-slate-700">Comments:</p>
            <p className="text-xs">{order.special_requirements || order.customer_specifications}</p>
          </div>
        )}

        <div>
          <p className="text-xs font-bold text-slate-700">Payment Terms:</p>
          <p className="text-xs">{order.payment_terms || ''}</p>
          {order.credit_days != null && <p className="text-xs">Credit Days: {order.credit_days}</p>}
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700">Terms And Conditions:</p>
          <p className="text-xs">This is a computer generated document</p>
        </div>

        <div className="grid grid-cols-2 gap-6 border-t border-slate-200 pt-3">
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-slate-700 mb-1">Bank Details:</p>
            <p>Bank Name: {VITHRAM_BANK.bank_name}</p>
            <p>A/C Name: {VITHRAM_BANK.ac_name}</p>
            <p>A/C Number: {VITHRAM_BANK.ac_number}</p>
            <p>Branch: {VITHRAM_BANK.branch}</p>
            <p>IFSC: {VITHRAM_BANK.ifsc_code}</p>
            <p>MICR: {VITHRAM_BANK.micr_code}</p>
            <p>SWIFT Code: {VITHRAM_BANK.swift_code}</p>
          </div>
          <div className="text-xs text-right space-y-1">
            <p className="font-semibold">For Vithram India</p>
            <img src="/images/vithram-stamp.png" alt="Vithram India company stamp" className="h-16 w-16 object-contain ml-auto" crossOrigin="anonymous" />
            <p>Authorised Signatory</p>
          </div>
        </div>
      </div>
    </div>
  )
}
