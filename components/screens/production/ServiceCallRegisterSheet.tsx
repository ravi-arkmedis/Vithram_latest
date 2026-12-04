'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface ServiceCallRow {
  // Call details
  date: string
  customer_name: string
  item_name: string
  specification: string
  nature_of_problems: string
  // Product Received Details
  dc_no: string
  product_received_date: string
  qty: string
  warranty_status: string
  // If Post Warranty
  service_person_name: string
  service_report_ref: string
  post_warranty_inv_no: string
  post_warranty_date: string
  // If Under Warranty
  service_centre_name: string
  our_dc_no: string
  under_warranty_date: string
  // Supplied Details
  service_ref_no: string
  received_date: string
  our_inv_no: string
  supplied_date: string
}

export interface ServiceCallRegisterData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string
  rows: ServiceCallRow[]
}

export const EMPTY_SERVICE_CALL_ROW: ServiceCallRow = {
  date: '',
  customer_name: '',
  item_name: '',
  specification: '',
  nature_of_problems: '',
  dc_no: '',
  product_received_date: '',
  qty: '',
  warranty_status: '',
  service_person_name: '',
  service_report_ref: '',
  post_warranty_inv_no: '',
  post_warranty_date: '',
  service_centre_name: '',
  our_dc_no: '',
  under_warranty_date: '',
  service_ref_no: '',
  received_date: '',
  our_inv_no: '',
  supplied_date: '',
}

export const EMPTY_SERVICE_CALL_REGISTER: ServiceCallRegisterData = {
  title: '',
  doc_no: 'SER/R/01',
  rev_no: '00',
  rev_date: '01.12.2022',
  rows: [{ ...EMPTY_SERVICE_CALL_ROW }],
}

/** Renders an ISO date as dd-mm-yyyy to match the printed form. */
export function formatServiceCallDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}-${mm}-${d.getFullYear()}`
}

const cellBase = 'border border-black px-1.5 py-1.5 text-black text-[10.5px] align-middle leading-snug break-words'
const groupHeadCell = `${cellBase} font-bold text-center bg-slate-200`
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[10.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside the sheet component would create a new component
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
        {type === 'date' ? formatServiceCallDMY(value) || '\u00A0' : value || '\u00A0'}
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
// `group` marks which grouped header band a column belongs to.
const COLUMNS: Array<{
  key: keyof ServiceCallRow
  label: string
  group: 'call' | 'received' | 'post' | 'under' | 'supplied'
  width: string
  type?: 'text' | 'date'
  align?: 'left' | 'center'
  placeholder?: string
}> = [
  { key: 'date', label: 'Date', group: 'call', width: '5.5%', type: 'date', align: 'center' },
  { key: 'customer_name', label: 'Customer Name', group: 'call', width: '8%' },
  { key: 'item_name', label: 'Item Name', group: 'call', width: '7%' },
  { key: 'specification', label: 'Specification', group: 'call', width: '7%' },
  { key: 'nature_of_problems', label: 'Nature of Problems', group: 'call', width: '10%' },

  { key: 'dc_no', label: 'Dc No', group: 'received', width: '5.5%', align: 'center' },
  { key: 'product_received_date', label: 'Date', group: 'received', width: '5.5%', type: 'date', align: 'center' },
  { key: 'qty', label: 'Qty', group: 'received', width: '4%', placeholder: '0', align: 'center' },
  { key: 'warranty_status', label: 'Under warranty / post warranty', group: 'received', width: '7%', align: 'center' },

  { key: 'service_person_name', label: 'Service Person Name', group: 'post', width: '7%' },
  { key: 'service_report_ref', label: 'Service Report Ref.', group: 'post', width: '6%' },
  { key: 'post_warranty_inv_no', label: 'Inv.No', group: 'post', width: '5%', align: 'center' },
  { key: 'post_warranty_date', label: 'Date', group: 'post', width: '5.5%', type: 'date', align: 'center' },

  { key: 'service_centre_name', label: 'Service Centre Name', group: 'under', width: '7%' },
  { key: 'our_dc_no', label: 'Our DC.No', group: 'under', width: '5.5%', align: 'center' },
  { key: 'under_warranty_date', label: 'Date', group: 'under', width: '5.5%', type: 'date', align: 'center' },

  { key: 'service_ref_no', label: 'Service Ref.no', group: 'supplied', width: '5.5%', align: 'center' },
  { key: 'received_date', label: 'Recevd date:', group: 'supplied', width: '5.5%', type: 'date', align: 'center' },
  { key: 'our_inv_no', label: 'Our Inv.No', group: 'supplied', width: '5.5%', align: 'center' },
  { key: 'supplied_date', label: 'Date', group: 'supplied', width: '5.5%', type: 'date', align: 'center' },
]

const GROUPS: Array<{ key: 'call' | 'received' | 'post' | 'under' | 'supplied'; label: string }> = [
  { key: 'call', label: 'Call details' },
  { key: 'received', label: 'Product Received Details' },
  { key: 'post', label: 'If Post Warranty' },
  { key: 'under', label: 'If Under Warranty' },
  { key: 'supplied', label: 'Supplied Details' },
]

/**
 * Renders the "SERVICE CALL REGISTER" form (Doc No: SER/R/01) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA /
 * doc-control block, the dark "SERVICE CALL REGISTER" banner, the grouped
 * header bands (Call details / Product Received Details / If Post Warranty
 * / If Under Warranty / Supplied Details), and the flat data table with a
 * leading S.No column.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely.
 */
export function ServiceCallRegisterSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: ServiceCallRegisterData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<ServiceCallRegisterData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof ServiceCallRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  // Leading S.No column + every leaf column + trailing action column when editable.
  const totalCols = 1 + COLUMNS.length + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1500 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '3%' }} />
          {COLUMNS.map((c) => (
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={14}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - 15)}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="SER/R/01"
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

          {/* ── Dark banner: SERVICE CALL REGISTER [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>SERVICE CALL REGISTER</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>SERVICE CALL REGISTER - {data.title.toUpperCase()}</span>
              ) : (
                <span>SERVICE CALL REGISTER</span>
              )}
            </td>
          </tr>

          {/* ── Grouped section headers ── */}
          <tr>
            <td className={groupHeadCell} rowSpan={2}>
              S.No
            </td>
            {GROUPS.map((g) => {
              const span = COLUMNS.filter((c) => c.group === g.key).length
              return (
                <td key={g.key} className={groupHeadCell} colSpan={span}>
                  {g.label}
                </td>
              )
            })}
            {editable && <td className={groupHeadCell} rowSpan={2} aria-label="Row actions" />}
          </tr>

          {/* ── Column headers ── */}
          <tr>
            {COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>
                {col.label}
              </td>
            ))}
          </tr>

          {/* ── Body: flat rows, one per service call entry ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center font-semibold`}>{ri + 1}</td>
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
        </tbody>
      </table>
    </div>
  )
}
