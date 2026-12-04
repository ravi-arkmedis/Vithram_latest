'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface MaterialIssueRegisterRow {
  date: string
  requested_by: string
  department: string
  purpose: string
  raw_material_description: string
  required_quantity: string
  issued_quantity: string
  issued_by: string
  received_by: string
}

export interface MaterialIssueRegisterData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string
  rows: MaterialIssueRegisterRow[]
}

export const EMPTY_MATERIAL_ISSUE_REGISTER_ROW: MaterialIssueRegisterRow = {
  date: '',
  requested_by: '',
  department: '',
  purpose: '',
  raw_material_description: '',
  required_quantity: '',
  issued_quantity: '',
  issued_by: '',
  received_by: '',
}

export const EMPTY_MATERIAL_ISSUE_REGISTER: MaterialIssueRegisterData = {
  title: '',
  doc_no: 'STR/R/04',
  rev_no: '00',
  rev_date: '01.12.2022',
  rows: [{ ...EMPTY_MATERIAL_ISSUE_REGISTER_ROW }],
}

/** Renders an ISO date as dd-mm-yyyy to match the printed form. */
export function formatMaterialIssueRegisterDMY(iso: string) {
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
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside MaterialIssueRegisterSheet would create a new
 * component type on every keystroke, making React unmount/remount the
 * <input> and drop focus after a single character.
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
        {type === 'date' ? formatMaterialIssueRegisterDMY(value) || '\u00A0' : value || '\u00A0'}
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
const COLUMNS: Array<{
  key: keyof MaterialIssueRegisterRow
  label: string
  width: string
  type?: 'text' | 'date'
  align?: 'left' | 'center'
}> = [
  { key: 'date', label: 'Date', width: '8%', type: 'date', align: 'center' },
  { key: 'requested_by', label: 'Requested By', width: '11%' },
  { key: 'department', label: 'Department', width: '10%' },
  { key: 'purpose', label: 'Purpose', width: '12%' },
  { key: 'raw_material_description', label: 'Raw Material Description', width: '21%' },
  { key: 'required_quantity', label: 'Required Quantity', width: '10%', align: 'center' },
  { key: 'issued_quantity', label: 'Issued Quantity', width: '10%', align: 'center' },
  { key: 'issued_by', label: 'Issued By', width: '9%' },
  { key: 'received_by', label: 'Received By', width: '9%' },
]

/**
 * Renders the "MATERIAL REQUISITION CUM ISSUE REGISTER" form (Doc No:
 * STR/R/04) in the exact bordered-table layout of the paper original —
 * logo / VITHRAM INDIA / doc-control block, the dark title banner, and a
 * flat table of Date, Requested By, Department, Purpose, Raw Material
 * Description, Required Quantity, Issued Quantity, Issued By, Received
 * By.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely.
 */
export function MaterialIssueRegisterSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: MaterialIssueRegisterData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<MaterialIssueRegisterData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof MaterialIssueRegisterRow, value: string) => void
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
                        placeholder="STR/R/04"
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

          {/* ── Dark banner: MATERIAL REQUISITION CUM ISSUE REGISTER [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>MATERIAL REQUISITION CUM ISSUE REGISTER</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>MATERIAL REQUISITION CUM ISSUE REGISTER - {data.title.toUpperCase()}</span>
              ) : (
                <span>MATERIAL REQUISITION CUM ISSUE REGISTER</span>
              )}
            </td>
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

          {/* ── Body: flat rows, one per requisition/issue entry ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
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
