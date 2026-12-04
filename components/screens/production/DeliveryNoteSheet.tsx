'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface DeliveryNoteRow {
  product_particulars: string
  work_order: string
  item_code: string
  qty: string
  unit: string
  unit_price: string
}

export interface DeliveryNoteData {
  title: string

  dn_number: string
  dn_date: string
  despatched_through: string
  required_date: string
  suppliers_ref: string
  other_reference: string
  despatch_doc_no: string
  despatch_doc_date: string

  bill_to: string
  delivery_to: string

  rows: DeliveryNoteRow[]

  purpose_note: string

  packing_forwarding: string
  freight: string
  cgst_rate: string
  sgst_rate: string
  igst_rate: string
  transit_insurance: string
  rounded_off: string

  prepared_by: string
}

export const EMPTY_DELIVERY_NOTE_ROW: DeliveryNoteRow = {
  product_particulars: '',
  work_order: '',
  item_code: '',
  qty: '',
  unit: 'Nos',
  unit_price: '',
}

const DEFAULT_ROW_COUNT = 4

export const EMPTY_DELIVERY_NOTE: DeliveryNoteData = {
  title: '',

  dn_number: '',
  dn_date: '',
  despatched_through: '',
  required_date: '',
  suppliers_ref: '',
  other_reference: '',
  despatch_doc_no: '',
  despatch_doc_date: '',

  bill_to: '',
  delivery_to: '',

  rows: Array.from({ length: DEFAULT_ROW_COUNT }, () => ({ ...EMPTY_DELIVERY_NOTE_ROW })),

  purpose_note: '',

  packing_forwarding: '0',
  freight: '0',
  cgst_rate: '0',
  sgst_rate: '0',
  igst_rate: '0',
  transit_insurance: '0',
  rounded_off: '0',

  prepared_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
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
 * declaring this inside DeliveryNoteSheet would create a new component
 * type on every keystroke, making React unmount/remount the <input> and
 * drop focus after a single character.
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
        rows={4}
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

const DN_DETAIL_ROWS: Array<{
  leftLabel: string
  leftKey: keyof DeliveryNoteData
  rightLabel: string
  rightKey: keyof DeliveryNoteData
}> = [
  { leftLabel: 'Delivery Note No.', leftKey: 'dn_number', rightLabel: 'Dated', rightKey: 'dn_date' },
  { leftLabel: 'Despatched through', leftKey: 'despatched_through', rightLabel: 'Required Date', rightKey: 'required_date' },
  { leftLabel: "Supplier's Ref", leftKey: 'suppliers_ref', rightLabel: 'Other Reference(s)', rightKey: 'other_reference' },
  { leftLabel: 'Despatch Document No.', leftKey: 'despatch_doc_no', rightLabel: 'Dated', rightKey: 'despatch_doc_date' },
]

/**
 * Renders the "DELIVERY NOTE" form in the exact bordered-table layout of
 * the paper original — company letterhead + Delivery Note No/Dated/
 * Despatched-through details block, Bill To / Delivery To, a line-items
 * table (Product Particulars, Work Order, Item Code, Qty, Unit Price,
 * Total Amount — the last derived live from Qty × Unit Price), a purpose
 * note alongside Packing & Forwarding / Freight / CGST / SGST / IGST /
 * Transit Insurance / Rounded Off / Grand Total, and a signatory footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved note) and a live input (filling in a new
 * note), with an "Add Row" button and a per-row trash icon on the
 * line-items table so it can grow or shrink freely.
 */
export function DeliveryNoteSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: DeliveryNoteData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<DeliveryNoteData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof DeliveryNoteRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const computedRows = data.rows.map((row) => {
    const qty = num(row.qty)
    const rate = num(row.unit_price)
    return { total: qty * rate }
  })

  const totalQty = data.rows.reduce((sum, r) => sum + num(r.qty), 0)
  const totalAmount = computedRows.reduce((sum, r) => sum + r.total, 0)

  const packing = num(data.packing_forwarding)
  const freight = num(data.freight)
  const cgstAmount = totalAmount * (num(data.cgst_rate) / 100)
  const sgstAmount = totalAmount * (num(data.sgst_rate) / 100)
  const igstAmount = totalAmount * (num(data.igst_rate) / 100)
  const transitInsurance = num(data.transit_insurance)
  const roundedOff = num(data.rounded_off)
  const grandTotal = totalAmount + packing + freight + cgstAmount + sgstAmount + igstAmount + transitInsurance + roundedOff

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1150 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <tbody>
          {/* ── Header: logo + company + ORIGINAL / DELIVERY NOTE title ── */}
          <tr>
            <td className={`${cellBase} border-2`} style={{ width: '60%' }} rowSpan={2}>
              <div className="flex items-start justify-between gap-3">
                <div className="text-[11px] leading-snug">
                  <div className="font-bold">VITHRAM INDIA -</div>
                  <div>338/3, Venkateshwara Industrial Estate</div>
                  <div>PKD Nagar,</div>
                  <div>PEELAMEDU,</div>
                  <div>COIMBATORE-641004</div>
                  <div>
                    E-m: <span className="text-blue-700 underline">purchase@vithram.com</span>
                  </div>
                  <div className="font-bold">GSTIN: 33AALFV2868E1ZZ</div>
                </div>
                <div className="flex flex-col items-center gap-1 flex-shrink-0">
                  <img
                    src="/images/vithram-logo.png"
                    alt="Vithram logo"
                    className="w-10 h-10 object-contain"
                    crossOrigin="anonymous"
                  />
                  <span className="text-blue-700 italic font-bold text-sm">vithram</span>
                </div>
              </div>
            </td>
            <td className={`${cellBase} border-2 text-right font-bold text-[11px]`} style={{ width: '40%' }}>
              ORIGINAL
            </td>
          </tr>
          <tr>
            <td className={`${cellBase} border-2 text-center font-bold text-xl`} style={{ width: '40%' }}>
              DELIVERY NOTE
            </td>
          </tr>

          {/* ── Optional label (for reference only) ── */}
          {editable && (
            <tr>
              <td className={`${cellBase} border-2 bg-slate-50`} colSpan={2}>
                <span className="inline-flex items-center gap-2 text-[11.5px] text-slate-600">
                  <span>Reference label (optional, for your records only):</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="e.g. ABI DRO Milling - August"
                    className="bg-transparent outline-none border-b border-slate-400 text-black flex-1"
                  />
                </span>
              </td>
            </tr>
          )}

          {/* ── Delivery Note details grid ── */}
          {DN_DETAIL_ROWS.map((row, i) => (
            <tr key={i}>
              <td className={labelCell} style={{ width: '17%' }}>{row.leftLabel}</td>
              <td className={bodyCell} style={{ width: '33%' }}>
                <CellInput
                  value={String(data[row.leftKey] ?? '')}
                  editable={editable}
                  onChange={(v) => onFieldChange?.(row.leftKey as keyof Omit<DeliveryNoteData, 'rows'>, v)}
                />
              </td>
              <td className={labelCell} style={{ width: '17%' }}>{row.rightLabel}</td>
              <td className={bodyCell} style={{ width: '33%' }}>
                <CellInput
                  value={String(data[row.rightKey] ?? '')}
                  editable={editable}
                  onChange={(v) => onFieldChange?.(row.rightKey as keyof Omit<DeliveryNoteData, 'rows'>, v)}
                />
              </td>
            </tr>
          ))}

          {/* ── Bill To / Delivery To ── */}
          <tr>
            <td className={labelCell} colSpan={2}>Bill To</td>
            <td className={labelCell} colSpan={2}>Delivery To</td>
          </tr>
          <tr>
            <td className={bodyCell} colSpan={2} style={{ padding: 0 }}>
              <div className="p-2">
                <CellInput
                  value={data.bill_to}
                  editable={editable}
                  multiline
                  placeholder={'Company Name\nAddress\nCity, State - PIN'}
                  onChange={(v) => onFieldChange?.('bill_to', v)}
                />
              </div>
            </td>
            <td className={bodyCell} colSpan={2} style={{ padding: 0 }}>
              <div className="p-2">
                <CellInput
                  value={data.delivery_to}
                  editable={editable}
                  multiline
                  placeholder={'Company Name\nAddress\nCity, State - PIN'}
                  onChange={(v) => onFieldChange?.('delivery_to', v)}
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Line items table */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '5%' }} />
          <col style={{ width: '32%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '6%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
          {editable && <col style={{ width: '5%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>Sr No</td>
            <td className={headCell}>Product Particulars</td>
            <td className={headCell}>Work Order</td>
            <td className={headCell}>Item Code</td>
            <td className={headCell}>Qty in Nos</td>
            <td className={headCell}>Nos</td>
            <td className={headCell}>Unit Price (Rs)</td>
            <td className={headCell}>Total Amount (Rs)</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => {
            const c = computedRows[ri]
            return (
              <tr key={ri}>
                <td className={`${bodyCell} text-center`}>{ri + 1}</td>
                <td className={bodyCell}>
                  <CellInput
                    value={row.product_particulars}
                    editable={editable}
                    placeholder="Item description"
                    onChange={(v) => onRowChange?.(ri, 'product_particulars', v)}
                  />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.work_order} editable={editable} align="center" onChange={(v) => onRowChange?.(ri, 'work_order', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.item_code} editable={editable} align="center" onChange={(v) => onRowChange?.(ri, 'item_code', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'qty', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.unit} editable={editable} align="center" placeholder="Nos" onChange={(v) => onRowChange?.(ri, 'unit', v)} />
                </td>
                <td className={`${bodyCell} text-right`}>
                  <CellInput value={row.unit_price} editable={editable} align="right" placeholder="0.00" onChange={(v) => onRowChange?.(ri, 'unit_price', v)} />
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
              <td className={`${bodyCell} p-1`} colSpan={8 + 1}>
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
            <td className={`${headCell} text-right`} colSpan={4}>TOTAL</td>
            <td className={`${bodyCell} text-center font-semibold`}>{totalQty || ''}</td>
            <td className={`${bodyCell} text-center`}>Nos</td>
            <td className={`${headCell}`}>Total Amt</td>
            <td className={`${bodyCell} text-right font-semibold`}>{money(totalAmount)}</td>
            {editable && <td className={bodyCell} />}
          </tr>
        </tbody>
      </table>

      {/* Purpose note + charges summary */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '55%' }} />
          <col style={{ width: '22%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '12%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={bodyCell} rowSpan={8}>
              <CellInput
                value={data.purpose_note}
                editable={editable}
                multiline
                placeholder="e.g. ( Send for DRO Purpose )"
                onChange={(v) => onFieldChange?.('purpose_note', v)}
              />
            </td>
            <td className={labelCell} colSpan={2}>Packing &amp; Forwarding</td>
            <td className={`${bodyCell} text-right`}>
              <CellInput value={data.packing_forwarding} editable={editable} align="right" placeholder="0" onChange={(v) => onFieldChange?.('packing_forwarding', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={2}>Freight</td>
            <td className={`${bodyCell} text-right`}>
              <CellInput value={data.freight} editable={editable} align="right" placeholder="0" onChange={(v) => onFieldChange?.('freight', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>CGST (Intra GST)</td>
            <td className={`${bodyCell} text-center`}>
              {editable ? (
                <div className="flex items-center justify-center gap-1">
                  <input value={data.cgst_rate} onChange={(e) => onFieldChange?.('cgst_rate', e.target.value)} placeholder="0" className={`${inputCls} text-center w-10`} />
                  <span className="text-[10px] text-slate-500">%</span>
                </div>
              ) : (
                <span>{data.cgst_rate ? `${data.cgst_rate}%` : ''}</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(cgstAmount)}</td>
          </tr>
          <tr>
            <td className={labelCell}>SGST (Intra GST)</td>
            <td className={`${bodyCell} text-center`}>
              {editable ? (
                <div className="flex items-center justify-center gap-1">
                  <input value={data.sgst_rate} onChange={(e) => onFieldChange?.('sgst_rate', e.target.value)} placeholder="0" className={`${inputCls} text-center w-10`} />
                  <span className="text-[10px] text-slate-500">%</span>
                </div>
              ) : (
                <span>{data.sgst_rate ? `${data.sgst_rate}%` : ''}</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(sgstAmount)}</td>
          </tr>
          <tr>
            <td className={labelCell}>IGST (Inter GST)</td>
            <td className={`${bodyCell} text-center`}>
              {editable ? (
                <div className="flex items-center justify-center gap-1">
                  <input value={data.igst_rate} onChange={(e) => onFieldChange?.('igst_rate', e.target.value)} placeholder="0" className={`${inputCls} text-center w-10`} />
                  <span className="text-[10px] text-slate-500">%</span>
                </div>
              ) : (
                <span>{data.igst_rate ? `${data.igst_rate}%` : ''}</span>
              )}
            </td>
            <td className={`${bodyCell} text-right`}>{money(igstAmount)}</td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={2}>Transit Insurance</td>
            <td className={`${bodyCell} text-right`}>
              <CellInput value={data.transit_insurance} editable={editable} align="right" placeholder="0" onChange={(v) => onFieldChange?.('transit_insurance', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={2}>Rounded Off</td>
            <td className={`${bodyCell} text-right`}>
              <CellInput value={data.rounded_off} editable={editable} align="right" placeholder="0" onChange={(v) => onFieldChange?.('rounded_off', v)} />
            </td>
          </tr>
          <tr>
            <td className={`${headCell} text-right`} colSpan={3}>Grand Total</td>
            <td className={`${bodyCell} text-right font-bold`}>{money(grandTotal)}</td>
          </tr>
        </tbody>
      </table>

      {/* Footer: GSTIN | for VITHRAM INDIA / Recd. in Good Condition | Authorised Signatory */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={`${cellBase} font-semibold`}>Company&apos;s GSTIN: 33AALFV2868E1ZZ</td>
            <td className={`${cellBase} font-bold text-center`}>for VITHRAM INDIA</td>
          </tr>
          <tr>
            <td className={`${bodyCell} h-16 align-bottom`}>Recd. in Good Condition</td>
            <td className={`${bodyCell} text-center align-bottom`}>
              <div className="mb-2">
                <CellInput value={data.prepared_by} editable={editable} align="center" placeholder="Signature" onChange={(v) => onFieldChange?.('prepared_by', v)} />
              </div>
              <div className="font-semibold">Authorised Signatory</div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
