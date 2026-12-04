'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface PurchaseOrderFormRow {
  description: string
  specification: string
  unit: string
  qty: string
  price_per_unit: string
}

export interface PurchaseOrderFormData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  po_no: string
  po_date: string
  order_status: string
  to_address: string
  supplier_code: string
  supplier_ref: string
  our_ref: string

  rows: PurchaseOrderFormRow[]

  payment_details: string
  deliver: string
  inspection_required: string
  tngst_rate: string
  cst_rate: string
  surcharge_rate: string

  prepared_by: string
}

export const EMPTY_PURCHASE_ORDER_FORM_ROW: PurchaseOrderFormRow = {
  description: '',
  specification: '',
  unit: '',
  qty: '',
  price_per_unit: '',
}

export const EMPTY_PURCHASE_ORDER_FORM: PurchaseOrderFormData = {
  title: '',
  doc_no: 'PUR/D/02',
  rev_no: '00',
  rev_date: '01.12.2022',

  po_no: '',
  po_date: '',
  order_status: '',
  to_address: '',
  supplier_code: '',
  supplier_ref: '',
  our_ref: '',

  rows: [{ ...EMPTY_PURCHASE_ORDER_FORM_ROW }],

  payment_details: '',
  deliver: '',
  inspection_required: '',
  tngst_rate: '',
  cst_rate: '',
  surcharge_rate: '',

  prepared_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-800 text-white`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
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
 * declaring this inside PurchaseOrderFormSheet would create a new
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
 * Renders the "PURCHASE ORDER" form (Doc No: PUR/D/02) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA /
 * doc-control block, Purchase Order No. / Date, Order Status (Single /
 * Open / Job Work), To / Supplier Code / Supplier Ref. / Our Ref., a
 * line-items table (Description, Specification, Unit, Qty, Price/Unit,
 * computed Amount), a Payment Details / Deliver / Inspection report
 * block alongside a computed TNGST / CST / Surcharge / Total Amount
 * summary, and a Prepared by / Authorized Signatory footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved order) and a live input (filling in a new
 * one), with an "Add Row" button and a per-row trash icon on the
 * line-items table so it can grow or shrink freely. No placeholder order
 * data is pre-filled — every sheet starts blank.
 */
export function PurchaseOrderFormSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: PurchaseOrderFormData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<PurchaseOrderFormData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof PurchaseOrderFormRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const computedRows = data.rows.map((row) => ({ amount: num(row.qty) * num(row.price_per_unit) }))
  const subTotal = computedRows.reduce((sum, r) => sum + r.amount, 0)
  const tngstAmount = subTotal * (num(data.tngst_rate) / 100)
  const cstAmount = subTotal * (num(data.cst_rate) / 100)
  const surchargeAmount = subTotal * (num(data.surcharge_rate) / 100)
  const totalAmount = subTotal + tngstAmount + cstAmount + surchargeAmount

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1050 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '10%' }} />
          <col style={{ width: '48%' }} />
          <col style={{ width: '22%' }} />
          <col style={{ width: '20%' }} />
        </colgroup>
        <tbody>
          {/* ── Header: logo | VITHRAM INDIA | doc control block ── */}
          <tr>
            <td className={`${cellBase} border-2 text-center`}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-7 h-7 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-[10px]">vithram</span>
              </div>
            </td>
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={2}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput value={data.doc_no} editable={editable} placeholder="PUR/D/02" align="center" onChange={(v) => onFieldChange?.('doc_no', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput value={data.rev_no} editable={editable} placeholder="00" align="center" onChange={(v) => onFieldChange?.('rev_no', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV DATE :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput value={data.rev_date} editable={editable} placeholder="01.12.2022" align="center" onChange={(v) => onFieldChange?.('rev_date', v)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: PURCHASE ORDER [- <title>] ── */}
          <tr>
            <td className="border border-black bg-slate-800 text-white font-bold text-center text-base px-2 py-2" colSpan={4}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>PURCHASE ORDER</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>PURCHASE ORDER - {data.title.toUpperCase()}</span>
              ) : (
                <span>PURCHASE ORDER</span>
              )}
            </td>
          </tr>

          {/* ── Purchase Order No. | Date ── */}
          <tr>
            <td className={labelCell} colSpan={1}>Purchase Order No.</td>
            <td className={bodyCell} colSpan={2}>
              <CellInput value={data.po_no} editable={editable} placeholder="PO number" onChange={(v) => onFieldChange?.('po_no', v)} />
            </td>
            <td className={bodyCell}>
              <span className="font-semibold">Date</span>{' '}
              <CellInput value={data.po_date} editable={editable} placeholder="dd.mm.yyyy" onChange={(v) => onFieldChange?.('po_date', v)} />
            </td>
          </tr>

          {/* ── Order Status ── */}
          <tr>
            <td className={labelCell}>Order Status</td>
            <td className={bodyCell} colSpan={2}>
              <CellInput value={data.order_status} editable={editable} placeholder="Single / Open / Job Work" onChange={(v) => onFieldChange?.('order_status', v)} />
            </td>
            <td className={labelCell}>Supplier Code</td>
          </tr>

          {/* ── To (multiline address) alongside Supplier Code value / Supplier Ref. / Our Ref. ── */}
          <tr>
            <td className={labelCell} rowSpan={3}>To</td>
            <td className={bodyCell} rowSpan={3}>
              <CellInput value={data.to_address} editable={editable} multiline placeholder="Supplier name and address" onChange={(v) => onFieldChange?.('to_address', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={data.supplier_code} editable={editable} placeholder="Supplier code" onChange={(v) => onFieldChange?.('supplier_code', v)} />
            </td>
            <td className={labelCell}>Supplier Ref.</td>
          </tr>
          <tr>
            <td className={bodyCell}>
              <CellInput value={data.supplier_ref} editable={editable} placeholder="Supplier reference" onChange={(v) => onFieldChange?.('supplier_ref', v)} />
            </td>
            <td className={labelCell}>Our Ref.</td>
          </tr>
          <tr>
            <td className={bodyCell} colSpan={2}>
              <CellInput value={data.our_ref} editable={editable} placeholder="Our reference" onChange={(v) => onFieldChange?.('our_ref', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* Line items table */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '5%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '10%' }} />
          {editable && <col style={{ width: '5%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>S.No</td>
            <td className={headCell}>Description</td>
            <td className={headCell}>Specification</td>
            <td className={headCell}>Unit</td>
            <td className={headCell}>Qty</td>
            <td className={headCell}>Price / Unit</td>
            <td className={headCell}>Amount</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => {
            const c = computedRows[ri]
            return (
              <tr key={ri}>
                <td className={`${bodyCell} text-center`}>{ri + 1}</td>
                <td className={bodyCell}>
                  <CellInput value={row.description} editable={editable} placeholder="Item description" onChange={(v) => onRowChange?.(ri, 'description', v)} />
                </td>
                <td className={bodyCell}>
                  <CellInput value={row.specification} editable={editable} placeholder="Specification" onChange={(v) => onRowChange?.(ri, 'specification', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.unit} editable={editable} align="center" placeholder="Nos" onChange={(v) => onRowChange?.(ri, 'unit', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'qty', v)} />
                </td>
                <td className={`${bodyCell} text-right`}>
                  <CellInput value={row.price_per_unit} editable={editable} align="right" placeholder="0.00" onChange={(v) => onRowChange?.(ri, 'price_per_unit', v)} />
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
              <td className={`${bodyCell} p-1`} colSpan={7 + 1}>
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

      {/* Payment / delivery / inspection alongside tax & total summary */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '55%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '20%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Payment Details :</td>
            <td className={labelCell}>
              TNGST{' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.tngst_rate} onChange={(e) => onFieldChange?.('tngst_rate', e.target.value)} placeholder="0" className={`${inputCls} inline w-8 text-center`} />%
                </span>
              ) : (
                <span>{data.tngst_rate}%</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(tngstAmount)}</td>
          </tr>
          <tr>
            <td className={bodyCell} rowSpan={1}>
              <CellInput value={data.payment_details} editable={editable} multiline placeholder="Payment terms" onChange={(v) => onFieldChange?.('payment_details', v)} />
            </td>
            <td className={labelCell}>
              CST{' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.cst_rate} onChange={(e) => onFieldChange?.('cst_rate', e.target.value)} placeholder="0" className={`${inputCls} inline w-8 text-center`} />%
                </span>
              ) : (
                <span>{data.cst_rate}%</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(cstAmount)}</td>
          </tr>
          <tr>
            <td className={labelCell}>Deliver :</td>
            <td className={labelCell}>
              Surcharge{' '}
              {editable ? (
                <span className="inline-flex items-center gap-1">
                  <input value={data.surcharge_rate} onChange={(e) => onFieldChange?.('surcharge_rate', e.target.value)} placeholder="0" className={`${inputCls} inline w-8 text-center`} />%
                </span>
              ) : (
                <span>{data.surcharge_rate}%</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(surchargeAmount)}</td>
          </tr>
          <tr>
            <td className={bodyCell}>
              <CellInput value={data.deliver} editable={editable} placeholder="Delivery instructions" onChange={(v) => onFieldChange?.('deliver', v)} />
            </td>
            <td className={bodyCell} colSpan={2} />
          </tr>
          <tr>
            <td className={labelCell}>
              Inspection report : Required / Not required
              {editable && (
                <div className="mt-1">
                  <CellInput value={data.inspection_required} editable={editable} placeholder="Required / Not required" onChange={(v) => onFieldChange?.('inspection_required', v)} />
                </div>
              )}
              {!editable && data.inspection_required && (
                <div className="mt-1 font-normal">{data.inspection_required}</div>
              )}
            </td>
            <td className={headCell}>Total Amount</td>
            <td className={`${bodyCell} text-right font-bold`}>{money(totalAmount)}</td>
          </tr>
        </tbody>
      </table>

      {/* Footer: Prepared by | Authorized Signatory */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={`${bodyCell} h-14 align-bottom`}>
              <span className="font-semibold">Prepared by</span>{' '}
              <CellInput value={data.prepared_by} editable={editable} placeholder="Name" onChange={(v) => onFieldChange?.('prepared_by', v)} />
            </td>
            <td className={`${bodyCell} h-14 align-bottom text-right font-semibold`}>Authorized Signatory</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
