'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface DrawingRow {
  part_name: string
  part_number: string
  drawing_number: string
  rev_no: string
  rev_date: string
  remarks: string
}

export interface DrawingListData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string
  // Flat list — every row gets its own S.No (index + 1) so the number
  // always increases as rows are added, one row per drawing.
  rows: DrawingRow[]
  prepared_by: string
  approved_by: string
}

export const EMPTY_DRAWING_ROW: DrawingRow = {
  part_name: '',
  part_number: '',
  drawing_number: '',
  rev_no: '',
  rev_date: '',
  remarks: '',
}

export const EMPTY_DRAWING_LIST: DrawingListData = {
  title: '',
  doc_no: 'DES/D/02',
  rev_no: '00',
  rev_date: '01.12.2022',
  rows: [{ ...EMPTY_DRAWING_ROW }],
  prepared_by: '',
  approved_by: '',
}

/** Renders an ISO date as dd-mm-yyyy to match the printed form. */
export function formatDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}-${mm}-${d.getFullYear()}`
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[12px] align-middle'
// Header/label cells must wrap rather than use whitespace-nowrap: inside a
// table-fixed layout nowrap makes a long label overflow its cell and overlap
// the neighbouring column (the same bug fixed on the Flash Report sheet).
const headCell = `${cellBase} font-bold text-center bg-slate-100 leading-snug break-words`
const bodyCell = `${cellBase} bg-white break-words`
const inputCls = 'w-full bg-transparent outline-none text-[12px] text-black'

/**
 * Module-scope so the component identity is stable across renders. Declaring
 * this inside DrawingListSheet would create a new component type on every
 * keystroke, making React unmount/remount the <input> and drop focus after a
 * single character — the exact bug previously fixed on the other sheets.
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
        {type === 'date' ? formatDMY(value) || '\u00A0' : value || '\u00A0'}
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

const COLUMNS: Array<{ label: string; width: string }> = [
  { label: 'S.No', width: '6%' },
  { label: 'Part Name', width: '28%' },
  { label: 'Part number', width: '13%' },
  { label: 'Drawing number', width: '16%' },
  { label: 'Rev.No', width: '8%' },
  { label: 'Rev.Date', width: '14%' },
  { label: 'Remarks', width: '15%' },
]

/**
 * Renders the "LIST OF DRAWINGS" form in the exact bordered-table layout of
 * the paper original (Doc No: DES/D/02).
 *
 * `editable` swaps every cell between plain text (used for viewing, printing
 * and PDF/Excel download of a saved list) and a live input (used while
 * filling in a new list). When editable, the "Add Row" button and per-row
 * trash icon let the user add or remove rows dynamically — the S.No column
 * always reflects the row's position (index + 1), so it increases every
 * time a row is added.
 */
export function DrawingListSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: DrawingListData
  editable?: boolean
  onFieldChange?: (
    field: 'title' | 'prepared_by' | 'approved_by' | 'doc_no' | 'rev_no' | 'rev_date',
    value: string,
  ) => void
  onRowChange?: (rowIndex: number, field: keyof DrawingRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = COLUMNS.length + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 860 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          {COLUMNS.map((c) => (
            <col key={c.label} style={{ width: c.width }} />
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
            <td
              className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`}
              colSpan={3}
            >
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={totalCols - 4}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">
                      DOC NO :
                    </td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="DES/D/02"
                        align="center"
                        onChange={(v) => onFieldChange?.('doc_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">
                      REV NO :
                    </td>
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
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">
                      REV DATE :
                    </td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.rev_date}
                        editable={editable}
                        placeholder="01.12.2022"
                        align="center"
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: LIST OF DRAWINGS - <title> ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center">
                  <span>LIST OF DRAWINGS -</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="TWIN SCREW SIZE 2"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-bold uppercase"
                  />
                </span>
              ) : (
                <span>LIST OF DRAWINGS - {data.title.toUpperCase()}</span>
              )}
            </td>
          </tr>

          {/* ── Column headers ── */}
          <tr>
            {COLUMNS.map((c) => (
              <td key={c.label} className={headCell}>
                {c.label}
              </td>
            ))}
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: flat rows, S.No = index + 1 always increases ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
              <td className={bodyCell}>
                <CellInput
                  value={row.part_name}
                  editable={editable}
                  placeholder="Part name"
                  onChange={(v) => onRowChange?.(ri, 'part_name', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.part_number}
                  editable={editable}
                  placeholder="-"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'part_number', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.drawing_number}
                  editable={editable}
                  placeholder="TS-DSH-403"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'drawing_number', v)}
                />
              </td>
              <td className={`${bodyCell} text-center font-semibold`}>
                <CellInput
                  value={row.rev_no}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'rev_no', v)}
                />
              </td>
              <td className={`${bodyCell} text-center font-semibold`}>
                <CellInput
                  value={row.rev_date}
                  editable={editable}
                  type="date"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'rev_date', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.remarks}
                  editable={editable}
                  placeholder="-"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'remarks', v)}
                />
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

          {/* ── Add a new row — always gets the next S.No ── */}
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={totalCols}>
                <button
                  type="button"
                  onClick={onAddRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[12px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
              </td>
            </tr>
          )}

          {/* ── Footer: Prepared By / Approved By ── */}
          <tr>
            <td className={`${headCell} border-t-2`} colSpan={2}>
              Prepared By
            </td>
            <td className={`${bodyCell} border-t-2`} colSpan={2}>
              <CellInput
                value={data.prepared_by}
                editable={editable}
                placeholder="Prepared by"
                onChange={(v) => onFieldChange?.('prepared_by', v)}
              />
            </td>
            <td className={`${headCell} border-t-2`} colSpan={1}>
              Approved By
            </td>
            <td className={`${bodyCell} border-t-2`} colSpan={totalCols - 5}>
              <CellInput
                value={data.approved_by}
                editable={editable}
                placeholder="Approved by"
                onChange={(v) => onFieldChange?.('approved_by', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
