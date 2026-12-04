'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface TestReportProduct1Row {
  flow: string
  pressure: string
  current: string
  r_phase: string
  y_phase: string
  b_phase: string
  power: string
}

export interface TestReportProduct1Data {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  test_report_no: string
  report_date: string
  sd_no: string
  front_clearance: string
  pump_model: string
  back_clearance: string
  pump_sr_no: string
  impeller_diameter: string
  moc: string
  housing: string
  o_ring: string
  seal: string
  motor_sr_no: string
  full_closed_pressure: string
  hp_rpm: string
  inlet_pipe_size: string
  amps: string
  outlet_pipe_size: string

  rows: TestReportProduct1Row[]

  seal_installed: string
  seal_initial_startup: string
  seal_while_running: string
  seal_switch_off: string
  seal_start_stop: string
  noise_level: string

  checked_by: string
  inspected_by: string
}

export const EMPTY_TEST_REPORT_PRODUCT1_ROW: TestReportProduct1Row = {
  flow: '',
  pressure: '',
  current: '',
  r_phase: '',
  y_phase: '',
  b_phase: '',
  power: '',
}

const DEFAULT_ROW_COUNT = 25

export const EMPTY_TEST_REPORT_PRODUCT1: TestReportProduct1Data = {
  title: '',
  doc_no: 'TST/R/01',
  rev_no: '00',
  rev_date: '01.12.2022',

  test_report_no: '',
  report_date: '',
  sd_no: '',
  front_clearance: '',
  pump_model: '',
  back_clearance: '',
  pump_sr_no: '',
  impeller_diameter: '',
  moc: '',
  housing: '',
  o_ring: '',
  seal: '',
  motor_sr_no: '',
  full_closed_pressure: '',
  hp_rpm: '',
  inlet_pipe_size: '',
  amps: '',
  outlet_pipe_size: '',

  rows: Array.from({ length: DEFAULT_ROW_COUNT }, () => ({ ...EMPTY_TEST_REPORT_PRODUCT1_ROW })),

  seal_installed: '',
  seal_initial_startup: '',
  seal_while_running: '',
  seal_switch_off: '',
  seal_start_stop: '',
  noise_level: '',

  checked_by: '',
  inspected_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside TestReportProduct1Sheet would create a new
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

// Key/value spec rows in on-screen order (left label/value, right label/value),
// matching the paper form's two-column info grid exactly.
const SPEC_ROWS: Array<{
  leftLabel: string
  leftKey: keyof TestReportProduct1Data
  rightLabel: string
  rightKey: keyof TestReportProduct1Data
}> = [
  { leftLabel: 'Test Report No:', leftKey: 'test_report_no', rightLabel: 'Date:', rightKey: 'report_date' },
  { leftLabel: 'SD No:', leftKey: 'sd_no', rightLabel: 'Front Clearance:', rightKey: 'front_clearance' },
  { leftLabel: 'Pump Model:', leftKey: 'pump_model', rightLabel: 'Back Clearance:', rightKey: 'back_clearance' },
  { leftLabel: 'Pump Sr No:', leftKey: 'pump_sr_no', rightLabel: 'Impeller Diameter:', rightKey: 'impeller_diameter' },
  { leftLabel: 'MOC:', leftKey: 'moc', rightLabel: 'Housing:', rightKey: 'housing' },
  { leftLabel: 'O-Ring:', leftKey: 'o_ring', rightLabel: 'Seal:', rightKey: 'seal' },
  { leftLabel: 'Motor Sr No:', leftKey: 'motor_sr_no', rightLabel: 'Full Closed Pressure(Bar):', rightKey: 'full_closed_pressure' },
  { leftLabel: 'HP/RPM:', leftKey: 'hp_rpm', rightLabel: 'Inlet Pipe Dia X Thread Size:', rightKey: 'inlet_pipe_size' },
  { leftLabel: 'Amps:', leftKey: 'amps', rightLabel: 'Outlet Pipe Dia X Thread Size:', rightKey: 'outlet_pipe_size' },
]

// Leaf columns of the performance-readings table, matching the paper form.
const READING_COLUMNS: Array<{ key: keyof TestReportProduct1Row; label: string; width: string }> = [
  { key: 'flow', label: 'Flow(M\u00B3/hr)', width: '13%' },
  { key: 'pressure', label: 'Pressure (Bar) (MWC)', width: '13%' },
  { key: 'current', label: 'Current (Amps)', width: '12%' },
  { key: 'r_phase', label: 'R-Phase', width: '11%' },
  { key: 'y_phase', label: 'Y-Phase', width: '11%' },
  { key: 'b_phase', label: 'B-Phase', width: '11%' },
  { key: 'power', label: 'Power (Kw)', width: '12%' },
]

const SEAL_OBSERVATION_ROWS: Array<{ label: string; key: keyof TestReportProduct1Data }> = [
  { label: 'Installed', key: 'seal_installed' },
  { label: 'Initial Startup', key: 'seal_initial_startup' },
  { label: 'While Running', key: 'seal_while_running' },
  { label: 'Switch off', key: 'seal_switch_off' },
  { label: 'Start/Stop', key: 'seal_start_stop' },
]

/**
 * Renders the "TEST REPORT - PRODUCT 1" form (Doc No: TST/R/01) in the
 * exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the dark title banner, a two-column
 * key/value spec grid, a 25-row performance-readings table (S.No, Flow,
 * Pressure, Current, R/Y/B-Phase, Power), a Seal Observation block with
 * Noise Level, and Checked By / Inspected By signatures.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon on the
 * readings table so it can grow or shrink freely.
 */
export function TestReportProduct1Sheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: TestReportProduct1Data
  editable?: boolean
  onFieldChange?: (field: keyof Omit<TestReportProduct1Data, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof TestReportProduct1Row, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const readingCols = 1 + READING_COLUMNS.length + (editable ? 1 : 0) // S.No + readings + optional actions

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1200 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <tbody>
          {/* ── Header: logo | VITHRAM INDIA | doc control block ── */}
          <tr>
            <td className={`${cellBase} border-2 text-center`} style={{ width: '6%' }}>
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} style={{ width: '68%' }}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} style={{ width: '26%' }}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="TST/R/01"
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

          {/* ── Dark banner: TEST REPORT - PRODUCT 1 [- <title>] ── */}
          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2" colSpan={3}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>TEST REPORT - PRODUCT 1</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>TEST REPORT - PRODUCT 1 - {data.title.toUpperCase()}</span>
              ) : (
                <span>TEST REPORT - PRODUCT 1</span>
              )}
            </td>
          </tr>

          {/* ── Key/value spec grid ── */}
          {SPEC_ROWS.map((row) => (
            <tr key={row.leftKey}>
              <td className={labelCell} style={{ width: '17%' }}>{row.leftLabel}</td>
              <td className={bodyCell} style={{ width: '33%' }}>
                <CellInput
                  value={String(data[row.leftKey] ?? '')}
                  editable={editable}
                  onChange={(v) => onFieldChange?.(row.leftKey as keyof Omit<TestReportProduct1Data, 'rows'>, v)}
                />
              </td>
              <td className={labelCell} style={{ width: '20%' }}>{row.rightLabel}</td>
              <td className={bodyCell} style={{ width: '30%' }}>
                <CellInput
                  value={String(data[row.rightKey] ?? '')}
                  editable={editable}
                  onChange={(v) => onFieldChange?.(row.rightKey as keyof Omit<TestReportProduct1Data, 'rows'>, v)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Separate table so readings columns don't have to align with the 4-col spec grid above */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          {READING_COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          {editable && <col style={{ width: '5%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>S.No</td>
            {READING_COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>{col.label}</td>
            ))}
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center`}>{ri + 1}</td>
              {READING_COLUMNS.map((col) => (
                <td key={col.key} className={`${bodyCell} text-center`}>
                  <CellInput
                    value={row[col.key]}
                    editable={editable}
                    align="center"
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
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={readingCols}>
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

      {/* Seal Observation + Noise Level + signatures */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={labelCell} style={{ width: '20%' }}>Seal Observation</td>
            <td className={bodyCell} style={{ width: '30%' }} />
            <td className={labelCell} style={{ width: '20%' }}>Noise Level:</td>
            <td className={bodyCell} style={{ width: '30%' }}>
              <CellInput
                value={data.noise_level}
                editable={editable}
                onChange={(v) => onFieldChange?.('noise_level', v)}
              />
            </td>
          </tr>
          {SEAL_OBSERVATION_ROWS.map((row) => (
            <tr key={row.key}>
              <td className={labelCell}>{row.label}</td>
              <td className={bodyCell} colSpan={3}>
                <CellInput
                  value={String(data[row.key] ?? '')}
                  editable={editable}
                  onChange={(v) => onFieldChange?.(row.key as keyof Omit<TestReportProduct1Data, 'rows'>, v)}
                />
              </td>
            </tr>
          ))}
          <tr>
            <td className={labelCell}>Checked By:</td>
            <td className={bodyCell}>
              <CellInput
                value={data.checked_by}
                editable={editable}
                onChange={(v) => onFieldChange?.('checked_by', v)}
              />
            </td>
            <td className={labelCell}>Inspected By:</td>
            <td className={bodyCell}>
              <CellInput
                value={data.inspected_by}
                editable={editable}
                onChange={(v) => onFieldChange?.('inspected_by', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
