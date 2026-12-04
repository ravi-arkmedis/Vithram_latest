'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface NCRegisterRow {
  nc_no: string
  date: string
  grn_ref_no: string
  supplier_name: string
  item_received_from: string
  part_name_drawing_no: string
  total_quantity: string
  ncq: string
  nature_of_nonconformance: string
  rework_qty: string
  reject_qty: string
  ca_qty: string
  rw_qty_status: string
  ref_no: string
  status: string
}

export interface NCRegisterData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string
  rows: NCRegisterRow[]
}

export const EMPTY_NC_REGISTER_ROW: NCRegisterRow = {
  nc_no: '',
  date: '',
  grn_ref_no: '',
  supplier_name: '',
  item_received_from: '',
  part_name_drawing_no: '',
  total_quantity: '',
  ncq: '',
  nature_of_nonconformance: '',
  rework_qty: '',
  reject_qty: '',
  ca_qty: '',
  rw_qty_status: '',
  ref_no: '',
  status: '',
}

export const EMPTY_NC_REGISTER: NCRegisterData = {
  title: '',
  doc_no: 'QCD/R/05',
  rev_no: '00',
  rev_date: '01.12.2022',
  rows: [{ ...EMPTY_NC_REGISTER_ROW }],
}

/** Renders an ISO date as dd.mm.yyyy to match the printed form. */
export function formatNCRegisterDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}.${mm}.${d.getFullYear()}`
}

const cellBase = 'border border-black px-1.5 py-1.5 text-black text-[10.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const reworkHeadCell = `${cellBase} font-bold text-center bg-yellow-300`
const rejectHeadCell = `${cellBase} font-bold text-center bg-red-400 text-white`
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[10.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside NCRegisterSheet would create a new component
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
  multiline = false,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
  align?: 'left' | 'center'
  multiline?: boolean
}) {
  const alignCls = align === 'center' ? 'text-center' : ''
  if (!editable) {
    return (
      <span className={`${alignCls} whitespace-pre-wrap block`}>
        {type === 'date' ? formatNCRegisterDMY(value) || '\u00A0' : value || '\u00A0'}
      </span>
    )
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
      type={type}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${alignCls}`}
    />
  )
}

// Leaf columns in on-screen order, matching the paper form exactly.
// Rework/Reject/CA are rendered separately as the "Disposition" group.
const LEFT_COLUMNS: Array<{
  key: keyof NCRegisterRow
  label: string
  width: string
  type?: 'text' | 'date'
  align?: 'left' | 'center'
  multiline?: boolean
}> = [
  { key: 'nc_no', label: 'NC.No', width: '4%', align: 'center' },
  { key: 'date', label: 'Date', width: '6%', type: 'date', align: 'center' },
  { key: 'grn_ref_no', label: 'GRN REF.No', width: '6%', align: 'center' },
  { key: 'supplier_name', label: 'SUPPLIER Name / HOUSE', width: '9%', multiline: true },
  { key: 'item_received_from', label: 'ITEM RECEIVED FROM', width: '8%', multiline: true },
  { key: 'part_name_drawing_no', label: 'Part Name & Drawing No.', width: '9%', multiline: true },
  { key: 'total_quantity', label: 'Total Quantity', width: '5%', align: 'center' },
  { key: 'ncq', label: 'NCQ', width: '4%', align: 'center' },
  { key: 'nature_of_nonconformance', label: 'Nature of Nonconformance', width: '20%', multiline: true },
]

const RIGHT_COLUMNS: Array<{
  key: keyof NCRegisterRow
  label: string
  width: string
  align?: 'left' | 'center'
  multiline?: boolean
}> = [
  { key: 'rw_qty_status', label: 'RW Qty Status', width: '9%', multiline: true },
  { key: 'ref_no', label: 'Ref. No', width: '7%', multiline: true },
  { key: 'status', label: 'Status', width: '6%', align: 'center' },
]

/**
 * Renders the "INTERNAL & SUPPLIER NC REGISTER" form (Doc No: QCD/R/05)
 * in the exact bordered-table layout of the paper original — logo /
 * VITHRAM INDIA / doc-control block, the dark title banner, the grouped
 * "Disposition" header (Rework / Reject / CA), and the flat data table.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely.
 */
export function NCRegisterSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: NCRegisterData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<NCRegisterData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof NCRegisterRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  // Left leaf columns + 3 disposition columns (Rework/Reject/CA) + right leaf columns + trailing action column.
  const totalCols = LEFT_COLUMNS.length + 3 + RIGHT_COLUMNS.length + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1600 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          {LEFT_COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          <col style={{ width: '3%' }} />
          <col style={{ width: '3%' }} />
          <col style={{ width: '3%' }} />
          {RIGHT_COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          {editable && <col style={{ width: '3%' }} />}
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={LEFT_COLUMNS.length + 3 - 2}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - (LEFT_COLUMNS.length + 3 - 1))}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="QCD/R/05"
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

          {/* ── Dark banner: INTERNAL & SUPPLIER NC REGISTER [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>INTERNAL &amp; SUPPLIER NC REGISTER</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>INTERNAL &amp; SUPPLIER NC REGISTER - {data.title.toUpperCase()}</span>
              ) : (
                <span>INTERNAL &amp; SUPPLIER NC REGISTER</span>
              )}
            </td>
          </tr>

          {/* ── Grouped section header row ── */}
          <tr>
            {LEFT_COLUMNS.map((col) => (
              <td key={col.key} className={headCell} rowSpan={2}>
                {col.label}
              </td>
            ))}
            <td className={headCell} colSpan={3}>
              Disposition
            </td>
            {RIGHT_COLUMNS.map((col) => (
              <td key={col.key} className={headCell} rowSpan={2}>
                {col.label}
              </td>
            ))}
            {editable && <td className={headCell} rowSpan={2} aria-label="Row actions" />}
          </tr>

          {/* ── Disposition sub-headers ── */}
          <tr>
            <td className={reworkHeadCell}>Rework</td>
            <td className={rejectHeadCell}>Reject</td>
            <td className={headCell}>CA</td>
          </tr>

          {/* ── Body: flat rows, one per NC entry ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              {LEFT_COLUMNS.map((col) => (
                <td key={col.key} className={col.align === 'center' ? `${bodyCell} text-center` : bodyCell}>
                  <CellInput
                    value={row[col.key]}
                    editable={editable}
                    type={col.type}
                    align={col.align}
                    multiline={col.multiline}
                    onChange={(v) => onRowChange?.(ri, col.key, v)}
                  />
                </td>
              ))}
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.rework_qty}
                  editable={editable}
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'rework_qty', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.reject_qty}
                  editable={editable}
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'reject_qty', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.ca_qty}
                  editable={editable}
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'ca_qty', v)}
                />
              </td>
              {RIGHT_COLUMNS.map((col) => (
                <td key={col.key} className={col.align === 'center' ? `${bodyCell} text-center` : bodyCell}>
                  <CellInput
                    value={row[col.key]}
                    editable={editable}
                    align={col.align}
                    multiline={col.multiline}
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
