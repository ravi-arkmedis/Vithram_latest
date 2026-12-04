'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface InprocessInspectionRow {
  description: string
  drg_specification: string
  inspection_method: string
  first_off_1: string
  first_off_2: string
  obs_1: string
  obs_2: string
  obs_3: string
  obs_4: string
  obs_5: string
  obs_6: string
  obs_7: string
  obs_8: string
  obs_9: string
  obs_10: string
}

export interface InprocessInspectionData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  date: string
  part_no_name: string
  production_qty: string
  jo_wo_ref_no: string
  shift: string
  tool_no_drawing_no: string
  accepted_qty: string
  operator_name: string
  machine_name_no: string
  process_name_no: string
  rejection_qty: string
  rework_qty: string

  dimensional_rows: InprocessInspectionRow[]
  visual_rows: InprocessInspectionRow[]

  inspection_result: string
  operator_sign: string
  production_ic_sign: string
  qc_ic_sign: string
  remarks: string
  status: '' | 'accepted' | 'ca' | 'rejected'
}

export const EMPTY_INPROCESS_INSPECTION_ROW: InprocessInspectionRow = {
  description: '',
  drg_specification: '',
  inspection_method: '',
  first_off_1: '',
  first_off_2: '',
  obs_1: '',
  obs_2: '',
  obs_3: '',
  obs_4: '',
  obs_5: '',
  obs_6: '',
  obs_7: '',
  obs_8: '',
  obs_9: '',
  obs_10: '',
}

const DEFAULT_ROW_COUNT = 6

export const EMPTY_INPROCESS_INSPECTION: InprocessInspectionData = {
  title: '',
  doc_no: 'QCD/R/03',
  rev_no: '00',
  rev_date: '01.12.2022',

  date: '',
  part_no_name: '',
  production_qty: '',
  jo_wo_ref_no: '',
  shift: '',
  tool_no_drawing_no: '',
  accepted_qty: '',
  operator_name: '',
  machine_name_no: '',
  process_name_no: '',
  rejection_qty: '',
  rework_qty: '',

  dimensional_rows: Array.from({ length: DEFAULT_ROW_COUNT }, () => ({ ...EMPTY_INPROCESS_INSPECTION_ROW })),
  visual_rows: Array.from({ length: DEFAULT_ROW_COUNT }, () => ({ ...EMPTY_INPROCESS_INSPECTION_ROW })),

  inspection_result: '',
  operator_sign: '',
  production_ic_sign: '',
  qc_ic_sign: '',
  remarks: '',
  status: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
const inputCls = 'w-full bg-transparent outline-none text-[11px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside InprocessInspectionReportSheet would create a new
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
// 3-row / 4-pair grid exactly.
const HEADER_ROWS: Array<
  Array<{ label: string; key: keyof Omit<InprocessInspectionData, 'dimensional_rows' | 'visual_rows'> }>
> = [
  [
    { label: 'Date', key: 'date' },
    { label: 'Part No & Name', key: 'part_no_name' },
    { label: 'Production Qty', key: 'production_qty' },
    { label: 'JO / WO Ref No :', key: 'jo_wo_ref_no' },
  ],
  [
    { label: 'Shift', key: 'shift' },
    { label: 'Tool No/ drawing no', key: 'tool_no_drawing_no' },
    { label: 'Accepted Qty', key: 'accepted_qty' },
    { label: 'Operator Name', key: 'operator_name' },
  ],
  [
    { label: 'Machine Name /No', key: 'machine_name_no' },
    { label: 'Process Name & No', key: 'process_name_no' },
    { label: 'Rejection Qty', key: 'rejection_qty' },
    { label: 'Rework Qty', key: 'rework_qty' },
  ],
]

const FIRST_OFF_COLUMNS: Array<{ key: keyof InprocessInspectionRow; label: string }> = [
  { key: 'first_off_1', label: '1' },
  { key: 'first_off_2', label: '2' },
]

const OBSERVATION_COLUMNS: Array<{ key: keyof InprocessInspectionRow; label: string }> = [
  { key: 'obs_1', label: '1' },
  { key: 'obs_2', label: '2' },
  { key: 'obs_3', label: '3' },
  { key: 'obs_4', label: '4' },
  { key: 'obs_5', label: '5' },
  { key: 'obs_6', label: '6' },
  { key: 'obs_7', label: '7' },
  { key: 'obs_8', label: '8' },
  { key: 'obs_9', label: '9' },
  { key: 'obs_10', label: '10' },
]

const STATUS_OPTIONS: Array<{ key: 'accepted' | 'ca' | 'rejected'; label: string }> = [
  { key: 'accepted', label: 'ACCEPTED' },
  { key: 'ca', label: 'CA' },
  { key: 'rejected', label: 'REJECTED' },
]

function InspectionRowGroup({
  section,
  rows,
  editable,
  totalCols,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  section: 'dimensional_rows' | 'visual_rows'
  rows: InprocessInspectionRow[]
  editable: boolean
  totalCols: number
  onRowChange?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number, field: keyof InprocessInspectionRow, value: string) => void
  onAddRow?: (section: 'dimensional_rows' | 'visual_rows') => void
  onRemoveRow?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number) => void
}) {
  return (
    <>
      <tr>
        <td
          className="border border-black bg-slate-700 text-white font-bold text-center text-[12px] px-2 py-1.5 uppercase"
          colSpan={totalCols}
        >
          {section === 'dimensional_rows' ? 'Dimensional Inspection' : 'Visual Inspection'}
        </td>
      </tr>
      {rows.map((row, ri) => (
        <tr key={ri}>
          <td className={`${bodyCell} text-center`}>{ri + 1}</td>
          <td className={bodyCell}>
            <CellInput
              value={row.description}
              editable={editable}
              onChange={(v) => onRowChange?.(section, ri, 'description', v)}
            />
          </td>
          <td className={bodyCell}>
            <CellInput
              value={row.drg_specification}
              editable={editable}
              onChange={(v) => onRowChange?.(section, ri, 'drg_specification', v)}
            />
          </td>
          <td className={bodyCell}>
            <CellInput
              value={row.inspection_method}
              editable={editable}
              onChange={(v) => onRowChange?.(section, ri, 'inspection_method', v)}
            />
          </td>
          {FIRST_OFF_COLUMNS.map((col) => (
            <td key={col.key} className={`${bodyCell} text-center`}>
              <CellInput
                value={row[col.key]}
                editable={editable}
                align="center"
                onChange={(v) => onRowChange?.(section, ri, col.key, v)}
              />
            </td>
          ))}
          {OBSERVATION_COLUMNS.map((col) => (
            <td key={col.key} className={`${bodyCell} text-center`}>
              <CellInput
                value={row[col.key]}
                editable={editable}
                align="center"
                onChange={(v) => onRowChange?.(section, ri, col.key, v)}
              />
            </td>
          ))}
          {editable && (
            <td className={`${bodyCell} text-center p-1`}>
              <button
                type="button"
                title="Remove this row"
                onClick={() => onRemoveRow?.(section, ri)}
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
              onClick={() => onAddRow?.(section)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Row
            </button>
          </td>
        </tr>
      )}
    </>
  )
}

/**
 * Renders the "INPROCESS INSPECTION REPORT" form (Doc No: QCD/R/03) in the
 * exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the dark title banner, a 3-row / 4-pair
 * key/value header grid, a Dimensional Inspection and a Visual
 * Inspection section (each with Sl.No, Description, Drg.Specification,
 * Inspection Method, 1st Off Inspection x2 and Observations x10
 * columns), an Inspection Result row, and the Operator/Production
 * I.C/QC I.C sign-off block with a Status of Inspection selector.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with per-section "Add Row" buttons and a per-row trash icon
 * so each inspection section can grow or shrink independently.
 */
export function InprocessInspectionReportSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: InprocessInspectionData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<InprocessInspectionData, 'dimensional_rows' | 'visual_rows'>, value: string) => void
  onRowChange?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number, field: keyof InprocessInspectionRow, value: string) => void
  onAddRow?: (section: 'dimensional_rows' | 'visual_rows') => void
  onRemoveRow?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number) => void
}) {
  const fixedCols = 4 // Sl.No, Description, Drg.Specification, Inspection Method
  const totalCols = fixedCols + FIRST_OFF_COLUMNS.length + OBSERVATION_COLUMNS.length + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1500 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '17%' }} />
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
            <td className={`${cellBase} border-2 p-0`} colSpan={2}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="QCD/R/03"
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

          {/* ── Dark banner: INPROCESS INSPECTION REPORT [- <title>] ── */}
          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2" colSpan={5}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>INPROCESS INSPECTION REPORT</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>INPROCESS INSPECTION REPORT - {data.title.toUpperCase()}</span>
              ) : (
                <span>INPROCESS INSPECTION REPORT</span>
              )}
            </td>
          </tr>

          {/* ── Key/value header grid: 3 rows x 4 label/value pairs ── */}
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

      {/* Separate table so the inspection columns don't have to align with the 5-col header grid above */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '3%' }} />
          <col style={{ width: '15%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: '10%' }} />
          {FIRST_OFF_COLUMNS.map((c) => (
            <col key={c.key} style={{ width: '5%' }} />
          ))}
          {OBSERVATION_COLUMNS.map((c) => (
            <col key={c.key} style={{ width: '4%' }} />
          ))}
          {editable && <col style={{ width: '4%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell} rowSpan={2}>Sl. No</td>
            <td className={headCell} rowSpan={2}>Description</td>
            <td className={headCell} rowSpan={2}>Drg.Specification</td>
            <td className={headCell} rowSpan={2}>Inspection Method</td>
            <td className={headCell} colSpan={FIRST_OFF_COLUMNS.length}>1st Off Inspection</td>
            <td className={headCell} colSpan={OBSERVATION_COLUMNS.length}>Observations</td>
            {editable && <td className={headCell} rowSpan={2} aria-label="Row actions" />}
          </tr>
          <tr>
            {FIRST_OFF_COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>{col.label}</td>
            ))}
            {OBSERVATION_COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>{col.label}</td>
            ))}
          </tr>

          <InspectionRowGroup
            section="dimensional_rows"
            rows={data.dimensional_rows}
            editable={editable}
            totalCols={totalCols}
            onRowChange={onRowChange}
            onAddRow={onAddRow}
            onRemoveRow={onRemoveRow}
          />
          <InspectionRowGroup
            section="visual_rows"
            rows={data.visual_rows}
            editable={editable}
            totalCols={totalCols}
            onRowChange={onRowChange}
            onAddRow={onAddRow}
            onRemoveRow={onRemoveRow}
          />

          {/* ── Inspection Result ── */}
          <tr>
            <td className={labelCell} colSpan={4}>Inspection Result</td>
            <td className={bodyCell} colSpan={totalCols - 4}>
              <CellInput
                value={data.inspection_result}
                editable={editable}
                onChange={(v) => onFieldChange?.('inspection_result', v)}
              />
            </td>
          </tr>

          {/* ── Sign-off + Status of Inspection ── */}
          <tr>
            <td className={labelCell} colSpan={2}>Operator Sign</td>
            <td className={bodyCell} colSpan={4}>
              <CellInput
                value={data.operator_sign}
                editable={editable}
                onChange={(v) => onFieldChange?.('operator_sign', v)}
              />
            </td>
            <td className={labelCell} colSpan={3}>Status of Inspection</td>
            <td className={bodyCell} colSpan={Math.max(1, totalCols - 9)}>
              <div className="flex items-center justify-center gap-4 flex-wrap">
                {STATUS_OPTIONS.map((opt) => (
                  <label key={opt.key} className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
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
            <td className={labelCell} colSpan={2}>Production I/C Sign</td>
            <td className={bodyCell} colSpan={3}>
              <CellInput
                value={data.production_ic_sign}
                editable={editable}
                onChange={(v) => onFieldChange?.('production_ic_sign', v)}
              />
            </td>
            <td className={labelCell} colSpan={2}>QC I/C Sign</td>
            <td className={bodyCell} colSpan={3}>
              <CellInput
                value={data.qc_ic_sign}
                editable={editable}
                onChange={(v) => onFieldChange?.('qc_ic_sign', v)}
              />
            </td>
            <td className={labelCell}>Remarks:</td>
            <td className={bodyCell} colSpan={Math.max(1, totalCols - 11)}>
              <CellInput
                value={data.remarks}
                editable={editable}
                onChange={(v) => onFieldChange?.('remarks', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
