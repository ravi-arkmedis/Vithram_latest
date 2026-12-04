'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface StockRegisterRow {
  date: string
  opening_balance: string
  grn_no: string
  receipt_batch_no: string
  receipt_quantity: string
  issue_ref_no: string
  issue_quantity: string
  closing_balance: string
  sign: string
  remarks: string
}

export interface StockRegisterData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  item_desc: string
  uom: string
  msl: string

  prepared_by: string
  reviewed_by: string
  approved_by: string

  rows: StockRegisterRow[]
}

export const EMPTY_STOCK_REGISTER_ROW: StockRegisterRow = {
  date: '',
  opening_balance: '',
  grn_no: '',
  receipt_batch_no: '',
  receipt_quantity: '',
  issue_ref_no: '',
  issue_quantity: '',
  closing_balance: '',
  sign: '',
  remarks: '',
}

export const EMPTY_STOCK_REGISTER: StockRegisterData = {
  title: '',
  doc_no: 'STR/R/01',
  rev_no: '00',
  rev_date: '18.05.2023',
  item_desc: '',
  uom: '',
  msl: '',
  prepared_by: '',
  reviewed_by: '',
  approved_by: '',
  rows: [{ ...EMPTY_STOCK_REGISTER_ROW }],
}

/** Renders an ISO date as dd-mm-yyyy to match the printed form. */
export function formatStockRegisterDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}-${mm}-${d.getFullYear()}`
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-white`
const valueCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside StockRegisterSheet would create a new component
 * type on every keystroke, making React unmount/remount the <input> and
 * drop focus after a single character.
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  type = 'text',
  align = 'left',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
  align?: 'left' | 'center'
}) {
  if (!editable) {
    return (
      <span className={align === 'center' ? 'block text-center' : ''}>
        {type === 'date' ? formatStockRegisterDMY(value) || '\u00A0' : value || '\u00A0'}
      </span>
    )
  }
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${align === 'center' ? 'text-center' : ''}`}
    />
  )
}

// Leaf columns in on-screen order, matching the paper form exactly. Some
// carry a `group` label ("RECEIPT" / "ISSUE") rendered as a merged cell
// spanning their sibling in the row above.
const COLUMNS: Array<{
  key: keyof StockRegisterRow
  label: string
  group?: string
  width: string
  type?: 'text' | 'date'
  placeholder?: string
  align?: 'left' | 'center'
}> = [
  { key: 'date', label: 'Date', width: '9%', type: 'date', align: 'center' },
  { key: 'opening_balance', label: 'Opening Balance', width: '10%', align: 'center' },
  { key: 'grn_no', label: 'GRN No.', width: '11%', align: 'center' },
  { key: 'receipt_batch_no', label: 'Batch No.', group: 'RECEIPT', width: '10%', align: 'center' },
  { key: 'receipt_quantity', label: 'Quantity', group: 'RECEIPT', width: '9%', align: 'center' },
  { key: 'issue_ref_no', label: 'Ref.#', group: 'ISSUE', width: '10%', align: 'center' },
  { key: 'issue_quantity', label: 'Quantity', group: 'ISSUE', width: '9%', align: 'center' },
  { key: 'closing_balance', label: 'Closing Balance', width: '10%', align: 'center' },
  { key: 'sign', label: 'Sign.', width: '9%', align: 'center' },
  { key: 'remarks', label: 'Remarks', width: '13%' },
]

/**
 * Renders the "STOCK REGISTER" form (Doc No: STR/R/01) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA /
 * doc-control block, the dark "STOCK REGISTER" banner, the Item Desc /
 * U.O.M. / MSL info row, the grouped RECEIPT/ISSUE table (Date, Opening
 * Balance, GRN No., Batch No., Quantity, Ref.#, Quantity, Closing
 * Balance, Sign., Remarks), and the Prepared By / Reviewed By /
 * Approved By footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely.
 */
export function StockRegisterSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: StockRegisterData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<StockRegisterData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof StockRegisterRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = COLUMNS.length + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1200 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          {COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          {editable && <col style={{ width: '4%' }} />}
        </colgroup>
        <tbody>
          {/* ── Header: logo | VITHRAM INDIA | doc control block ── */}
          <tr>
            <td className={`${cellBase} border-2 text-center`} colSpan={1}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-6 h-6 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-[10px]">vithram</span>
              </div>
            </td>
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={6}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - 7)}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="STR/R/01"
                        align="center"
                        onChange={(v) => onFieldChange?.('doc_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.rev_no}
                        editable={editable}
                        placeholder="00"
                        align="center"
                        onChange={(v) => onFieldChange?.('rev_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV DATE :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.rev_date}
                        editable={editable}
                        placeholder="18.05.2023"
                        align="center"
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: STOCK REGISTER [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>STOCK REGISTER</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>STOCK REGISTER - {data.title.toUpperCase()}</span>
              ) : (
                <span>STOCK REGISTER</span>
              )}
            </td>
          </tr>

          {/* ── Item Desc / U.O.M. / MSL info row ── */}
          <tr>
            <td className={labelCell} colSpan={1}>
              Item
              <br />
              Desc.:
            </td>
            <td className={valueCell} colSpan={4}>
              <CellInput
                value={data.item_desc}
                editable={editable}
                placeholder="e.g. Drive Shaft - Size 1 /VVR 050 - MOC"
                onChange={(v) => onFieldChange?.('item_desc', v)}
              />
            </td>
            <td className={labelCell} colSpan={2}>
              U.O.M.
            </td>
            <td className={valueCell} colSpan={1}>
              <CellInput
                value={data.uom}
                editable={editable}
                placeholder="Nos"
                align="center"
                onChange={(v) => onFieldChange?.('uom', v)}
              />
            </td>
            <td className={labelCell} colSpan={1}>
              MSL
            </td>
            <td className={valueCell} colSpan={Math.max(1, totalCols - 9)}>
              <CellInput
                value={data.msl}
                editable={editable}
                placeholder="500"
                align="center"
                onChange={(v) => onFieldChange?.('msl', v)}
              />
            </td>
          </tr>

          {/* ── Column group headers: RECEIPT / ISSUE spans ── */}
          <tr>
            {(() => {
              const cells: React.ReactNode[] = []
              let i = 0
              while (i < COLUMNS.length) {
                const col = COLUMNS[i]
                if (col.group) {
                  let span = 0
                  let j = i
                  while (j < COLUMNS.length && COLUMNS[j].group === col.group) {
                    span++
                    j++
                  }
                  cells.push(
                    <td key={`group-${col.group}`} className={headCell} colSpan={span}>
                      {col.group}
                    </td>,
                  )
                  i = j
                } else {
                  cells.push(<td key={`group-blank-${col.key}`} className={`${headCell} bg-slate-100`} />)
                  i++
                }
              }
              if (editable) cells.push(<td key="group-blank-actions" className={`${headCell} bg-slate-100`} />)
              return cells
            })()}
          </tr>

          {/* ── Column headers ── */}
          <tr>
            {COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>
                {col.label}
              </td>
            ))}
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: flat rows, one per stock movement entry ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              {COLUMNS.map((col) => (
                <td key={col.key} className={col.align === 'center' ? `${bodyCell} text-center` : bodyCell}>
                  <CellInput
                    value={row[col.key]}
                    editable={editable}
                    type={col.type}
                    align={col.align}
                    placeholder={col.placeholder}
                    onChange={(v) => onRowChange?.(ri, col.key, v)}
                  />
                </td>
              ))}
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

          {/* ── Add a new row ── */}
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={totalCols}>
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

          {/* ── Footer: Prepared By | Reviewed By | Approved By ── */}
          <tr>
            <td className={labelCell} colSpan={1}>
              Prepared By
            </td>
            <td className={valueCell} colSpan={2}>
              <CellInput
                value={data.prepared_by}
                editable={editable}
                placeholder="Name"
                onChange={(v) => onFieldChange?.('prepared_by', v)}
              />
            </td>
            <td className={labelCell} colSpan={1}>
              Reviewed By
            </td>
            <td className={valueCell} colSpan={2}>
              <CellInput
                value={data.reviewed_by}
                editable={editable}
                placeholder="Name"
                onChange={(v) => onFieldChange?.('reviewed_by', v)}
              />
            </td>
            <td className={labelCell} colSpan={1}>
              Approved By
            </td>
            <td className={valueCell} colSpan={Math.max(1, totalCols - 7)}>
              <CellInput
                value={data.approved_by}
                editable={editable}
                placeholder="Name"
                onChange={(v) => onFieldChange?.('approved_by', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
