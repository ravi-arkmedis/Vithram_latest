'use client'

import React from 'react'

export interface FeedbackRating {
  question: string
  rating: string // '1' | '2' | '3' | '4' | '5' | ''
}

export interface ServiceReportData {
  doc_no: string
  rev_no: string
  rev_date: string

  customer_name_address: string
  report_no: string
  report_date: string
  product: string

  warranty_under: boolean
  warranty_post: boolean

  nature_complaint: boolean
  nature_service_install: boolean
  nature_amc: boolean
  nature_post_warranty: boolean

  call_date: string
  call_time: string
  called_by: string

  problem_before: string
  action_taken: string
  condition_after: string

  closing_date: string
  closing_time: string

  feedback_ratings: FeedbackRating[]
  feedback_total: string

  service_engineer_name: string
  customer_sign_name: string
  designation: string
}

export const FEEDBACK_QUESTIONS = [
  'How do you rate your experience with this person :',
  'Were they able to answer your questions or concerns :',
  'Would you like to work with this person again :',
  'Overall, did this person do an outstanding job :',
  'Solution provided you to was satisfactory :',
]

export const EMPTY_SERVICE_REPORT: ServiceReportData = {
  doc_no: 'SER/R/02',
  rev_no: '00',
  rev_date: '01.12.2022',

  customer_name_address: '',
  report_no: '',
  report_date: '',
  product: '',

  warranty_under: false,
  warranty_post: false,

  nature_complaint: false,
  nature_service_install: false,
  nature_amc: false,
  nature_post_warranty: false,

  call_date: '',
  call_time: '',
  called_by: '',

  problem_before: '',
  action_taken: '',
  condition_after: '',

  closing_date: '',
  closing_time: '',

  feedback_ratings: FEEDBACK_QUESTIONS.map((q) => ({ question: q, rating: '' })),
  feedback_total: '',

  service_engineer_name: '',
  customer_sign_name: '',
  designation: '',
}

/** Sum of the five feedback ratings, out of a max of 25. Blank ratings count as 0. */
export function calcFeedbackTotal(ratings: FeedbackRating[]) {
  return ratings.reduce((sum, r) => sum + (Number(r.rating) || 0), 0)
}

const cell = 'border border-black text-black text-[11px] align-middle leading-snug'
const labelCell = `${cell} font-semibold text-blue-700 px-2 py-1`
const valueCell = `${cell} px-2 py-1 bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11px] text-black'

function FieldInput({
  value,
  editable,
  onChange,
  placeholder,
  multiline = false,
  rows = 1,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  multiline?: boolean
  rows?: number
}) {
  if (!editable) {
    return <span className="whitespace-pre-wrap">{value || '\u00A0'}</span>
  }
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        className={`${inputCls} resize-none`}
      />
    )
  }
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={inputCls}
    />
  )
}

/** A checkbox that matches the paper form's small square boxes. */
function FormCheckbox({
  checked,
  editable,
  onChange,
}: {
  checked: boolean
  editable: boolean
  onChange?: (checked: boolean) => void
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={!editable}
      onChange={(e) => onChange?.(e.target.checked)}
      className="w-3.5 h-3.5 accent-slate-900 border border-black cursor-pointer disabled:cursor-default"
      style={{ accentColor: 'black' }}
    />
  )
}

/**
 * Renders the "SERVICE REPORT" form (Doc No: SER/R/02) in the exact
 * bordered layout of the paper original — logo / VITHRAM INDIA /
 * doc-control block, the dark "SERVICE REPORT" banner, customer/warranty
 * details, Nature of Call as real checkboxes (Complaint, Service /
 * Installation, AMC, Post warranty service) alongside Call Date / Time /
 * Called By, the three narrative sections, and the Customer Feedback
 * rating table with a computed /25 total.
 *
 * `editable` swaps every field between plain text (viewing, printing and
 * Excel download of a saved report) and live inputs/checkboxes/textareas
 * (filling in a new report).
 */
export function ServiceReportSheet({
  data,
  editable = false,
  onFieldChange,
  onCheckboxChange,
  onRatingChange,
}: {
  data: ServiceReportData
  editable?: boolean
  onFieldChange?: (
    field: keyof Omit<ServiceReportData, 'feedback_ratings' | 'warranty_under' | 'warranty_post' | 'nature_complaint' | 'nature_service_install' | 'nature_amc' | 'nature_post_warranty'>,
    value: string,
  ) => void
  onCheckboxChange?: (
    field: 'warranty_under' | 'warranty_post' | 'nature_complaint' | 'nature_service_install' | 'nature_amc' | 'nature_post_warranty',
    value: boolean,
  ) => void
  onRatingChange?: (index: number, rating: string) => void
}) {
  const ratings = data.feedback_ratings.length ? data.feedback_ratings : EMPTY_SERVICE_REPORT.feedback_ratings
  const total = editable ? calcFeedbackTotal(ratings) : Number(data.feedback_total) || calcFeedbackTotal(ratings)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 760, maxWidth: 900 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '9%' }} />
          <col style={{ width: '16%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '19%' }} />
          <col style={{ width: '20%' }} />
        </colgroup>
        <tbody>
          {/* ── Header: logo | VITHRAM INDIA | doc control block ── */}
          <tr>
            <td className={`${cell} border-2 text-center`} colSpan={1}>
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
            <td className={`${cell} border-2 text-center font-bold text-xl tracking-wide`} colSpan={3}>
              VITHRAM INDIA
            </td>
            <td className={`${cell} border-2 p-0`} colSpan={2}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] text-red-600 font-semibold text-center">
                      <FieldInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="SER/R/02"
                        onChange={(v) => onFieldChange?.('doc_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] font-semibold">REV NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] text-red-600 font-semibold text-center">
                      <FieldInput
                        value={data.rev_no}
                        editable={editable}
                        placeholder="00"
                        onChange={(v) => onFieldChange?.('rev_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] font-semibold">REV DATE :</td>
                    <td className="border border-black px-2 py-0.5 text-[10.5px] text-red-600 font-semibold text-center">
                      <FieldInput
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

          {/* ── Dark banner ── */}
          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2" colSpan={6}>
              SERVICE REPORT
            </td>
          </tr>

          {/* ── Customer name & address | Report No / Date / Product / Warranty ── */}
          <tr>
            <td className={labelCell} colSpan={2}>
              CUSTOMER NAME &amp; ADDRESS
            </td>
            <td className={labelCell}>REPORT NO :</td>
            <td className={valueCell} colSpan={2}>
              <FieldInput value={data.report_no} editable={editable} onChange={(v) => onFieldChange?.('report_no', v)} />
            </td>
            <td className={valueCell} />
          </tr>
          <tr>
            <td className={valueCell} colSpan={2} rowSpan={3}>
              <FieldInput
                value={data.customer_name_address}
                editable={editable}
                multiline
                rows={4}
                onChange={(v) => onFieldChange?.('customer_name_address', v)}
              />
            </td>
            <td className={labelCell}>DATE :</td>
            <td className={valueCell} colSpan={2}>
              <FieldInput
                value={data.report_date}
                editable={editable}
                onChange={(v) => onFieldChange?.('report_date', v)}
              />
            </td>
            <td className={valueCell} />
          </tr>
          <tr>
            <td className={labelCell}>PRODUCT</td>
            <td className={valueCell} colSpan={2}>
              <FieldInput value={data.product} editable={editable} onChange={(v) => onFieldChange?.('product', v)} />
            </td>
            <td className={valueCell} />
          </tr>
          <tr>
            <td className={labelCell} colSpan={3}>
              <div className="flex items-center gap-2">
                <span>WARRANTY : Under warranty</span>
                <FormCheckbox
                  checked={data.warranty_under}
                  editable={editable}
                  onChange={(v) => onCheckboxChange?.('warranty_under', v)}
                />
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="pl-[3.2rem]">Post warranty</span>
                <FormCheckbox
                  checked={data.warranty_post}
                  editable={editable}
                  onChange={(v) => onCheckboxChange?.('warranty_post', v)}
                />
              </div>
            </td>
            <td className={valueCell} />
          </tr>

          {/* ── Nature of call checkboxes | Call Date / Time / Called By ── */}
          <tr>
            <td className={labelCell} colSpan={2}>
              NATURE OF CALL :
            </td>
            <td className={valueCell} colSpan={2}>
              <div className="flex flex-col gap-1.5">
                {(
                  [
                    ['nature_complaint', 'Complaint'],
                    ['nature_service_install', 'Service / Installation'],
                    ['nature_amc', 'AMC'],
                    ['nature_post_warranty', 'Post warranty service'],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field} className="flex items-center justify-between gap-2">
                    <span>{label}</span>
                    <FormCheckbox
                      checked={data[field]}
                      editable={editable}
                      onChange={(v) => onCheckboxChange?.(field, v)}
                    />
                  </div>
                ))}
              </div>
            </td>
            <td className={`${cell} p-0`} colSpan={2}>
              <table className="w-full h-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold text-blue-700 w-1/2">Call Date :</td>
                    <td className="border border-black px-2 py-1">
                      <FieldInput value={data.call_date} editable={editable} onChange={(v) => onFieldChange?.('call_date', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold text-blue-700">Time :</td>
                    <td className="border border-black px-2 py-1">
                      <FieldInput value={data.call_time} editable={editable} onChange={(v) => onFieldChange?.('call_time', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold text-blue-700">Called By :</td>
                    <td className="border border-black px-2 py-1">
                      <FieldInput value={data.called_by} editable={editable} onChange={(v) => onFieldChange?.('called_by', v)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Narrative sections ── */}
          <tr>
            <td className={labelCell} colSpan={6}>
              Problem / Condition of the system Before servicing
            </td>
          </tr>
          <tr>
            <td className={valueCell} colSpan={6}>
              <FieldInput
                value={data.problem_before}
                editable={editable}
                multiline
                rows={4}
                onChange={(v) => onFieldChange?.('problem_before', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={6}>
              Action taken &amp; parts replaced
            </td>
          </tr>
          <tr>
            <td className={valueCell} colSpan={6}>
              <FieldInput
                value={data.action_taken}
                editable={editable}
                multiline
                rows={4}
                onChange={(v) => onFieldChange?.('action_taken', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={6}>
              Condition of the system after Servicing
            </td>
          </tr>
          <tr>
            <td className={valueCell} colSpan={6}>
              <FieldInput
                value={data.condition_after}
                editable={editable}
                multiline
                rows={4}
                onChange={(v) => onFieldChange?.('condition_after', v)}
              />
            </td>
          </tr>

          {/* ── Closing date / time ── */}
          <tr>
            <td className={labelCell}>Date :</td>
            <td className={valueCell}>
              <FieldInput value={data.closing_date} editable={editable} onChange={(v) => onFieldChange?.('closing_date', v)} />
            </td>
            <td className={valueCell} />
            <td className={labelCell}>Time :</td>
            <td className={valueCell} colSpan={2}>
              <FieldInput value={data.closing_time} editable={editable} onChange={(v) => onFieldChange?.('closing_time', v)} />
            </td>
          </tr>

          {/* ── Customer feedback rating table ── */}
          <tr>
            <td className={labelCell} colSpan={6}>
              Customer Feedback
            </td>
          </tr>
          <tr>
            <td className={`${cell} bg-slate-100`} colSpan={2} />
            <td className={`${cell} bg-slate-100`} />
            <td className={`${cell} bg-slate-100 text-center font-semibold`}>1</td>
            <td className={`${cell} bg-slate-100 text-center font-semibold`}>2</td>
            <td className={`${cell} bg-slate-100 p-0`}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    {['3', '4', '5'].map((n) => (
                      <td key={n} className="border border-black text-center font-semibold px-1">
                        {n}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
          {ratings.map((r, i) => (
            <tr key={i}>
              <td className={`${valueCell} text-[10.5px]`} colSpan={3}>
                {i + 1}. {r.question}
              </td>
              <td className={`${cell} p-0`} colSpan={3}>
                <div className="grid grid-cols-5 h-full">
                  {(['1', '2', '3', '4', '5'] as const).map((n) => (
                    <label
                      key={n}
                      className="border-l border-black first:border-l-0 flex items-center justify-center py-1.5 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name={`feedback-rating-${i}`}
                        checked={r.rating === n}
                        disabled={!editable}
                        onChange={() => onRatingChange?.(i, n)}
                        className="w-3.5 h-3.5 accent-slate-900 disabled:cursor-default cursor-pointer"
                        style={{ accentColor: 'black' }}
                      />
                    </label>
                  ))}
                </div>
              </td>
            </tr>
          ))}
          <tr>
            <td className={`${valueCell} text-right font-semibold`} colSpan={5}>
              Total :
            </td>
            <td className={`${valueCell} text-center font-semibold`}>{total} /25</td>
          </tr>

          {/* ── Footer signatures ── */}
          <tr>
            <td className={labelCell} colSpan={2}>
              Service Engineer
            </td>
            <td className={valueCell} />
            <td className={labelCell}>Customer Sign :</td>
            <td className={valueCell} colSpan={2} />
          </tr>
          <tr>
            <td className={valueCell} colSpan={2}>
              <FieldInput
                value={data.service_engineer_name}
                editable={editable}
                onChange={(v) => onFieldChange?.('service_engineer_name', v)}
              />
            </td>
            <td className={valueCell} />
            <td className={labelCell}>Customer Name :</td>
            <td className={valueCell} colSpan={2}>
              <FieldInput
                value={data.customer_sign_name}
                editable={editable}
                onChange={(v) => onFieldChange?.('customer_sign_name', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={valueCell} colSpan={2} />
            <td className={valueCell} />
            <td className={labelCell}>Designation :</td>
            <td className={valueCell} colSpan={2}>
              <FieldInput
                value={data.designation}
                editable={editable}
                onChange={(v) => onFieldChange?.('designation', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
