'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface DebitNoteInvoiceRow {
  product_description: string
  drawing_no: string
  material: string
  hsn_code: string
  qty: string
  uom: string
  debit_value: string
}

export interface DebitNoteInvoiceData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  supplier_name: string
  supplier_address: string
  supplier_gstin: string
  conduct_person: string
  inv_no: string
  inv_date: string
  phone_no: string

  rows: DebitNoteInvoiceRow[]

  debit_remarks: string
  cgst_rate: string
  sgst_rate: string
  igst_rate: string
  rupees_in_words: string
  supplier_document_details: string

  prepared_by: string
}

export const EMPTY_DEBIT_NOTE_INVOICE_ROW: DebitNoteInvoiceRow = {
  product_description: '',
  drawing_no: '',
  material: '',
  hsn_code: '',
  qty: '',
  uom: 'NOS',
  debit_value: '',
}

export const EMPTY_DEBIT_NOTE_INVOICE: DebitNoteInvoiceData = {
  title: '',
  doc_no: 'PUR/R/05',
  rev_no: '00',
  rev_date: '01.12.2022',

  supplier_name: '',
  supplier_address: '',
  supplier_gstin: '',
  conduct_person: '',
  inv_no: '',
  inv_date: '',
  phone_no: '',

  rows: [{ ...EMPTY_DEBIT_NOTE_INVOICE_ROW }],

  debit_remarks: '',
  cgst_rate: '6',
  sgst_rate: '6',
  igst_rate: '0',
  rupees_in_words: '',
  supplier_document_details: '',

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
 * Module-scope so the component identity is stable across renders —
 * declaring this inside DebitNoteInvoiceSheet would create a new
 * component type on every keystroke, making React unmount/remount the
 * <input> and drop focus after a single character.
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
 * Renders the "DEBIT NOTE INVOICE" form (Doc No: PUR/R/05) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA
 * letterhead / doc-control block, Supplier Name/Address/GSTIN/Conduct
 * Person/Phone alongside Inv No/Date, a line-items table (Product
 * Description, Drawing No, Material, HSN Code, Qty, UOM, Debit
 * Value/Unit, computed Total), a Debit Remarks / Rupees-in-words /
 * Supplier Document Details block alongside a computed Sub Total /
 * CGST / SGST / IGST / TOTAL summary, a declaration line, and a
 * Prepared By / For VITHRAM INDIA / Authorized Signatory footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved note) and a live input (filling in a new
 * note), with an "Add Row" button and a per-row trash icon on the
 * line-items table so it can grow or shrink freely.
 */
export function DebitNoteInvoiceSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: DebitNoteInvoiceData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<DebitNoteInvoiceData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof DebitNoteInvoiceRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const computedRows = data.rows.map((row) => ({ total: num(row.qty) * num(row.debit_value) }))
  const subTotal = computedRows.reduce((sum, r) => sum + r.total, 0)
  const cgstAmount = subTotal * (num(data.cgst_rate) / 100)
  const sgstAmount = subTotal * (num(data.sgst_rate) / 100)
  const igstAmount = subTotal * (num(data.igst_rate) / 100)
  const grandTotal = subTotal + cgstAmount + sgstAmount + igstAmount

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1100 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <tbody>
          {/* ── Header: logo | VITHRAM INDIA letterhead | doc control block ── */}
          <tr>
            <td className={`${cellBase} border-2 text-center`} style={{ width: '12%' }}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-9 h-9 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-[10px]">vithram</span>
              </div>
            </td>
            <td className={`${cellBase} border-2 text-center`} style={{ width: '68%' }}>
              <div className="font-bold text-base">VITHRAM INDIA</div>
              <div className="text-[10.5px]">338/3 Venkateshwara Industrial Estate PKD Nagar</div>
              <div className="text-[10.5px]">PEELAMEDU, COIMBATORE-641004</div>
              <div className="text-[10.5px]">
                E-mail :{' '}
                <span className="text-blue-700 underline">vithramindia@gmail.com</span>
              </div>
              <div className="text-[10.5px] font-semibold">GSTIN: 33AALFV2868E1ZZ</div>
            </td>
            <td className={`${cellBase} border-2 p-0`} style={{ width: '20%' }}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] text-center">
                      <CellInput value={data.doc_no} editable={editable} placeholder="PUR/R/05" align="center" onChange={(v) => onFieldChange?.('doc_no', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] font-semibold">REV NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] text-center">
                      <CellInput value={data.rev_no} editable={editable} placeholder="00" align="center" onChange={(v) => onFieldChange?.('rev_no', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] font-semibold">REV DATE :</td>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] text-center">
                      <CellInput value={data.rev_date} editable={editable} placeholder="01.12.2022" align="center" onChange={(v) => onFieldChange?.('rev_date', v)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Banner ── */}
          <tr>
            <td className="border border-black bg-emerald-100 font-bold text-center text-base px-2 py-2" colSpan={3}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>DEBIT NOTE INVOICE</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-slate-400 text-black text-center placeholder:text-slate-400 font-normal w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>DEBIT NOTE INVOICE - {data.title.toUpperCase()}</span>
              ) : (
                <span>DEBIT NOTE INVOICE</span>
              )}
            </td>
          </tr>

          {/* ── Supplier / Invoice details grid ── */}
          <tr>
            <td className={labelCell} style={{ width: '18%' }}>Supplier Name :</td>
            <td className={bodyCell} colSpan={1} style={{ width: '32%' }}>
              <CellInput value={data.supplier_name} editable={editable} onChange={(v) => onFieldChange?.('supplier_name', v)} />
            </td>
            <td className={bodyCell} colSpan={1} style={{ width: '20%' }}>
              <span className="font-semibold">Inv. NO :</span>
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Supplier Address :</td>
            <td className={bodyCell}>
              <CellInput value={data.supplier_address} editable={editable} multiline onChange={(v) => onFieldChange?.('supplier_address', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={data.inv_no} editable={editable} onChange={(v) => onFieldChange?.('inv_no', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Supplier GST IN no. :</td>
            <td className={bodyCell}>
              <CellInput value={data.supplier_gstin} editable={editable} onChange={(v) => onFieldChange?.('supplier_gstin', v)} />
            </td>
            <td className={bodyCell}>
              <span className="font-semibold">Inv. Date :</span>{' '}
              <CellInput value={data.inv_date} editable={editable} onChange={(v) => onFieldChange?.('inv_date', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Conduct Person :</td>
            <td className={bodyCell}>
              <CellInput value={data.conduct_person} editable={editable} onChange={(v) => onFieldChange?.('conduct_person', v)} />
            </td>
            <td className={bodyCell}>
              <span className="font-semibold">Phone no :</span>{' '}
              <CellInput value={data.phone_no} editable={editable} onChange={(v) => onFieldChange?.('phone_no', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* Line items table */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '5%' }} />
          <col style={{ width: '26%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '7%' }} />
          <col style={{ width: '7%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: '11%' }} />
          {editable && <col style={{ width: '5%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>Sl. no</td>
            <td className={headCell}>Product Description</td>
            <td className={headCell}>Drawing No</td>
            <td className={headCell}>Material</td>
            <td className={headCell}>HSN Code</td>
            <td className={headCell}>Qty</td>
            <td className={headCell}>UOM</td>
            <td className={headCell}>Debit Value / Unit</td>
            <td className={headCell}>Total</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => {
            const c = computedRows[ri]
            return (
              <tr key={ri}>
                <td className={`${bodyCell} text-center`}>{ri + 1}</td>
                <td className={bodyCell}>
                  <CellInput value={row.product_description} editable={editable} placeholder="e.g. VVR050 - ROTOR CASE" onChange={(v) => onRowChange?.(ri, 'product_description', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.drawing_no} editable={editable} align="center" onChange={(v) => onRowChange?.(ri, 'drawing_no', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.material} editable={editable} align="center" onChange={(v) => onRowChange?.(ri, 'material', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.hsn_code} editable={editable} align="center" onChange={(v) => onRowChange?.(ri, 'hsn_code', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'qty', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.uom} editable={editable} align="center" placeholder="NOS" onChange={(v) => onRowChange?.(ri, 'uom', v)} />
                </td>
                <td className={`${bodyCell} text-right`}>
                  <CellInput value={row.debit_value} editable={editable} align="right" placeholder="0.00" onChange={(v) => onRowChange?.(ri, 'debit_value', v)} />
                </td>
                <td className={`${bodyCell} text-right font-semibold`}>{money(c.total)}</td>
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
              <td className={`${bodyCell} p-1`} colSpan={9 + 1}>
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
        </tbody>
      </table>

      {/* Debit remarks / rupees in words / supplier docs alongside tax summary */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '65%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '15%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Debit Remarks :</td>
            <td className={`${headCell}`} colSpan={1}>Sub Total</td>
            <td className={`${bodyCell} text-right font-semibold`}>{money(subTotal)}</td>
          </tr>
          <tr>
            <td className={bodyCell} rowSpan={1}>
              <CellInput value={data.debit_remarks} editable={editable} placeholder="e.g. Machining Rejection" onChange={(v) => onFieldChange?.('debit_remarks', v)} />
            </td>
            <td className={labelCell}>
              CGST{' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.cgst_rate} onChange={(e) => onFieldChange?.('cgst_rate', e.target.value)} placeholder="6" className={`${inputCls} inline w-8 text-center`} />%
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
              SGST{' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.sgst_rate} onChange={(e) => onFieldChange?.('sgst_rate', e.target.value)} placeholder="6" className={`${inputCls} inline w-8 text-center`} />%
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
              IGST{' '}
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
            <td className={labelCell}>Supplier Document Details :</td>
            <td className={headCell}>TOTAL</td>
            <td className={`${bodyCell} text-right font-bold`}>{money(grandTotal)}</td>
          </tr>
          <tr>
            <td className={bodyCell} rowSpan={1} style={{ height: '3rem' }}>
              <CellInput value={data.supplier_document_details} editable={editable} multiline onChange={(v) => onFieldChange?.('supplier_document_details', v)} />
            </td>
            <td className={bodyCell} colSpan={2} />
          </tr>
          <tr>
            <td className={`${bodyCell} text-[10.5px]`} colSpan={3}>
              <span className="font-semibold">Declaration :</span> We declare that this invoice shows the actual price of goods described and that all particulars are true and correct.
            </td>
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
            <td className={`${cellBase} font-semibold`}>Prepared by</td>
            <td className={`${cellBase} font-bold text-center`}>For VITHRAM INDIA</td>
          </tr>
          <tr>
            <td className={`${bodyCell} h-16 align-bottom`}>
              <CellInput value={data.prepared_by} editable={editable} placeholder="Name" onChange={(v) => onFieldChange?.('prepared_by', v)} />
            </td>
            <td className={`${bodyCell} text-right align-bottom`}>Authorized Signatory</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
