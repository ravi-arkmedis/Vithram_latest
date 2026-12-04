'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface MaterialInwardOutwardRow {
  dc_po_number: string
  dc_po_date: string
  supplier_name: string
  item: string
  supply_quantity: string
  grn_number: string
  grn_date: string
  received_quantity: string
  invoice_ref: string
  invoice_date_ref: string
  dc_ref_1: string
  dc_ref_2: string
  status: string
  remarks: string
}

export interface MaterialInwardOutwardRegisterData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string
  rows: MaterialInwardOutwardRow[]
}

export const EMPTY_MATERIAL_INWARD_OUTWARD_ROW: MaterialInwardOutwardRow = {
  dc_po_number: '',
  dc_po_date: '',
  supplier_name: '',
  item: '',
  supply_quantity: '',
  grn_number: '',
  grn_date: '',
  received_quantity: '',
  invoice_ref: '',
  invoice_date_ref: '',
  dc_ref_1: '',
  dc_ref_2: '',
  status: '',
  remarks: '',
}

export const EMPTY_MATERIAL_INWARD_OUTWARD_REGISTER: MaterialInwardOutwardRegisterData = {
  title: '',
  doc_no: 'STR/R/02',
  rev_no: '00',
  rev_date: '01.12.2022',
  rows: [{ ...EMPTY_MATERIAL_INWARD_OUTWARD_ROW }],
}

export const MATERIAL_INWARD_OUTWARD_STATUS_OPTIONS = [
  'UNDER PROCESSING',
  'GRN VERIFICATION',
  'INVOICE PENDING',
  'REJECTION',
  'COMPLETED',
] as const

/** Renders an ISO date as dd.mm.yyyy to match the printed form. */
export function formatMaterialInwardOutwardDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}.${mm}.${d.getFullYear()}`
}

const STATUS_BADGE_CLASS: Record<string, string> = {
  COMPLETED: 'bg-green-500 text-white',
  'INVOICE PENDING': 'bg-yellow-300 text-black',
  REJECTION: 'bg-red-500 text-white',
  'GRN VERIFICATION': 'bg-slate-400 text-white',
  'UNDER PROCESSING': 'bg-white text-black border border-slate-400',
}

const cellBase = 'border border-black px-1.5 py-1.5 text-black text-[10.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[10.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside MaterialInwardOutwardRegisterSheet would create a
 * new component type on every keystroke, making React unmount/remount
 * the <input> and drop focus after a single character.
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
  const alignCls = align === 'center' ? 'text-center' : ''
  if (!editable) {
    return (
      <span className={`${alignCls} whitespace-pre-wrap block`}>
        {type === 'date' ? formatMaterialInwardOutwardDMY(value) || '\u00A0' : value || '\u00A0'}
      </span>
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

function StatusCell({
  value,
  editable,
  onChange,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
}) {
  if (!editable) {
    return value ? (
      <span
        className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${STATUS_BADGE_CLASS[value] || 'bg-white text-black border border-slate-400'
          }`}
      >
        {value}
      </span>
    ) : (
      <span>&nbsp;</span>
    )
  }
  return (
    <select
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      className="w-full bg-transparent outline-none text-[10.5px] text-black"
    >
      <option value="">Select...</option>
      {MATERIAL_INWARD_OUTWARD_STATUS_OPTIONS.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  )
}

// Leaf columns in on-screen order, matching the paper form exactly.
const COLUMNS: Array<{
  key: keyof MaterialInwardOutwardRow
  label: string
  width: string
  type?: 'text' | 'date'
  align?: 'left' | 'center'
}> = [
  { key: 'dc_po_number', label: 'VITHRAM DC/PO NUMBER', width: '11%' },
  { key: 'dc_po_date', label: 'VITHRAM DC/PO Date', width: '7%', type: 'date', align: 'center' },
  { key: 'supplier_name', label: 'Supplier Name', width: '11%' },
  { key: 'item', label: 'Item', width: '16%' },
  { key: 'supply_quantity', label: "Supply Quantity No's", width: '7%', align: 'center' },
  { key: 'grn_number', label: 'GRN NUMBER', width: '7%', align: 'center' },
  { key: 'grn_date', label: 'GRN Date', width: '7%', type: 'date', align: 'center' },
  { key: 'received_quantity', label: "Received Quantity No's", width: '7%', align: 'center' },
  { key: 'invoice_ref', label: 'Invoice Ref', width: '8%', align: 'center' },
  { key: 'invoice_date_ref', label: 'Invoice Date Ref', width: '7%', type: 'date', align: 'center' },
  { key: 'dc_ref_1', label: 'DC Ref-1', width: '6%', align: 'center' },
  { key: 'dc_ref_2', label: 'DC Ref-2', width: '6%', align: 'center' },
]

const STATUS_LEGEND: Array<{ label: string; className: string }> = [
  { label: 'COMPLETED', className: 'bg-green-500 text-white' },
  { label: 'INVOICE PENDING', className: 'bg-yellow-300 text-black' },
  { label: 'REJECTION', className: 'bg-red-500 text-white' },
  { label: 'GRN VERIFICATION', className: 'bg-slate-400 text-white' },
  { label: 'UNDER PROCESSING', className: 'bg-white text-black border border-slate-400' },
]

/**
 * Renders the "MATERIAL INWARD & OUTWARD REGISTER" form (Doc No: STR/R/02)
 * in the exact bordered-table layout of the paper original — logo /
 * VITHRAM INDIA / doc-control block, the status colour legend, the dark
 * title banner, and the flat data table of DC/PO details through Status
 * and Remarks.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely. The Status column is always a controlled
 * dropdown so saved values line up with the colour legend.
 */
export function MaterialInwardOutwardRegisterSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: MaterialInwardOutwardRegisterData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<MaterialInwardOutwardRegisterData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof MaterialInwardOutwardRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  // Every leaf column + Status + Remarks + trailing action column when editable.
  const totalCols = COLUMNS.length + 2 + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1500 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          {COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          <col style={{ width: '7%' }} />
          <col style={{ width: '9%' }} />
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={totalCols - 4}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={3}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="STR/R/02"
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

          {/* ── Status colour legend ── */}
          <tr>
            <td className={`${cellBase} font-semibold`} colSpan={totalCols}>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10.5px] font-bold">Status Legend:</span>
                {STATUS_LEGEND.map((item) => (
                  <span
                    key={item.label}
                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${item.className}`}
                  >
                    {item.label}
                  </span>
                ))}
              </div>
            </td>
          </tr>

          {/* ── Dark banner: MATERIAL INWARD & OUTWARD REGISTER [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>MATERIAL INWARD &amp; OUTWARD REGISTER</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>MATERIAL INWARD &amp; OUTWARD REGISTER - {data.title.toUpperCase()}</span>
              ) : (
                <span>MATERIAL INWARD &amp; OUTWARD REGISTER</span>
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
            <td className={headCell}>Status</td>
            <td className={headCell}>Remarks</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: flat rows, one per DC/PO line item ── */}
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
              <td className={`${bodyCell} text-center`}>
                <StatusCell
                  value={row.status}
                  editable={editable}
                  onChange={(v) => onRowChange?.(ri, 'status', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.remarks}
                  editable={editable}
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
