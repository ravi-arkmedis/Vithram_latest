'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface HydroTestPressureRow {
  pressure_bar: string
  time_duration: string
  remarks: string
}

export interface HydroTestData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  pump_model: string
  pump_type: string
  total_qty: string
  inspected_qty: string
  spec: string
  time_duration_spec: string

  rows: HydroTestPressureRow[]

  remarks: string
  special: string
  tested_by: string
}

export const EMPTY_HYDRO_TEST_ROW: HydroTestPressureRow = {
  pressure_bar: '',
  time_duration: '',
  remarks: '',
}

const DEFAULT_ROW_COUNT = 5

export const EMPTY_HYDRO_TEST: HydroTestData = {
  title: '',
  doc_no: 'TST/R/02',
  rev_no: '00',
  rev_date: '01.12.2022',

  pump_model: '',
  pump_type: '',
  total_qty: '',
  inspected_qty: '',
  spec: '',
  time_duration_spec: '',

  rows: Array.from({ length: DEFAULT_ROW_COUNT }, () => ({ ...EMPTY_HYDRO_TEST_ROW })),

  remarks: '',
  special: '',
  tested_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
const inputCls = 'w-full bg-transparent outline-none text-[11px] text-black'

/** Module-scope so the component identity is stable across renders — see InprocessInspectionReportSheet for why. */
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

function CellTextarea({
  value,
  editable,
  onChange,
  rows = 3,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  rows?: number
}) {
  if (!editable) {
    return <span className="whitespace-pre-wrap block min-h-[3.5em]">{value || '\u00A0'}</span>
  }
  return (
    <textarea
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      rows={rows}
      className={`${inputCls} resize-none`}
    />
  )
}

const INFO_PAIR_ROWS: Array<
  Array<{ label: string; key: keyof Omit<HydroTestData, 'rows'> }>
> = [
  [
    { label: 'Pump Model:', key: 'pump_model' },
    { label: 'Pump Type:', key: 'pump_type' },
  ],
  [
    { label: 'Total Qty:', key: 'total_qty' },
    { label: 'Inspected Qty:', key: 'inspected_qty' },
  ],
  [
    { label: 'Spec', key: 'spec' },
    { label: 'Time Duration', key: 'time_duration_spec' },
  ],
]

/**
 * Renders the "TEST REPORT - HYDRO TEST" form (Doc No: TST/R/02) in the
 * exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the dark title banner, a Pump Model/Type,
 * Total/Inspected Qty and Spec/Time Duration key-value grid, a
 * "Testing Medium - Water" banner, a Sl.No/Pressure(Bar)/Time
 * Duration/Remarks table, and the Remarks/Special/Tested By footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon for the
 * pressure schedule table.
 */
export function HydroTestReportSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: HydroTestData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<HydroTestData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof HydroTestPressureRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 900 }}>
      {/* ── Doc-control header + title banner ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '17%' }} />
        </colgroup>
        <tbody>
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
            <td className={`${cellBase} border-2 p-0`} colSpan={2}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="TST/R/02"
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

          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2" colSpan={5}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>TEST REPORT - HYDRO TEST</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>TEST REPORT - HYDRO TEST - {data.title.toUpperCase()}</span>
              ) : (
                <span>TEST REPORT - HYDRO TEST</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Pump Model/Type, Qty, Spec/Time Duration key-value grid ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
        </colgroup>
        <tbody>
          {INFO_PAIR_ROWS.map((pairRow, pri) => (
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
          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-[12px] px-2 py-1.5 uppercase" colSpan={4}>
              Testing Medium - Water
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Pressure schedule table ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '8%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '22%' }} />
          <col style={{ width: editable ? '42%' : '50%' }} />
          {editable && <col style={{ width: '8%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>S.No</td>
            <td className={headCell}>Pressure (Bar)</td>
            <td className={headCell}>Time Duration</td>
            <td className={headCell}>Remarks</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center`}>{ri + 1}</td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.pressure_bar}
                  editable={editable}
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'pressure_bar', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.time_duration}
                  editable={editable}
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'time_duration', v)}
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
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={5}>
                <button
                  type="button"
                  onClick={() => onAddRow?.()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* ── Remarks / Special / Tested By footer ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '75%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Remarks:</td>
            <td className={bodyCell}>
              <CellTextarea value={data.remarks} editable={editable} onChange={(v) => onFieldChange?.('remarks', v)} rows={2} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Special:</td>
            <td className={bodyCell}>
              <CellTextarea value={data.special} editable={editable} onChange={(v) => onFieldChange?.('special', v)} rows={3} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Tested By:</td>
            <td className={bodyCell}>
              <CellInput value={data.tested_by} editable={editable} onChange={(v) => onFieldChange?.('tested_by', v)} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
