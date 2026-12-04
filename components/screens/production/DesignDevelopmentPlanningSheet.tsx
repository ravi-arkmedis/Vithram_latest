'use client'

import React from 'react'
import { Plus, Trash2, Check } from 'lucide-react'

// Fixed 6-month x 4-week grid, matching the paper form (APRIL - SEPTEMBER,
// Week 1-4 under each month). Every activity row gets a PLAN sub-row and an
// ACT sub-row, one checkbox per week cell, matching the printed checkmarks.
export const PLANNING_MONTHS = ['APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER'] as const
export const PLANNING_WEEKS_PER_MONTH = 4

export interface PlanningWeekCell {
  plan: boolean
  act: boolean
}

export interface DesignPlanningActivityRow {
  activity: string
  resp: string
  weeks: Record<string, PlanningWeekCell>
}

export interface DesignDevelopmentPlanningData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  customer_name: string
  project_no: string
  project_date: string
  project_description: string

  rows: DesignPlanningActivityRow[]
}

/** Builds the flat list of week-grid keys, e.g. "APRIL-1" .. "SEPTEMBER-4". */
export function getPlanningWeekKeys(): string[] {
  const keys: string[] = []
  for (const month of PLANNING_MONTHS) {
    for (let w = 1; w <= PLANNING_WEEKS_PER_MONTH; w++) {
      keys.push(`${month}-${w}`)
    }
  }
  return keys
}

function emptyWeeks(): Record<string, PlanningWeekCell> {
  const out: Record<string, PlanningWeekCell> = {}
  for (const key of getPlanningWeekKeys()) out[key] = { plan: false, act: false }
  return out
}

export const EMPTY_DESIGN_PLANNING_ACTIVITY_ROW: DesignPlanningActivityRow = {
  activity: '',
  resp: '',
  weeks: {},
}

export function makeEmptyDesignPlanningActivityRow(): DesignPlanningActivityRow {
  return { activity: '', resp: '', weeks: emptyWeeks() }
}

export const EMPTY_DESIGN_DEVELOPMENT_PLANNING: DesignDevelopmentPlanningData = {
  title: '',
  doc_no: 'DES/R/02',
  rev_no: '00',
  rev_date: '01.12.2022',
  customer_name: '',
  project_no: '',
  project_date: '',
  project_description: '',
  rows: [],
}

/** Renders an ISO date as dd-mm-yyyy to match the printed form. */
export function formatDesignPlanningDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}-${mm}-${d.getFullYear()}`
}

const cellBase = 'border border-black px-1.5 py-1 text-black text-[11px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-700 text-white`
const subHeadCell = `${cellBase} font-semibold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11px] text-black'
const weekCellCls = `${cellBase} bg-white text-center p-0.5`

function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  type = 'text',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
}) {
  if (!editable) {
    return <span>{type === 'date' ? formatDesignPlanningDMY(value) || '\u00A0' : value || '\u00A0'}</span>
  }
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={inputCls}
    />
  )
}

function WeekCheckbox({ checked, editable, onToggle }: { checked: boolean; editable: boolean; onToggle?: () => void }) {
  if (!editable) {
    return checked ? <Check className="w-3 h-3 mx-auto text-green-700" strokeWidth={3} /> : <span>&nbsp;</span>
  }
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={onToggle}
      className="w-3.5 h-3.5 mx-auto block accent-slate-700 cursor-pointer"
    />
  )
}

/**
 * Renders the "DESIGN & DEVELOPMENT PLANNING" form (Doc No: DES/R/02) in
 * the exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the "DESIGN & DEVELOPMENT PLANNING" banner,
 * the Customer Name / Project no. / Project Description fields, and the
 * activity-by-week Gantt-style grid (SN, Activity, RESP, then a PLAN row
 * and an ACT row of checkboxes for every week of April-September).
 *
 * `editable` swaps the grid between plain checkmarks (viewing, printing
 * and Excel download of a saved report) and live checkboxes (filling in a
 * new report), with an "Add Activity" button and a per-row trash icon so
 * the grid can grow or shrink freely. No placeholder activities are
 * pre-filled — every sheet starts blank.
 */
export function DesignDevelopmentPlanningSheet({
  data,
  editable = false,
  onFieldChange,
  onRowFieldChange,
  onWeekToggle,
  onAddRow,
  onRemoveRow,
}: {
  data: DesignDevelopmentPlanningData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<DesignDevelopmentPlanningData, 'rows'>, value: string) => void
  onRowFieldChange?: (rowIndex: number, field: 'activity' | 'resp', value: string) => void
  onWeekToggle?: (rowIndex: number, weekKey: string, type: 'plan' | 'act') => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const weekKeys = getPlanningWeekKeys()
  // SN + Activity + RESP + Type + 24 week columns (+ row actions column)
  const totalCols = 4 + weekKeys.length + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1900 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '3%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '6%' }} />
          <col style={{ width: '4%' }} />
          {weekKeys.map((k) => (
            <col key={k} style={{ width: `${68 / weekKeys.length}%` }} />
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={5}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - 6)}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="DES/R/02"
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
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: DESIGN & DEVELOPMENT PLANNING [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>DESIGN &amp; DEVELOPMENT PLANNING</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>DESIGN &amp; DEVELOPMENT PLANNING - {data.title.toUpperCase()}</span>
              ) : (
                <span>DESIGN &amp; DEVELOPMENT PLANNING</span>
              )}
            </td>
          </tr>

          {/* ── Customer Name / Project no. / Project Description ── */}
          <tr>
            <td className={`${cellBase} font-semibold text-blue-700`} colSpan={2}>
              Customer Name :
            </td>
            <td className={bodyCell} colSpan={Math.max(1, Math.floor((totalCols - 2) / 3))}>
              <CellInput
                value={data.customer_name}
                editable={editable}
                placeholder="Customer name"
                onChange={(v) => onFieldChange?.('customer_name', v)}
              />
            </td>
            <td className={`${cellBase} font-semibold text-blue-700`} colSpan={2}>
              Project no. :
            </td>
            <td className={bodyCell} colSpan={2}>
              <CellInput
                value={data.project_no}
                editable={editable}
                placeholder="Project no."
                onChange={(v) => onFieldChange?.('project_no', v)}
              />
            </td>
            <td className={`${cellBase} font-semibold text-blue-700`} colSpan={1}>
              DT:
            </td>
            <td className={bodyCell} colSpan={2}>
              <CellInput
                value={data.project_date}
                editable={editable}
                type="date"
                onChange={(v) => onFieldChange?.('project_date', v)}
              />
            </td>
            <td className={`${cellBase} font-semibold text-blue-700`} colSpan={2}>
              Project Description :
            </td>
            <td className={bodyCell} colSpan={Math.max(1, totalCols - 12)}>
              <CellInput
                value={data.project_description}
                editable={editable}
                placeholder="Project description"
                onChange={(v) => onFieldChange?.('project_description', v)}
              />
            </td>
          </tr>

          {/* ── Column headers (2 rows: Month, then Week numbers) ── */}
          <tr>
            <td className={headCell} rowSpan={2}>
              SN
            </td>
            <td className={headCell} rowSpan={2}>
              Activity
            </td>
            <td className={headCell} rowSpan={2}>
              RESP
            </td>
            <td className={headCell} rowSpan={2}>
              &nbsp;
            </td>
            {PLANNING_MONTHS.map((month) => (
              <td key={month} className={headCell} colSpan={PLANNING_WEEKS_PER_MONTH}>
                {month}
              </td>
            ))}
            {editable && (
              <td className={headCell} rowSpan={2} aria-label="Row actions" />
            )}
          </tr>
          <tr>
            {PLANNING_MONTHS.map((month) =>
              Array.from({ length: PLANNING_WEEKS_PER_MONTH }, (_, i) => (
                <td key={`${month}-${i + 1}`} className={subHeadCell}>
                  {i + 1}
                </td>
              )),
            )}
          </tr>

          {/* ── Body: two sub-rows (PLAN / ACT) per activity ── */}
          {data.rows.length === 0 && (
            <tr>
              <td className={`${bodyCell} text-center text-slate-400 italic`} colSpan={totalCols}>
                No activities added yet.
              </td>
            </tr>
          )}
          {data.rows.map((row, ri) => (
            <React.Fragment key={ri}>
              <tr>
                <td className={`${bodyCell} text-center font-medium`} rowSpan={2}>
                  {ri + 1}
                </td>
                <td className={bodyCell} rowSpan={2}>
                  <CellInput
                    value={row.activity}
                    editable={editable}
                    placeholder="Activity"
                    onChange={(v) => onRowFieldChange?.(ri, 'activity', v)}
                  />
                </td>
                <td className={`${bodyCell} text-center`} rowSpan={2}>
                  <CellInput
                    value={row.resp}
                    editable={editable}
                    placeholder="Resp"
                    onChange={(v) => onRowFieldChange?.(ri, 'resp', v)}
                  />
                </td>
                <td className={`${bodyCell} font-semibold text-center text-[10px]`}>PLAN</td>
                {weekKeys.map((wk) => (
                  <td key={wk} className={weekCellCls}>
                    <WeekCheckbox
                      checked={!!row.weeks[wk]?.plan}
                      editable={editable}
                      onToggle={() => onWeekToggle?.(ri, wk, 'plan')}
                    />
                  </td>
                ))}
                {editable && (
                  <td className={`${bodyCell} text-center p-1`} rowSpan={2}>
                    <button
                      type="button"
                      title="Remove this activity"
                      onClick={() => onRemoveRow?.(ri)}
                      className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 transition-colors mx-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    </button>
                  </td>
                )}
              </tr>
              <tr>
                <td className={`${bodyCell} font-semibold text-center text-[10px]`}>ACT</td>
                {weekKeys.map((wk) => (
                  <td key={wk} className={weekCellCls}>
                    <WeekCheckbox
                      checked={!!row.weeks[wk]?.act}
                      editable={editable}
                      onToggle={() => onWeekToggle?.(ri, wk, 'act')}
                    />
                  </td>
                ))}
              </tr>
            </React.Fragment>
          ))}

          {/* ── Add a new activity ── */}
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={totalCols}>
                <button
                  type="button"
                  onClick={onAddRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Activity
                </button>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
