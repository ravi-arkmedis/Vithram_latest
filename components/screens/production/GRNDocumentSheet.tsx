'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface GRNDocumentItemRow {
  process_description: string
  uom: string
  received_qty: string
  accepted_qty: string
  rej_new_qty: string
  status: string
}

export interface GRNDocumentData {
  title: string
  grn_no: string
  grn_date: string
  supplier_name: string
  po_dc_no: string
  invoice_no_date: string

  rows: GRNDocumentItemRow[]

  remark: string
  received_by: string
  inspected_by: string
  approved_by: string
}

export const EMPTY_GRN_DOCUMENT_ROW: GRNDocumentItemRow = {
  process_description: '',
  uom: '',
  received_qty: '',
  accepted_qty: '',
  rej_new_qty: '',
  status: '',
}

/** Starts with 15 blank rows to mirror the printed form's pre-drawn numbered rows. */
export const EMPTY_GRN_DOCUMENT: GRNDocumentData = {
  title: '',
  grn_no: '',
  grn_date: '',
  supplier_name: '',
  po_dc_no: '',
  invoice_no_date: '',

  rows: Array.from({ length: 15 }, () => ({ ...EMPTY_GRN_DOCUMENT_ROW })),

  remark: '',
  received_by: '',
  inspected_by: '',
  approved_by: '',
}

function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/** Module-scope so the component identity is stable across renders. */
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
        rows={2}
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
 * Renders the "Goods Received Note" form in the layout of the paper
 * original — Supplier Name / PO.NO/DC.NO / GRN NO header row, an
 * Invoice No/Date / Date row, a line-items table (S No, Process
 * Description, UOM, Received Qty, Accepted Qty, Rej/New Qty, Status)
 * with a computed Total row, a Remark section, and a Received By /
 * Inspected By / Approved By footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved GRN) and a live input (filling one in),
 * with an "Add Row" button and a per-row trash icon so the item table
 * can grow or shrink freely.
 */
export function GRNDocumentSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: GRNDocumentData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<GRNDocumentData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof GRNDocumentItemRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totals = data.rows.reduce(
    (acc, r) => ({
      received: acc.received + num(r.received_qty),
      accepted: acc.accepted + num(r.accepted_qty),
      rejNew: acc.rejNew + num(r.rej_new_qty),
    }),
    { received: 0, accepted: 0, rejNew: 0 },
  )

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1000 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '38%' }} />
          <col style={{ width: '31%' }} />
          <col style={{ width: '31%' }} />
        </colgroup>
        <tbody>
          {/* ── Banner ── */}
          <tr>
            <td className="border-2 border-black bg-slate-100 font-bold text-base px-3 py-2" colSpan={3}>
              <div className="flex items-center justify-between gap-3">
                <span className="w-24 flex-shrink-0" aria-hidden />
                <span className="flex-1 text-center">
                  {editable ? (
                    <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                      <span>GOODS RECEIVED NOTE</span>
                      <input
                        value={data.title}
                        onChange={(e) => onFieldChange?.('title', e.target.value)}
                        placeholder="Optional label (for reference only)"
                        className="bg-transparent outline-none border-b border-slate-400 text-black text-center placeholder:text-slate-400 font-normal text-sm w-56 max-w-[40vw]"
                      />
                    </span>
                  ) : data.title ? (
                    <span>GOODS RECEIVED NOTE - {data.title.toUpperCase()}</span>
                  ) : (
                    <span>GOODS RECEIVED NOTE</span>
                  )}
                </span>
                <span className="w-24 flex-shrink-0 flex items-center justify-end gap-1">
                  <img
                    src="/images/vithram-logo.png"
                    alt="Vithram logo"
                    className="w-8 h-8 object-contain"
                    crossOrigin="anonymous"
                  />
                  <span className="text-blue-700 italic font-bold text-xs">vithram</span>
                </span>
              </div>
            </td>
          </tr>

          {/* ── Supplier Name | PO.NO/DC.NO | GRN NO ── */}
          <tr>
            <td className={labelCell}>
              <span className="font-semibold">Supplier Name:</span>{' '}
              <CellInput value={data.supplier_name} editable={editable} placeholder="e.g. ABC Engineering Works" onChange={(v) => onFieldChange?.('supplier_name', v)} />
            </td>
            <td className={labelCell}>
              <span className="font-semibold">PO.NO/DC.NO:</span>{' '}
              <CellInput value={data.po_dc_no} editable={editable} placeholder="e.g. PO-2026-00012" onChange={(v) => onFieldChange?.('po_dc_no', v)} />
            </td>
            <td className={labelCell}>
              <span className="font-semibold">GRN NO</span>{' '}
              <CellInput value={data.grn_no} editable={editable} placeholder="e.g. GRN-2627-001" onChange={(v) => onFieldChange?.('grn_no', v)} />
            </td>
          </tr>

          {/* ── Invoice No/Date | (blank) | Date ── */}
          <tr>
            <td className={labelCell} colSpan={2}>
              <span className="font-semibold">Invoice No/Date:</span>{' '}
              <CellInput value={data.invoice_no_date} editable={editable} placeholder="e.g. INV-4521 dt.06.06.2026" onChange={(v) => onFieldChange?.('invoice_no_date', v)} />
            </td>
            <td className={labelCell}>
              <span className="font-semibold">Date</span>{' '}
              {editable ? (
                <input
                  type="date"
                  value={data.grn_date}
                  onChange={(e) => onFieldChange?.('grn_date', e.target.value)}
                  className={inputCls}
                />
              ) : (
                <span>{data.grn_date ? new Date(data.grn_date).toLocaleDateString('en-GB') : '\u00A0'}</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Line items */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '5%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '17%' }} />
          {editable && <col style={{ width: '5%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>S NO</td>
            <td className={headCell}>Process Description</td>
            <td className={headCell}>UOM</td>
            <td className={headCell}>RECEIVED QTY</td>
            <td className={headCell}>Accepted Qty</td>
            <td className={headCell}>REJ/NEW QTY</td>
            <td className={headCell}>STATUS</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center`}>{ri + 1}</td>
              <td className={bodyCell}>
                <CellInput value={row.process_description} editable={editable} placeholder="e.g. Turning & Facing" onChange={(v) => onRowChange?.(ri, 'process_description', v)} />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput value={row.uom} editable={editable} align="center" placeholder="Nos" onChange={(v) => onRowChange?.(ri, 'uom', v)} />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput value={row.received_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'received_qty', v)} />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput value={row.accepted_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'accepted_qty', v)} />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput value={row.rej_new_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'rej_new_qty', v)} />
              </td>
              <td className={bodyCell}>
                <CellInput value={row.status} editable={editable} align="center" placeholder="Accepted / Rejected" onChange={(v) => onRowChange?.(ri, 'status', v)} />
              </td>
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
          ))}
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
          <tr>
            <td className={headCell} colSpan={3}>TOTAL</td>
            <td className={`${bodyCell} text-center font-semibold`}>{totals.received || ''}</td>
            <td className={`${bodyCell} text-center font-semibold`}>{totals.accepted || ''}</td>
            <td className={`${bodyCell} text-center font-semibold`}>{totals.rejNew || ''}</td>
            <td className={bodyCell} colSpan={editable ? 2 : 1} />
          </tr>
        </tbody>
      </table>

      {/* Remark */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={labelCell}>REMARK</td>
          </tr>
          <tr>
            <td className={`${bodyCell} align-top`} style={{ height: 56 }}>
              <CellInput value={data.remark} editable={editable} multiline placeholder="Additional remarks about this receipt..." onChange={(v) => onFieldChange?.('remark', v)} />
            </td>
          </tr>

          {/* Footer — Received By / Inspected By / Approved By */}
          <tr>
            <td className="p-0">
              <table className="w-full border-collapse table-fixed">
                <colgroup>
                  <col style={{ width: '34%' }} />
                  <col style={{ width: '33%' }} />
                  <col style={{ width: '33%' }} />
                </colgroup>
                <tbody>
                  <tr>
                    <td className={labelCell}>RECEIVED BY</td>
                    <td className={labelCell}>INSPECTED BY</td>
                    <td className={labelCell}>APPROVED BY</td>
                  </tr>
                  <tr>
                    <td className={bodyCell} style={{ height: 36 }}>
                      <CellInput value={data.received_by} editable={editable} placeholder="Name" onChange={(v) => onFieldChange?.('received_by', v)} />
                    </td>
                    <td className={bodyCell}>
                      <CellInput value={data.inspected_by} editable={editable} placeholder="Name" onChange={(v) => onFieldChange?.('inspected_by', v)} />
                    </td>
                    <td className={bodyCell}>
                      <CellInput value={data.approved_by} editable={editable} placeholder="Name" onChange={(v) => onFieldChange?.('approved_by', v)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
