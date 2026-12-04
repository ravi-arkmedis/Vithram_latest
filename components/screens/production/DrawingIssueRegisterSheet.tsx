'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface DrawingIssueRegisterRow {
  part_name: string
  drawing_no: string
  rev_date: string
  issued_by: string
  issued_date: string
  remarks: string
}

export interface DrawingIssueRegisterData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  rows: DrawingIssueRegisterRow[]
}

export const EMPTY_DRAWING_ISSUE_REGISTER_ROW: DrawingIssueRegisterRow = {
  part_name: '',
  drawing_no: '',
  rev_date: '',
  issued_by: '',
  issued_date: '',
  remarks: '',
}

export const EMPTY_DRAWING_ISSUE_REGISTER: DrawingIssueRegisterData = {
  title: '',
  doc_no: 'DES/R/09',
  rev_no: '00',
  rev_date: '05.05.2023',
  rows: [{ ...EMPTY_DRAWING_ISSUE_REGISTER_ROW }],
}

/** Renders an ISO date as dd/mm/yyyy to match the printed form. */
export function formatDrawingIssueRegisterDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getFullYear()}`
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-700 text-white`
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders — see
 * ListOfStandardsSheet for why this must not be declared inline.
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
        {type === 'date' ? formatDrawingIssueRegisterDMY(value) || '\u00A0' : value || '\u00A0'}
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

// Leaf columns in on-screen order, matching the paper form exactly.
const COLUMNS: Array<{ key: keyof DrawingIssueRegisterRow; label: string; width: string; type?: 'text' | 'date'; align?: 'left' | 'center' }> = [
  { key: 'part_name', label: 'PART NAME', width: '20%' },
  { key: 'drawing_no', label: 'DRAWING NO', width: '18%' },
  { key: 'rev_date', label: 'REV DATE', width: '13%', type: 'date', align: 'center' },
  { key: 'issued_by', label: 'ISSUED BY', width: '15%' },
  { key: 'issued_date', label: 'ISSUED DATE', width: '13%', type: 'date', align: 'center' },
  { key: 'remarks', label: 'Remarks', width: '16%' },
]

/**
 * Renders the "DRAWING ISSUE REGISTER" form (Doc No: DES/R/09) in the
 * exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the "DRAWING ISSUE REGISTER" banner, and the
 * flat register table (Part Name, Drawing No, Rev Date, Issued By,
 * Issued Date, Remarks).
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely. No placeholder drawing data is pre-filled —
 * every sheet starts blank.
 */
export function DrawingIssueRegisterSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: DrawingIssueRegisterData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<DrawingIssueRegisterData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof DrawingIssueRegisterRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = 1 + COLUMNS.length + (editable ? 1 : 0) // + S.no column (+ row actions)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1000 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '5%' }} />
          {COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          {editable && <col style={{ width: '5%' }} />}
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={2}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - 3)}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="DES/R/09"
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
                        placeholder="05.05.2023"
                        align="center"
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: DRAWING ISSUE REGISTER [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>DRAWING ISSUE REGISTER</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>DRAWING ISSUE REGISTER - {data.title.toUpperCase()}</span>
              ) : (
                <span>DRAWING ISSUE REGISTER</span>
              )}
            </td>
          </tr>

          {/* ── Column headers ── */}
          <tr>
            <td className={headCell}>S.NO</td>
            {COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>
                {col.label}
              </td>
            ))}
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: flat rows, one per drawing ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
              {COLUMNS.map((col) => (
                <td key={col.key} className={col.align === 'center' ? `${bodyCell} text-center` : bodyCell}>
                  <CellInput
                    value={row[col.key]}
                    editable={editable}
                    type={col.type}
                    align={col.align}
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
        </tbody>
      </table>
    </div>
  )
}
