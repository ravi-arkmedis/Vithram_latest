'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface IncomingInspectionRow {
  parameters: string
  specification: string
  method_of_inspection: string
  obs_1: string
  obs_2: string
  obs_3: string
  obs_4: string
  obs_5: string
  remarks: string
}

export interface IncomingInspectionData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  supplier_name: string
  process_name: string
  date: string
  part_no_drg_no: string
  dc_no_invoice_no: string
  dc_date_invoice_date: string
  part_name: string
  quantity_received: string
  sample_size: string

  rows: IncomingInspectionRow[]

  status: '' | 'accepted' | 'rejected' | 'conditionally_accepted'
  inspected_by: string
  approved_by: string
}

export const EMPTY_INCOMING_INSPECTION_ROW: IncomingInspectionRow = {
  parameters: '',
  specification: '',
  method_of_inspection: '',
  obs_1: '',
  obs_2: '',
  obs_3: '',
  obs_4: '',
  obs_5: '',
  remarks: '',
}

const DEFAULT_ROW_COUNT = 12

export const EMPTY_INCOMING_INSPECTION: IncomingInspectionData = {
  title: '',
  doc_no: 'QCD/R/02',
  rev_no: '00',
  rev_date: '01.12.2022',

  supplier_name: '',
  process_name: '',
  date: '',
  part_no_drg_no: '',
  dc_no_invoice_no: '',
  dc_date_invoice_date: '',
  part_name: '',
  quantity_received: '',
  sample_size: '',

  rows: Array.from({ length: DEFAULT_ROW_COUNT }, () => ({ ...EMPTY_INCOMING_INSPECTION_ROW })),

  status: '',
  inspected_by: '',
  approved_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside IncomingInspectionReportSheet would create a new
 * component type on every keystroke, making React unmount/remount the
 * <input> and drop focus after a single character.
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  align = 'left',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  align?: 'left' | 'center'
}) {
  if (!editable) {
    return <span className={align === 'center' ? 'block text-center' : ''}>{value || '\u00A0'}</span>
  }
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${align === 'center' ? 'text-center' : ''}`}
    />
  )
}

// Key/value header rows in on-screen order, matching the paper form's
// 4-row / 2-pair grid exactly.
const HEADER_ROWS: Array<
  Array<{ label: string; key: keyof Omit<IncomingInspectionData, 'rows'> }>
> = [
  [
    { label: 'Supplier Name:', key: 'supplier_name' },
    { label: 'Process Name :', key: 'process_name' },
    { label: 'Date:', key: 'date' },
  ],
  [
    { label: 'Part No. / DRG No.:', key: 'part_no_drg_no' },
    { label: 'D.C. No. / Invoice No.:', key: 'dc_no_invoice_no' },
    { label: 'D.C. Date / Invoice Date:', key: 'dc_date_invoice_date' },
  ],
  [
    { label: 'Part Name :', key: 'part_name' },
    { label: 'Quantity Received:', key: 'quantity_received' },
    { label: 'Sample Size:', key: 'sample_size' },
  ],
]

const OBSERVATION_COLUMNS: Array<{ key: keyof IncomingInspectionRow; label: string }> = [
  { key: 'obs_1', label: '1' },
  { key: 'obs_2', label: '2' },
  { key: 'obs_3', label: '3' },
  { key: 'obs_4', label: '4' },
  { key: 'obs_5', label: '5' },
]

const STATUS_OPTIONS: Array<{ key: 'accepted' | 'rejected' | 'conditionally_accepted'; label: string }> = [
  { key: 'accepted', label: 'ACCEPTED' },
  { key: 'rejected', label: 'REJECTED' },
  { key: 'conditionally_accepted', label: 'CONDITIONALLY ACCEPTED' },
]

/**
 * Renders the "INCOMING INSPECTION REPORT" form (Doc No: QCD/R/02) in the
 * exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the dark title banner, a 3-row / 3-pair
 * key/value header grid, a flat table of S.No, Parameters,
 * Specification, Method of Inspection and Observation columns 1-5 with
 * Remarks, and the Accepted / Rejected / Conditionally Accepted status
 * with Inspected By / Approved By signatures.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the
 * table can grow or shrink freely.
 */
export function IncomingInspectionReportSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: IncomingInspectionData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<IncomingInspectionData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof IncomingInspectionRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = 4 + OBSERVATION_COLUMNS.length + 1 + (editable ? 1 : 0) // S.No + Parameters + Specification + Method + obs x5 + Remarks

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1300 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '31%' }} />
          <col style={{ width: '31%' }} />
          <col style={{ width: '32%' }} />
        </colgroup>
        <tbody>
          {/* ── Header: logo | VITHRAM INDIA | doc control block ── */}
          <tr>
            <td className={`${cellBase} border-2 text-center`}>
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
            <td className={`${cellBase} border-2 p-0`}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="QCD/R/02"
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

          {/* ── Dark banner: INCOMING INSPECTION REPORT [- <title>] ── */}
          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2" colSpan={4}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>INCOMING INSPECTION REPORT</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>INCOMING INSPECTION REPORT - {data.title.toUpperCase()}</span>
              ) : (
                <span>INCOMING INSPECTION REPORT</span>
              )}
            </td>
          </tr>

          {/* ── Key/value header grid: 3 rows x 3 label/value pairs ── */}
          {HEADER_ROWS.map((pairRow, pri) => (
            <tr key={pri}>
              {pairRow.map((pair) => (
                <React.Fragment key={pair.key}>
                  <td className={labelCell}>{pair.label}</td>
                  <td className={bodyCell}>
                    <CellInput
                      value={String(data[pair.key] ?? '')}
                      editable={editable}
                      onChange={(v) => onFieldChange?.(pair.key, v)}
                    />
                  </td>
                </React.Fragment>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Separate table so the observation columns don't have to align with the 4-col header grid above */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '4%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '16%' }} />
          <col style={{ width: '14%' }} />
          {OBSERVATION_COLUMNS.map((c) => (
            <col key={c.key} style={{ width: '6%' }} />
          ))}
          <col style={{ width: '13%' }} />
          {editable && <col style={{ width: '4%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell} rowSpan={2}>S.No</td>
            <td className={headCell} rowSpan={2}>Parameters</td>
            <td className={headCell} rowSpan={2}>Specification</td>
            <td className={headCell} rowSpan={2}>Method of Inspection</td>
            <td className={headCell} colSpan={OBSERVATION_COLUMNS.length}>Observation</td>
            <td className={headCell} rowSpan={2}>Remarks</td>
            {editable && <td className={headCell} rowSpan={2} aria-label="Row actions" />}
          </tr>
          <tr>
            {OBSERVATION_COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>{col.label}</td>
            ))}
          </tr>

          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center`}>{ri + 1}</td>
              <td className={bodyCell}>
                <CellInput
                  value={row.parameters}
                  editable={editable}
                  onChange={(v) => onRowChange?.(ri, 'parameters', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.specification}
                  editable={editable}
                  onChange={(v) => onRowChange?.(ri, 'specification', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.method_of_inspection}
                  editable={editable}
                  onChange={(v) => onRowChange?.(ri, 'method_of_inspection', v)}
                />
              </td>
              {OBSERVATION_COLUMNS.map((col) => (
                <td key={col.key} className={`${bodyCell} text-center`}>
                  <CellInput
                    value={row[col.key]}
                    editable={editable}
                    align="center"
                    onChange={(v) => onRowChange?.(ri, col.key, v)}
                  />
                </td>
              ))}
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

          {/* ── Status + signatures ── */}
          <tr>
            <td className={bodyCell} colSpan={totalCols}>
              <div className="flex items-center gap-6 flex-wrap justify-center py-1">
                {STATUS_OPTIONS.map((opt) => (
                  <label key={opt.key} className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
                    {editable ? (
                      <input
                        type="checkbox"
                        checked={data.status === opt.key}
                        onChange={() => onFieldChange?.('status', data.status === opt.key ? '' : opt.key)}
                        className="w-3.5 h-3.5 accent-slate-700"
                      />
                    ) : (
                      <span className="w-3.5 h-3.5 border border-black inline-block text-center leading-3 text-[9px]">
                        {data.status === opt.key ? '✓' : ''}
                      </span>
                    )}
                    {opt.label}
                  </label>
                ))}
              </div>
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={2}>Inspected By:</td>
            <td className={bodyCell} colSpan={Math.ceil((totalCols - 4) / 2)}>
              <CellInput
                value={data.inspected_by}
                editable={editable}
                onChange={(v) => onFieldChange?.('inspected_by', v)}
              />
            </td>
            <td className={labelCell} colSpan={2}>Approved By:</td>
            <td className={bodyCell} colSpan={Math.max(1, totalCols - 4 - Math.ceil((totalCols - 4) / 2))}>
              <CellInput
                value={data.approved_by}
                editable={editable}
                onChange={(v) => onFieldChange?.('approved_by', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={`${bodyCell} text-[10px] italic text-slate-600`} colSpan={totalCols}>
              ALL DIMENSIONS ARE IN mm
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
