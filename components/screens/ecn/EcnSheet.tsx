'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface EcnDecisionRow {
  action: string
  present_status: string
}

export interface EcnActionPlanRow {
  activity: string
  target_date: string
  actual_date: string
}

export interface EcnData {
  doc_no: string
  rev_no: string
  rev_date: string
  ecn_no: string
  ecn_date: string
  customer_name: string
  project_no: string
  project_description: string
  customer_name_unit: string
  part_drg_no: string
  part_description: string
  latest_amendment_level_date: string
  reason_drawing_modification: string
  decision_rows: EcnDecisionRow[]
  action_plan_rows: EcnActionPlanRow[]
  authorized_signatory: string
  signatory_date: string
}

/** The subset of EcnData fields that are plain editable text/date values. */
type EcnTextField = Exclude<keyof EcnData, 'decision_rows' | 'action_plan_rows'>

export const EMPTY_DECISION_ROW: EcnDecisionRow = {
  action: '',
  present_status: '',
}

export const EMPTY_ACTION_PLAN_ROW: EcnActionPlanRow = {
  activity: '',
  target_date: '',
  actual_date: '',
}

export const EMPTY_ECN: EcnData = {
  doc_no: 'DES/R/08',
  rev_no: '00',
  rev_date: '01.12.2022',
  ecn_no: '',
  ecn_date: '',
  customer_name: '',
  project_no: '',
  project_description: '',
  customer_name_unit: '',
  part_drg_no: '',
  part_description: '',
  latest_amendment_level_date: '',
  reason_drawing_modification: '',
  decision_rows: [
    { ...EMPTY_DECISION_ROW },
    { ...EMPTY_DECISION_ROW },
    { ...EMPTY_DECISION_ROW },
    { ...EMPTY_DECISION_ROW },
  ],
  action_plan_rows: [
    { ...EMPTY_ACTION_PLAN_ROW },
    { ...EMPTY_ACTION_PLAN_ROW },
    { ...EMPTY_ACTION_PLAN_ROW },
    { ...EMPTY_ACTION_PLAN_ROW },
  ],
  authorized_signatory: '',
  signatory_date: '',
}

function formatDate(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB')
}

const cellBase = 'border border-black px-2 py-1.5 align-top text-black text-[13px]'
// Labels must wrap (not nowrap) inside this table-fixed layout — the same
// overflow bug fixed on the Flash Report / ECR sheets, where a long label
// overflows its fixed-width cell and overlaps neighboring content.
const labelCell = `${cellBase} font-semibold bg-white leading-snug break-words`
const sectionHeaderCell = `${cellBase} font-bold text-center bg-slate-200 leading-snug break-words`
const valueCell = `${cellBase} bg-white break-words`
const inputCls = 'w-full bg-transparent outline-none text-[13px] text-black'
const addRowBtnCls =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[12px] font-medium text-slate-700 hover:bg-slate-100 transition-colors'
const removeRowBtnCls =
  'w-6 h-6 flex-shrink-0 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 transition-colors'

/**
 * Defined at module scope (not inside EcnSheet) so its component identity
 * stays stable across re-renders — mirrors the fix applied to
 * FlashReportSheet / EcrSheet's `Value` helper. Defining it inside the
 * parent function would recreate a new component type on every keystroke,
 * causing React to unmount/remount the <input> and drop focus after each
 * character typed.
 */
function Value({
  data,
  field,
  editable,
  onChange,
  placeholder,
  type = 'text',
}: {
  data: EcnData
  field: EcnTextField
  editable: boolean
  onChange?: (field: EcnTextField, value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
}) {
  if (!editable) {
    const raw = data[field]
    return (
      <span className="text-black">
        {type === 'date' ? formatDate(raw) : raw || '\u00A0'}
      </span>
    )
  }
  return (
    <input
      type={type}
      value={data[field]}
      onChange={(e) => onChange?.(field, e.target.value)}
      placeholder={placeholder}
      className={inputCls}
    />
  )
}

/**
 * A standalone editable/plain-text field bound directly to a value rather
 * than an EcnData key — used for the dynamic decision / action-plan row
 * objects and the Doc No / Rev No / Rev Date header fields. Declared at
 * module scope for the same focus-stability reason as `Value` above.
 */
function RowField({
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
    return <span className="text-black">{type === 'date' ? formatDate(value) : value || '\u00A0'}</span>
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

/**
 * Renders the ECN in the exact bordered-table layout of the
 * "DESIGN & DEVELOPMENT CHANGES NOTE" paper form (Doc No: DES/R/08).
 *
 * `editable` swaps each value cell between a plain-text display (used for
 * viewing/printing/downloading the saved report) and a live input (used
 * while filling out a new report). The "Decision on Existing Level Parts"
 * and "Action plan on Latest Drg. Level received" tables hold dynamic row
 * lists — any number of rows can be added/removed while editing, and each
 * row's label/activity text starts empty for the user to fill in.
 */
export function EcnSheet({
  data,
  editable = false,
  onChange,
  onDecisionRowChange,
  onAddDecisionRow,
  onRemoveDecisionRow,
  onActionPlanRowChange,
  onAddActionPlanRow,
  onRemoveActionPlanRow,
}: {
  data: EcnData
  editable?: boolean
  onChange?: (field: EcnTextField, value: string) => void
  onDecisionRowChange?: (index: number, field: keyof EcnDecisionRow, value: string) => void
  onAddDecisionRow?: () => void
  onRemoveDecisionRow?: (index: number) => void
  onActionPlanRowChange?: (index: number, field: keyof EcnActionPlanRow, value: string) => void
  onAddActionPlanRow?: () => void
  onRemoveActionPlanRow?: (index: number) => void
}) {
  return (
    <div className="bg-white text-black font-sans" style={{ maxWidth: 820 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
        </colgroup>
        <tbody>
          {/* Header: logo | title + doc info */}
          <tr>
            <td className={`${cellBase} text-center border-2`} rowSpan={2}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-7 h-7 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-sm">vithram</span>
              </div>
            </td>
            <td className={`${cellBase} text-center border-2 font-bold text-lg tracking-wide`} colSpan={2}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 text-[11px] leading-relaxed`}>
              <div className="flex items-center gap-1">
                <span className="font-semibold whitespace-nowrap">DOC NO.:</span>
                <RowField
                  value={data.doc_no}
                  editable={editable}
                  onChange={(v) => onChange?.('doc_no', v)}
                  placeholder="DES/R/08"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="font-semibold whitespace-nowrap">REV NO.:</span>
                <RowField
                  value={data.rev_no}
                  editable={editable}
                  onChange={(v) => onChange?.('rev_no', v)}
                  placeholder="00"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="font-semibold whitespace-nowrap">REV DATE:</span>
                <RowField
                  value={data.rev_date}
                  editable={editable}
                  onChange={(v) => onChange?.('rev_date', v)}
                  placeholder="01.12.2022"
                />
              </div>
            </td>
          </tr>
          <tr>
            <td className={`${sectionHeaderCell} text-base`} colSpan={3}>
              DESIGN &amp; DEVELOPMENT CHANGES NOTE
            </td>
          </tr>

          {/* ECN No. / Customer name / Date */}
          <tr>
            <td className={labelCell}>ECN No.</td>
            <td className={valueCell} colSpan={2}>
              <Value data={data} editable={editable} onChange={onChange} field="ecn_no" placeholder="ECN-000000" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="ecn_date" type="date" />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Customer Name</td>
            <td className={valueCell} colSpan={2}>
              <Value data={data} editable={editable} onChange={onChange} field="customer_name" placeholder="Customer name" />
            </td>
            <td className={labelCell}>Date</td>
          </tr>

          {/* Project No. */}
          <tr>
            <td className={labelCell}>Project No.</td>
            <td className={valueCell} colSpan={3}>
              <Value data={data} editable={editable} onChange={onChange} field="project_no" placeholder="Project number" />
            </td>
          </tr>

          {/* Project Description */}
          <tr>
            <td className={labelCell}>Project Description</td>
            <td className={valueCell} colSpan={3}>
              <Value data={data} editable={editable} onChange={onChange} field="project_description" placeholder="e.g. Centrifugal Pump" />
            </td>
          </tr>

          {/* Part details table header */}
          <tr>
            <td className={labelCell}>Customer Name / Unit</td>
            <td className={labelCell}>Part / Drg. No.</td>
            <td className={labelCell}>Part Description</td>
            <td className={labelCell}>Latest Amendment Level / date</td>
          </tr>
          <tr>
            <td className={valueCell} style={{ height: 44 }}>
              <Value data={data} editable={editable} onChange={onChange} field="customer_name_unit" placeholder="Customer name / unit" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="part_drg_no" placeholder="Part / Drg. no." />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="part_description" placeholder="Part description" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="latest_amendment_level_date" placeholder="Amendment level / date" />
            </td>
          </tr>

          {/* Reason / Drawing Modification details */}
          <tr>
            <td className={labelCell} colSpan={4}>Reason / Drawing Modification details</td>
          </tr>
          <tr>
            <td className={valueCell} colSpan={4} style={{ height: 110 }}>
              {editable ? (
                <textarea
                  value={data.reason_drawing_modification}
                  onChange={(e) => onChange?.('reason_drawing_modification', e.target.value)}
                  placeholder="Describe the reason / drawing modification details..."
                  className="w-full h-24 bg-transparent outline-none resize-none text-[13px] text-black"
                />
              ) : (
                <div className="whitespace-pre-wrap min-h-[6rem] text-black">
                  {data.reason_drawing_modification || '\u00A0'}
                </div>
              )}
            </td>
          </tr>

          {/* Decision on Existing Level Parts — dynamic rows */}
          <tr>
            <td className={labelCell} colSpan={4}>Decision on Existing Level Parts :-</td>
          </tr>
          <tr>
            <td className={labelCell}>S. No.</td>
            <td className={labelCell} colSpan={1}>Actions on</td>
            <td className={labelCell} colSpan={2}>Present Status</td>
          </tr>
          {data.decision_rows.map((row, i) => (
            <tr key={`decision-${i}`}>
              <td className={valueCell}>{i + 1}</td>
              <td className={valueCell}>
                <RowField
                  value={row.action}
                  editable={editable}
                  placeholder="Action / item"
                  onChange={(v) => onDecisionRowChange?.(i, 'action', v)}
                />
              </td>
              <td className={valueCell} colSpan={2}>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <RowField
                      value={row.present_status}
                      editable={editable}
                      placeholder="Present status"
                      onChange={(v) => onDecisionRowChange?.(i, 'present_status', v)}
                    />
                  </div>
                  {editable && (
                    <button
                      type="button"
                      title="Remove this row"
                      onClick={() => onRemoveDecisionRow?.(i)}
                      className={removeRowBtnCls}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {editable && (
            <tr>
              <td className={valueCell} colSpan={4}>
                <button type="button" onClick={onAddDecisionRow} className={addRowBtnCls}>
                  <Plus className="w-3.5 h-3.5" />
                  Add row
                </button>
              </td>
            </tr>
          )}

          {/* Action plan on Latest Drg. Level received — dynamic rows */}
          <tr>
            <td className={labelCell} colSpan={4}>Action plan on Latest Drg. Level received :-</td>
          </tr>
          <tr>
            <td className={labelCell}>Sl.no.</td>
            <td className={labelCell}>Activities</td>
            <td className={labelCell}>Proposed Target date</td>
            <td className={labelCell}>Actual completion date</td>
          </tr>
          {data.action_plan_rows.map((row, i) => (
            <tr key={`action-plan-${i}`}>
              <td className={valueCell}>{i + 1}</td>
              <td className={valueCell}>
                <RowField
                  value={row.activity}
                  editable={editable}
                  placeholder="Activity"
                  onChange={(v) => onActionPlanRowChange?.(i, 'activity', v)}
                />
              </td>
              <td className={valueCell}>
                <RowField
                  value={row.target_date}
                  editable={editable}
                  type="date"
                  onChange={(v) => onActionPlanRowChange?.(i, 'target_date', v)}
                />
              </td>
              <td className={valueCell}>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <RowField
                      value={row.actual_date}
                      editable={editable}
                      type="date"
                      onChange={(v) => onActionPlanRowChange?.(i, 'actual_date', v)}
                    />
                  </div>
                  {editable && (
                    <button
                      type="button"
                      title="Remove this row"
                      onClick={() => onRemoveActionPlanRow?.(i)}
                      className={removeRowBtnCls}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {editable && (
            <tr>
              <td className={valueCell} colSpan={4}>
                <button type="button" onClick={onAddActionPlanRow} className={addRowBtnCls}>
                  <Plus className="w-3.5 h-3.5" />
                  Add row
                </button>
              </td>
            </tr>
          )}

          {/* Footer: Date / Authorized Signatory */}
          <tr>
            <td className={labelCell}>Date:</td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="signatory_date" type="date" />
            </td>
            <td className={labelCell} colSpan={1}>Authorized Signatory</td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="authorized_signatory" placeholder="Signatory name" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
