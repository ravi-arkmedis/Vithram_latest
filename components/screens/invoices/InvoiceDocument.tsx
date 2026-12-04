import { forwardRef } from 'react'
import { formatDate, freightResponsibilityLabel, money, transitInsuranceLabel } from './shared'

type Row = Record<string, any>

function Pair({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-slate-500">{label}</span>
      <span className="font-semibold text-right">{value || ''}</span>
    </div>
  )
}

/**
 * Printable Invoice, built only from the saved values of the selected Invoice version.
 * Used for both the on-screen preview and the PDF download.
 */
export const InvoiceDocument = forwardRef<HTMLDivElement, { invoice: Row }>(function InvoiceDocument({ invoice }, ref) {
  const snap: Row = invoice.oc_snapshot ?? {}
  const amounts: Row = invoice.amounts ?? {}
  const details: Row = invoice.invoice_details ?? {}
  const lines: Row[] = Array.isArray(invoice.lines) ? invoice.lines : []
  const currency: string | null = invoice.currency
  const interstate = !!amounts.interstate
  const advanceApplied = Number(amounts.advanceApplied ?? 0)
  const stateLine = [snap.state, snap.pincode].filter(Boolean).join(' - ')
  const ewayLabel = [details.eWayBillNumber, details.eWayBillDate ? formatDate(details.eWayBillDate) : '']
    .filter(Boolean)
    .join(' / ')
  const adjustment = Number(amounts.roundOffAdjustment ?? 0)
  const beforeRoundOff = amounts.grandTotalBeforeRoundOff ?? Number(invoice.grand_total ?? 0) - adjustment
  const signedAdjustment = `${adjustment > 0 ? '+' : adjustment < 0 ? '-' : ''}${money(Math.abs(adjustment), currency)}`
  const chargeTax = (prefix: 'packing' | 'freight') => {
    const tax =
      Number(amounts[`${prefix}CgstAmount`] ?? 0) + Number(amounts[`${prefix}SgstAmount`] ?? 0) + Number(amounts[`${prefix}IgstAmount`] ?? 0)
    const rate = interstate
      ? Number(amounts[`${prefix}IgstRate`] ?? 0)
      : Number(amounts[`${prefix}CgstRate`] ?? 0) + Number(amounts[`${prefix}SgstRate`] ?? 0)
    return { tax, rate }
  }
  const packingTax = chargeTax('packing')
  const freightTax = chargeTax('freight')

  return (
    <div ref={ref} data-print-area className="border border-slate-300 text-slate-900 text-sm bg-white">
      <div className="bg-slate-100 border-b border-slate-300 px-4 py-2 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-700">INVOICE DETAILS</span>
        <span className="text-xs font-semibold text-slate-500">Main Stock Store</span>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-slate-900">Invoice</h2>
          <img src="/images/vithram-logo.png" alt="Vithram" className="h-10 w-auto object-contain" crossOrigin="anonymous" />
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-3">
          <div>
            <p className="font-bold text-slate-900">Invoice From</p>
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
            <p className="font-bold text-slate-900">Invoice To</p>
            <p className="font-semibold">{snap.customer_name ?? invoice.customer_name ?? ''}</p>
            <p className="whitespace-pre-line">{snap.billing_address || ''}</p>
            {stateLine && <p>{stateLine}</p>}
            {snap.country && <p>{snap.country}</p>}
            {snap.email && <p>Email: {snap.email}</p>}
            {snap.mobile_number && <p>Contact No: {snap.mobile_number}</p>}
            <p>GSTIN: {snap.gst_number || ''}</p>
            {snap.pan_number && <p>PAN: {snap.pan_number}</p>}
          </div>
          <div>
            <p className="font-bold text-slate-900">Shipped To</p>
            <p className="whitespace-pre-line">{snap.shipping_address || snap.billing_address || ''}</p>
            {stateLine && <p>{stateLine}</p>}
            {snap.country && <p>{snap.country}</p>}
            <p>GSTIN: {snap.gst_number || ''}</p>
          </div>
        </div>

        <div className="border border-slate-300">
          <div className="bg-slate-200 text-center font-bold py-1.5">Invoice Details</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 p-3">
            <Pair label="Invoice Number" value={invoice.invoice_number} />
            <Pair label="Invoice Date" value={formatDate(invoice.invoice_date)} />
            <Pair label="Invoice Amendment" value={String(invoice.amendment_number ?? 0)} />
            <Pair label="OC Number" value={invoice.oc_number} />
            <Pair label="OC Date" value={snap.oc_date ? formatDate(snap.oc_date) : ''} />
            <Pair label="PO Number" value={snap.customer_po_number} />
            <Pair label="PO Date" value={snap.po_date ? formatDate(snap.po_date) : ''} />
            <Pair label="No of Items" value={String(lines.length)} />
            <Pair label="Payment Terms" value={snap.payment_terms} />
            <Pair label="Invoice Amount" value={money(invoice.grand_total, currency)} />
            <Pair label="Transporter Name" value={details.transporterName} />
            <Pair label="Transit Insurance" value={transitInsuranceLabel(details.transitInsurance)} />
            <Pair label="Transporter GSTIN" value={details.transporterGstin} />
            <Pair label="Vehicle Number" value={details.vehicleNumber} />
            <Pair label="E Way Bill No/Date" value={ewayLabel} />
            <Pair label="No of Boxes" value={details.noOfBoxes} />
            <Pair label="Gross Weight" value={String(details.grossWeight ?? '').trim() ? `${details.grossWeight} kg` : ''} />
            <Pair label="Payment Date" value={details.paymentDate ? formatDate(details.paymentDate) : ''} />
          </div>
          <div className="border-t border-slate-300 px-3 py-2 text-xs">
            <p className="font-bold text-slate-700 mb-1">Logistic Details</p>
            <div className="grid grid-cols-3 gap-x-6">
              <Pair label="Freight Responsibility" value={freightResponsibilityLabel(details.freightResponsibility)} />
              <Pair label="Dispatch Location" value={details.dispatchLocation} />
              <Pair label="Transport Mode" value={details.transportMode} />
            </div>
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
            {lines.map((l, i) => {
              const gst = (l.cgstAmount ?? 0) + (l.sgstAmount ?? 0) + (l.igstAmount ?? 0)
              const rateLabel = interstate ? Number(l.igstRate) || 0 : (Number(l.cgstRate) || 0) + (Number(l.sgstRate) || 0)
              return (
                <tr key={`${l.ocLineIndex}-${i}`}>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{i + 1}</td>
                  <td className="border border-slate-200 px-2 py-1.5">
                    {l.productCode && <p className="font-semibold">{l.productCode}</p>}
                    <p>{l.description || ''}</p>
                    {Array.isArray(l.serialNumbers) && l.serialNumbers.length > 0 && (
                      <p className="text-slate-700">Pump Sr No: {l.serialNumbers.join(', ')}</p>
                    )}
                    {l.comments && <p className="text-slate-500 italic">Comments: {l.comments}</p>}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{l.hsnCode || ''}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">
                    {l.quantity} {l.uom || 'Nos'}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">{money(l.rate, currency)}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">{money(l.taxableAfterDiscount, currency)}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">
                    {rateLabel}% · {money(gst, currency)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-semibold">{money(l.lineTotal, currency)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <div className="grid grid-cols-2 gap-6">
          <div className="text-xs space-y-2">
            <div>
              <p className="text-slate-500">Invoice Amount</p>
              <p className="font-semibold">
                {typeof amounts.words === 'string' ? amounts.words : (amounts.words?.total ?? '')}
              </p>
            </div>
          </div>
          <div className="text-xs space-y-1">
            <div className="flex justify-between"><span className="text-slate-500">Product/Component Subtotal</span><span className="font-semibold">{money(amounts.subtotal, currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Discount</span><span className="font-semibold">-{money(amounts.discountAmount, currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Packing Charges</span><span className="font-semibold">{money(amounts.packingAmount, currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Freight Charges</span><span className="font-semibold">{money(amounts.freightAmount, currency)}</span></div>
            <div className="flex justify-between border-t border-slate-300 pt-1"><span className="text-slate-500">Total Taxable Amount</span><span className="font-semibold">{money(amounts.totalTaxable, currency)}</span></div>
            {interstate ? (
              <div className="flex justify-between"><span className="text-slate-500">IGST</span><span className="font-semibold">{money(amounts.igstTotal, currency)}</span></div>
            ) : (
              <>
                <div className="flex justify-between"><span className="text-slate-500">CGST</span><span className="font-semibold">{money(amounts.cgstTotal, currency)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">SGST</span><span className="font-semibold">{money(amounts.sgstTotal, currency)}</span></div>
              </>
            )}
            {packingTax.tax > 0 && (
              <div className="flex justify-between"><span className="text-slate-500">Packing Charges Tax ({packingTax.rate}%)</span><span className="font-semibold">{money(packingTax.tax, currency)}</span></div>
            )}
            {freightTax.tax > 0 && (
              <div className="flex justify-between"><span className="text-slate-500">Freight Charges Tax ({freightTax.rate}%)</span><span className="font-semibold">{money(freightTax.tax, currency)}</span></div>
            )}
            <div className="flex justify-between border-t border-slate-300 pt-1"><span className="text-slate-500">Grand Total Before Round Off</span><span className="font-semibold">{money(beforeRoundOff, currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Round-off Adjustment</span><span className="font-semibold">{signedAdjustment}</span></div>
            <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-1"><span>Grand Total</span><span>{money(invoice.grand_total, currency)}</span></div>
            {(advanceApplied > 0 || amounts.amountPayable != null) && (
              <>
                <div className="flex justify-between"><span className="text-slate-500">Advance Paid</span><span className="font-semibold">-{money(advanceApplied, currency)}</span></div>
                <div className="flex justify-between text-sm font-bold"><span>Amount Payable</span><span>{money(amounts.amountPayable ?? Number(invoice.grand_total ?? 0) - advanceApplied, currency)}</span></div>
              </>
            )}
          </div>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700">Payment Terms:</p>
          <p className="text-xs">{snap.payment_terms || ''}</p>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700">Terms And Conditions:</p>
          <p className="text-xs">This is a computer generated document</p>
        </div>

        <div className="grid grid-cols-2 gap-6 border-t border-slate-200 pt-3">
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-slate-700 mb-1">Bank Details:</p>
            <p>Bank Name: Axis Bank</p>
            <p>A/C Name: Current Account</p>
            <p>A/C Number: 918020081490507</p>
            <p>Branch: Peelamedu Branch</p>
            <p>IFSC: UTIB0001748</p>
            <p>MICR: 641211012</p>
            <p>SWIFT Code: AXISINBB090</p>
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
})
