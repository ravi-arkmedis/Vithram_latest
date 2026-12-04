'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface FinalInspectionRow {
  parameter: string
  specification: string
  method: string
  obs_1: string
  obs_2: string
  obs_3: string
  obs_4: string
  obs_5: string
  result: string
}

export interface FinalInspectionData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  customer: string
  po_oc_no: string
  inv_no: string
  part_name: string
  part_no: string
  inv_date: string
  date_of_inspection: string
  sample_size: string

  dimensional_rows: FinalInspectionRow[]
  visual_rows: FinalInspectionRow[]

  nc_accepted_qty: string
  nc_rejected_qty: string
  nc_rework_qty: string
  result_status: '' | 'accepted' | 'rejected' | 'suspected'

  inspector_sign: string
  approval_sign: string
  remarks: string
}

export const EMPTY_FINAL_INSPECTION_ROW: FinalInspectionRow = {
  parameter: '',
  specification: '',
  method: '',
  obs_1: '',
  obs_2: '',
  obs_3: '',
  obs_4: '',
  obs_5: '',
  result: '',
}

const DEFAULT_DIMENSIONAL_ROW_COUNT = 5
const DEFAULT_VISUAL_ROW_COUNT = 4

export const EMPTY_FINAL_INSPECTION: FinalInspectionData = {
  title: '',
  doc_no: 'QCD/R/04',
  rev_no: '00',
  rev_date: '01.12.2022',

  customer: '',
  po_oc_no: '',
  inv_no: '',
  part_name: '',
  part_no: '',
  inv_date: '',
  date_of_inspection: '',
  sample_size: '',

  dimensional_rows: Array.from({ length: DEFAULT_DIMENSIONAL_ROW_COUNT }, () => ({ ...EMPTY_FINAL_INSPECTION_ROW })),
  visual_rows: Array.from({ length: DEFAULT_VISUAL_ROW_COUNT }, () => ({ ...EMPTY_FINAL_INSPECTION_ROW })),

  nc_accepted_qty: '',
  nc_rejected_qty: '',
  nc_rework_qty: '',
  result_status: '',

  inspector_sign: '',
  approval_sign: '',
  remarks: '',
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

const HEADER_ROWS: Array<
  Array<{ label: string; key: keyof Omit<FinalInspectionData, 'dimensional_rows' | 'visual_rows'> }>
> = [
  [
    { label: 'Customer :', key: 'customer' },
    { label: 'PO / OC No :', key: 'po_oc_no' },
    { label: 'Inv no :', key: 'inv_no' },
  ],
  [
    { label: 'Part Name :', key: 'part_name' },
    { label: 'Part No :', key: 'part_no' },
    { label: 'Inv Date :', key: 'inv_date' },
  ],
]

const OBSERVATION_COLUMNS: Array<{ key: keyof FinalInspectionRow; label: string }> = [
  { key: 'obs_1', label: '1' },
  { key: 'obs_2', label: '2' },
  { key: 'obs_3', label: '3' },
  { key: 'obs_4', label: '4' },
  { key: 'obs_5', label: '5' },
]

const RESULT_OPTIONS: Array<{ key: 'accepted' | 'rejected' | 'suspected'; label: string }> = [
  { key: 'accepted', label: 'Accepted' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'suspected', label: 'Suspected' },
]

function InspectionRowGroup({
  section,
  title,
  rows,
  editable,
  totalCols,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  section: 'dimensional_rows' | 'visual_rows'
  title: string
  rows: FinalInspectionRow[]
  editable: boolean
  totalCols: number
  onRowChange?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number, field: keyof FinalInspectionRow, value: string) => void
  onAddRow?: (section: 'dimensional_rows' | 'visual_rows') => void
  onRemoveRow?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number) => void
}) {
  return (
    <>
      <tr>
        <td
          className="border border-black bg-slate-700 text-white font-bold text-left text-[12px] px-2 py-1.5 uppercase"
          colSpan={totalCols}
        >
          {title}
        </td>
      </tr>
      {rows.map((row, ri) => (
        <tr key={ri}>
          <td className={`${bodyCell} text-center`}>{ri + 1}</td>
          <td className={bodyCell}>
            <CellInput
              value={row.parameter}
              editable={editable}
              onChange={(v) => onRowChange?.(section, ri, 'parameter', v)}
            />
          </td>
          <td className={bodyCell}>
            <CellInput
              value={row.specification}
              editable={editable}
              onChange={(v) => onRowChange?.(section, ri, 'specification', v)}
            />
          </td>
          <td className={bodyCell}>
            <CellInput
              value={row.method}
              editable={editable}
              onChange={(v) => onRowChange?.(section, ri, 'method', v)}
            />
          </td>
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
          <td className={bodyCell}>
            <CellInput
              value={row.result}
              editable={editable}
              onChange={(v) => onRowChange?.(section, ri, 'result', v)}
            />
          </td>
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
 * Renders the "FINAL INSPECTION REPORT" form (Doc No: QCD/R/04) in the
 * exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the dark title banner, a Customer/PO-OC
 * No/Inv No and Part Name/Part No/Inv Date/Date of Inspection/Sample Size
 * header grid, an A) Dimensional Inspection and a B) Visual section (each
 * with Sl.No, Parameters, Specification, Method of Inspection,
 * Observation x5 and Result columns), an NC Details/Result block, and
 * the Inspector/Approval sign-off row.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with per-section "Add Row" buttons and a per-row trash icon.
 */
export function FinalInspectionReportSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: FinalInspectionData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<FinalInspectionData, 'dimensional_rows' | 'visual_rows'>, value: string) => void
  onRowChange?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number, field: keyof FinalInspectionRow, value: string) => void
  onAddRow?: (section: 'dimensional_rows' | 'visual_rows') => void
  onRemoveRow?: (section: 'dimensional_rows' | 'visual_rows', rowIndex: number) => void
}) {
  const fixedCols = 4 // Sl.No, Parameters, Specification, Method of Inspection
  const totalCols = fixedCols + OBSERVATION_COLUMNS.length + 1 /* Result */ + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1300 }}>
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
                        placeholder="QCD/R/04"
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

          {/* ── Dark banner: FINAL INSPECTION REPORT [- <title>] ── */}
          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2" colSpan={5}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>FINAL INSPECTION REPORT</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>FINAL INSPECTION REPORT - {data.title.toUpperCase()}</span>
              ) : (
                <span>FINAL INSPECTION REPORT</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Customer / Part / Inspection key-value grid — its own 6-column table
          so the 3 label/value pairs per row don't have to squeeze into the
          5-column doc-control table above ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '13%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '21%' }} />
        </colgroup>
        <tbody>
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
          <tr>
            <td className={bodyCell} colSpan={2}>&nbsp;</td>
            <td className={labelCell}>Date of Inspection :</td>
            <td className={bodyCell}>
              <CellInput
                value={data.date_of_inspection}
                editable={editable}
                onChange={(v) => onFieldChange?.('date_of_inspection', v)}
              />
            </td>
            <td className={labelCell}>Sample Size:</td>
            <td className={bodyCell}>
              <CellInput
                value={data.sample_size}
                editable={editable}
                onChange={(v) => onFieldChange?.('sample_size', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>

      {/* Separate table so the inspection columns don't have to align with the grid above */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '3%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '14%' }} />
          {OBSERVATION_COLUMNS.map((c) => (
            <col key={c.key} style={{ width: '6%' }} />
          ))}
          <col style={{ width: '12%' }} />
          {editable && <col style={{ width: '5%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell} rowSpan={2}>Sl. No</td>
            <td className={headCell} rowSpan={2}>Parameters</td>
            <td className={headCell} rowSpan={2}>Specification</td>
            <td className={headCell} rowSpan={2}>Method of Inspection</td>
            <td className={headCell} colSpan={OBSERVATION_COLUMNS.length}>Observation</td>
            <td className={headCell} rowSpan={2}>Result</td>
            {editable && <td className={headCell} rowSpan={2} aria-label="Row actions" />}
          </tr>
          <tr>
            {OBSERVATION_COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>{col.label}</td>
            ))}
          </tr>

          <InspectionRowGroup
            section="dimensional_rows"
            title="A) Dimensional Inspection :"
            rows={data.dimensional_rows}
            editable={editable}
            totalCols={totalCols}
            onRowChange={onRowChange}
            onAddRow={onAddRow}
            onRemoveRow={onRemoveRow}
          />
          <InspectionRowGroup
            section="visual_rows"
            title="B) Visual :"
            rows={data.visual_rows}
            editable={editable}
            totalCols={totalCols}
            onRowChange={onRowChange}
            onAddRow={onAddRow}
            onRemoveRow={onRemoveRow}
          />
        </tbody>
      </table>

      {/* ── NC Details / Result / Sign-off footer ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '16%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '16.5%' }} />
          <col style={{ width: '16.5%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell} rowSpan={3}>NC Details</td>
            <td className={labelCell}>Accepted Qty</td>
            <td className={bodyCell}>
              <CellInput value={data.nc_accepted_qty} editable={editable} align="center" onChange={(v) => onFieldChange?.('nc_accepted_qty', v)} />
            </td>
            <td className={labelCell} rowSpan={3}>Result:</td>
            <td className={bodyCell} colSpan={2} rowSpan={3}>
              <div className="flex items-center justify-center gap-4 flex-wrap h-full">
                {RESULT_OPTIONS.map((opt) => (
                  <label key={opt.key} className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                    {editable ? (
                      <input
                        type="checkbox"
                        checked={data.result_status === opt.key}
                        onChange={() => onFieldChange?.('result_status', data.result_status === opt.key ? '' : opt.key)}
                        className="w-3.5 h-3.5 accent-slate-700"
                      />
                    ) : (
                      <span className="w-3.5 h-3.5 border border-black inline-block text-center leading-3 text-[9px]">
                        {data.result_status === opt.key ? '✓' : ''}
                      </span>
                    )}
                    {opt.label}
                  </label>
                ))}
              </div>
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Rejected Qty</td>
            <td className={bodyCell}>
              <CellInput value={data.nc_rejected_qty} editable={editable} align="center" onChange={(v) => onFieldChange?.('nc_rejected_qty', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Rework Qty</td>
            <td className={bodyCell}>
              <CellInput value={data.nc_rework_qty} editable={editable} align="center" onChange={(v) => onFieldChange?.('nc_rework_qty', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={2}>Remarks :</td>
            <td className={bodyCell} colSpan={4}>
              <CellInput value={data.remarks} editable={editable} onChange={(v) => onFieldChange?.('remarks', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={3}>Inspector Sign:</td>
            <td className={bodyCell} colSpan={1}>
              <CellInput value={data.inspector_sign} editable={editable} onChange={(v) => onFieldChange?.('inspector_sign', v)} />
            </td>
            <td className={labelCell} colSpan={1}>Approval sign :</td>
            <td className={bodyCell} colSpan={1}>
              <CellInput value={data.approval_sign} editable={editable} onChange={(v) => onFieldChange?.('approval_sign', v)} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
