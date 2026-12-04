'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface ProformaInvoiceItemRow {
  item_description: string
  item_code: string
  qty: string
  unit_rate: string
}

export interface ProformaInvoiceData {
  title: string
  pi_no: string

  customer_name: string
  customer_address: string
  customer_gstin: string
  ship_to_name: string
  ship_to_address: string
  ship_to_gstin: string

  cust_po_no: string
  order_confn_no: string
  mode_of_transport: string
  payment_terms: string
  invoice_note: string

  rows: ProformaInvoiceItemRow[]

  packing_charges: string
  freight_charges: string
  cgst_rate: string
  sgst_rate: string
  igst_rate: string
  round_off: string
  advance_received: string

  bank_account_name: string
  bank_account_no: string
  bank_ifsc: string
  bank_name: string
  bank_branch: string

  rupees_in_words: string

  prepared_by: string
}

export const EMPTY_PROFORMA_INVOICE_ROW: ProformaInvoiceItemRow = {
  item_description: '',
  item_code: '',
  qty: '',
  unit_rate: '',
}

export const EMPTY_PROFORMA_INVOICE: ProformaInvoiceData = {
  title: '',
  pi_no: '',

  customer_name: '',
  customer_address: '',
  customer_gstin: '',
  ship_to_name: '',
  ship_to_address: '',
  ship_to_gstin: '',

  cust_po_no: '',
  order_confn_no: '',
  mode_of_transport: '',
  payment_terms: '',
  invoice_note: 'PROFORMA INVOICE FOR BALANCE AMOUNT',

  rows: [{ ...EMPTY_PROFORMA_INVOICE_ROW }],

  packing_charges: '',
  freight_charges: '',
  cgst_rate: '9',
  sgst_rate: '9',
  igst_rate: '0',
  round_off: '',
  advance_received: '',

  bank_account_name: '',
  bank_account_no: '',
  bank_ifsc: '',
  bank_name: '',
  bank_branch: '',

  rupees_in_words: '',

  prepared_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-emerald-50`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/** Parses a text field as a number for derived amounts; blank/invalid -> 0. */
function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

function money(n: number): string {
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Module-scope so the component identity is stable across renders — see
 * the same note in DebitNoteInvoiceSheet.tsx for why this must not be
 * declared inside ProformaInvoiceSheet.
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  align = 'left',
  multiline = false,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  align?: 'left' | 'center' | 'right'
  multiline?: boolean
}) {
  const alignCls = align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : ''
  if (!editable) {
    return <span className={`${alignCls} whitespace-pre-wrap block`}>{value || '\u00A0'}</span>
  }
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        rows={3}
        className={`${inputCls} resize-none ${alignCls}`}
      />
    )
  }
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${alignCls}`}
    />
  )
}

/**
 * Renders the "PROFORMA INVOICE" form in the exact layout of the paper
 * original — P.I No / Vithram logo header, Customer & Ship To blocks,
 * a Cust PO No / Order Confn No / Ship To / Mode of Transport / Payment
 * Terms grid alongside the invoice-type note box, a line-items table
 * (Item Description, Item Code, Qty, Unit Rate, computed Amount), a
 * computed Sub Total / Packing / Freight / Basic Total / CGST / SGST /
 * IGST / Round Off / Grand Total / Advance Received / Balance Payment
 * summary alongside "Payment to be made to" bank details, Rupees in
 * words, and a Prepared By / For VITHRAM INDIA / Authorised Signatory
 * footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved invoice) and a live input (filling in a new
 * one), with an "Add Row" button and a per-row trash icon on the
 * line-items table so it can grow or shrink freely.
 */
export function ProformaInvoiceSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: ProformaInvoiceData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<ProformaInvoiceData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof ProformaInvoiceItemRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const computedRows = data.rows.map((row) => ({ amount: num(row.qty) * num(row.unit_rate) }))
  const totalQty = data.rows.reduce((sum, r) => sum + num(r.qty), 0)
  const subTotal = computedRows.reduce((sum, r) => sum + r.amount, 0)
  const basicTotal = subTotal + num(data.packing_charges) + num(data.freight_charges)
  const cgstAmount = basicTotal * (num(data.cgst_rate) / 100)
  const sgstAmount = basicTotal * (num(data.sgst_rate) / 100)
  const igstAmount = basicTotal * (num(data.igst_rate) / 100)
  const grandTotal = basicTotal + cgstAmount + sgstAmount + igstAmount + num(data.round_off)
  const balancePayment = grandTotal - num(data.advance_received)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1100 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <tbody>
          {/* ── Banner ── */}
          <tr>
            <td className="border-2 border-black bg-slate-100 font-bold text-center text-base px-2 py-2 underline" colSpan={2}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>PROFORMA INVOICE</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-slate-400 text-black text-center placeholder:text-slate-400 font-normal text-sm no-underline w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>PROFORMA INVOICE - {data.title.toUpperCase()}</span>
              ) : (
                <span>PROFORMA INVOICE</span>
              )}
            </td>
          </tr>

          {/* ── P.I No | Vithram logo ── */}
          <tr>
            <td className={`${cellBase} border-2`} style={{ width: '78%' }}>
              <span className="font-semibold">P.I No :</span>{' '}
              <CellInput value={data.pi_no} editable={editable} placeholder="VI/PI/2627/0088 R1 dt.06.06.2026" onChange={(v) => onFieldChange?.('pi_no', v)} />
            </td>
            <td className={`${cellBase} border-2 text-center`} style={{ width: '22%' }}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-10 h-10 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-xs">vithram</span>
              </div>
            </td>
          </tr>

          {/* ── Customer ── */}
          <tr>
            <td className={`${cellBase} font-semibold underline`} colSpan={2}>CUSTOMER</td>
          </tr>
          <tr>
            <td className={bodyCell} style={{ width: '50%' }}>
              <div className="font-bold">
                <CellInput value={data.customer_name} editable={editable} placeholder="PACMAC SOLUTION PRIVATE LIMITED" onChange={(v) => onFieldChange?.('customer_name', v)} />
              </div>
              <CellInput value={data.customer_address} editable={editable} multiline placeholder="PLOT NO DG 50, DUNGRA INDUSTRIAL ESTATE, KARVAD ROAD, KARVAD, Valsad -396191 (Gujarat)" onChange={(v) => onFieldChange?.('customer_address', v)} />
              <div className="mt-1">
                <CellInput value={data.customer_gstin} editable={editable} placeholder="GSTIN e.g. 24AAECP5758R1ZN" onChange={(v) => onFieldChange?.('customer_gstin', v)} />
              </div>
            </td>
            <td className={bodyCell} style={{ width: '50%' }}>
              <div className="font-bold">
                <CellInput value={data.ship_to_name} editable={editable} placeholder="PACMAC SOLUTION PRIVATE LIMITED" onChange={(v) => onFieldChange?.('ship_to_name', v)} />
              </div>
              <CellInput value={data.ship_to_address} editable={editable} multiline placeholder="PLOT NO DG 50, DUNGRA INDUSTRIAL ESTATE, KARVAD ROAD, KARVAD, Valsad -396191 (Gujarat)" onChange={(v) => onFieldChange?.('ship_to_address', v)} />
              <div className="mt-1">
                <CellInput value={data.ship_to_gstin} editable={editable} placeholder="GSTIN e.g. 24AAECP5758R1ZN" onChange={(v) => onFieldChange?.('ship_to_gstin', v)} />
              </div>
            </td>
          </tr>

        </tbody>
      </table>

      {/* Second grid: order/transport/payment details alongside invoice-type note box */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '18%' }} />
          <col style={{ width: '42%' }} />
          <col style={{ width: '40%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Cust Po No</td>
            <td className={bodyCell}>
              <CellInput value={data.cust_po_no} editable={editable} placeholder="POU126270072 dt.06.06.2026" onChange={(v) => onFieldChange?.('cust_po_no', v)} />
            </td>
            <td className={`${bodyCell} font-semibold text-center`} rowSpan={4}>
              <CellInput value={data.invoice_note} editable={editable} multiline align="center" placeholder="PROFORMA INVOICE FOR BALANCE AMOUNT" onChange={(v) => onFieldChange?.('invoice_note', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Order Confn No.</td>
            <td className={bodyCell}>
              <CellInput value={data.order_confn_no} editable={editable} placeholder="VI/OC/2627/0056" onChange={(v) => onFieldChange?.('order_confn_no', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Mode of Transport</td>
            <td className={bodyCell}>
              <CellInput value={data.mode_of_transport} editable={editable} placeholder="BY ROAD" onChange={(v) => onFieldChange?.('mode_of_transport', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Payment Terms</td>
            <td className={bodyCell}>
              <CellInput value={data.payment_terms} editable={editable} multiline placeholder="40% advance and balance agst Proforma Invoice before dispatch" onChange={(v) => onFieldChange?.('payment_terms', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* Line items */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '38%' }} />
          <col style={{ width: '14%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '15%' }} />
          <col style={{ width: '17%' }} />
          {editable && <col style={{ width: '5%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>Sr No</td>
            <td className={headCell}>Item Description</td>
            <td className={headCell}>Item Code</td>
            <td className={headCell}>Qty (Nos)</td>
            <td className={headCell}>Unit Rate (Rs.)</td>
            <td className={headCell}>Amount (Rs.)</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => {
            const c = computedRows[ri]
            return (
              <tr key={ri}>
                <td className={`${bodyCell} text-center`}>{ri + 1}</td>
                <td className={bodyCell}>
                  <CellInput value={row.item_description} editable={editable} multiline placeholder="e.g. Vithram Make Hygienic Rotary Lope Pump VVR050" onChange={(v) => onRowChange?.(ri, 'item_description', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.item_code} editable={editable} align="center" placeholder="e.g. 84136090" onChange={(v) => onRowChange?.(ri, 'item_code', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'qty', v)} />
                </td>
                <td className={`${bodyCell} text-right`}>
                  <CellInput value={row.unit_rate} editable={editable} align="right" placeholder="0.00" onChange={(v) => onRowChange?.(ri, 'unit_rate', v)} />
                </td>
                <td className={`${bodyCell} text-right font-semibold`}>{money(c.amount)}</td>
                {editable && (
                  <td className={`${bodyCell} text-center p-1`}>
                    <button
                      type="button"
                      title="Remove this row"
                      onClick={() => onRemoveRow?.(ri)}
                      className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 transition-colors mx-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    </button>
                  </td>
                )}
              </tr>
            )
          })}
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={6 + 1}>
                <button
                  type="button"
                  onClick={onAddRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
              </td>
            </tr>
          )}
          <tr>
            <td className={`${bodyCell} text-center font-semibold`}>{money(totalQty)} Nos</td>
            <td className={headCell} colSpan={editable ? 4 : 3}>Sub Total</td>
            <td className={`${bodyCell} text-right font-semibold`}>{money(subTotal)}</td>
          </tr>
        </tbody>
      </table>

      {/* Bank details / rupees in words alongside charges & tax summary */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '55%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '20%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell} rowSpan={5}>
              <div className="font-semibold underline mb-1">Payment to be made to :</div>
              <div>
                <span className="font-semibold">Account Name :</span>{' '}
                <CellInput value={data.bank_account_name} editable={editable} placeholder="M/s Vithram India" onChange={(v) => onFieldChange?.('bank_account_name', v)} />
              </div>
              <div>
                <span className="font-semibold">Vithram Account No :</span>{' '}
                <CellInput value={data.bank_account_no} editable={editable} onChange={(v) => onFieldChange?.('bank_account_no', v)} />
              </div>
              <div>
                <span className="font-semibold">IFSC :</span>{' '}
                <CellInput value={data.bank_ifsc} editable={editable} onChange={(v) => onFieldChange?.('bank_ifsc', v)} />
              </div>
              <div>
                <span className="font-semibold">Bank :</span>{' '}
                <CellInput value={data.bank_name} editable={editable} onChange={(v) => onFieldChange?.('bank_name', v)} />
              </div>
              <div>
                <span className="font-semibold">Branch :</span>{' '}
                <CellInput value={data.bank_branch} editable={editable} onChange={(v) => onFieldChange?.('bank_branch', v)} />
              </div>
            </td>
            <td className={labelCell}>Packing Charges</td>
            <td className={`${bodyCell} text-right`}>
              <CellInput value={data.packing_charges} editable={editable} align="right" placeholder="0.00" onChange={(v) => onFieldChange?.('packing_charges', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Freight Charges</td>
            <td className={`${bodyCell} text-right`}>
              <CellInput value={data.freight_charges} editable={editable} align="right" placeholder="0.00" onChange={(v) => onFieldChange?.('freight_charges', v)} />
            </td>
          </tr>
          <tr>
            <td className={headCell}>Basic Total</td>
            <td className={`${bodyCell} text-right font-semibold`}>{money(basicTotal)}</td>
          </tr>
          <tr>
            <td className={labelCell}>
              CGST (Intra GST){' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.cgst_rate} onChange={(e) => onFieldChange?.('cgst_rate', e.target.value)} placeholder="9" className={`${inputCls} inline w-8 text-center`} />%
                </span>
              ) : (
                <span>{data.cgst_rate}%</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(cgstAmount)}</td>
          </tr>
          <tr>
            <td className={labelCell}>Rupees in words :</td>
            <td className={labelCell}>
              SGST (Intra GST){' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.sgst_rate} onChange={(e) => onFieldChange?.('sgst_rate', e.target.value)} placeholder="9" className={`${inputCls} inline w-8 text-center`} />%
                </span>
              ) : (
                <span>{data.sgst_rate}%</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(sgstAmount)}</td>
          </tr>
          <tr>
            <td className={bodyCell}>
              <CellInput value={data.rupees_in_words} editable={editable} placeholder="Rupees ... only" onChange={(v) => onFieldChange?.('rupees_in_words', v)} />
            </td>
            <td className={labelCell}>
              IGST (Inter GST){' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.igst_rate} onChange={(e) => onFieldChange?.('igst_rate', e.target.value)} placeholder="0" className={`${inputCls} inline w-8 text-center`} />%
                </span>
              ) : (
                <span>{data.igst_rate}%</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(igstAmount)}</td>
          </tr>
          <tr>
            <td className={`${cellBase} text-[10.5px]`}>
              <span className="font-semibold">Our GSTIN :</span> 33AALFV2868E1ZZ
            </td>
            <td className={labelCell}>
              Round Off{' '}
              {editable && (
                <span className="inline-flex items-center gap-1">
                  (
                  <input value={data.round_off} onChange={(e) => onFieldChange?.('round_off', e.target.value)} placeholder="0.00" className={`${inputCls} inline w-16 text-center`} />
                  )
                </span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>
              {editable ? money(num(data.round_off)) : money(num(data.round_off))}
            </td>
          </tr>
          <tr>
            <td className={bodyCell} rowSpan={3} />
            <td className={headCell}>Grand Total</td>
            <td className={`${bodyCell} text-right font-bold`}>{money(grandTotal)}</td>
          </tr>
          <tr>
            <td className={labelCell}>Advance Payment Received</td>
            <td className={`${bodyCell} text-right`}>
              <CellInput value={data.advance_received} editable={editable} align="right" placeholder="0.00" onChange={(v) => onFieldChange?.('advance_received', v)} />
            </td>
          </tr>
          <tr>
            <td className={headCell}>Balance Payment</td>
            <td className={`${bodyCell} text-right font-semibold`}>{money(balancePayment)}</td>
          </tr>
          <tr>
            <td className={bodyCell} />
            <td className={headCell}>TOTAL</td>
            <td className={`${bodyCell} text-right font-bold`}>{money(balancePayment)}</td>
          </tr>
        </tbody>
      </table>

      {/* Footer: Prepared by | For VITHRAM INDIA / Authorized Signatory */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={`${cellBase} text-[10.5px]`}>
              <div className="font-bold">VITHRAM INDIA</div>
              <div>S.F.No:338/3,PKD Nagar</div>
              <div>Venkateshwara Industrial Estate,Peelamedu</div>
              <div>Coimbatore - 641004</div>
              <div>Tamilnadu, INDIA</div>
            </td>
            <td className={`${cellBase} font-bold text-center`}>For VITHRAM INDIA</td>
          </tr>
          <tr>
            <td className={`${bodyCell} h-16 align-bottom font-semibold`}>Prepared by</td>
            <td className={`${bodyCell} h-16 align-bottom`}>
              <img
                src="/images/vithram-stamp.png"
                alt="Vithram India stamp"
                className="w-14 h-14 object-contain mx-auto mb-1"
                crossOrigin="anonymous"
              />
            </td>
          </tr>
          <tr>
            <td className={bodyCell}>
              <CellInput value={data.prepared_by} editable={editable} placeholder="Name" onChange={(v) => onFieldChange?.('prepared_by', v)} />
            </td>
            <td className={`${cellBase} text-center`}>Authorised Signatory</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
