'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface ProcessFlowStep {
  process_no: string
  process_description: string
}

export interface ProductProcessFlowChartData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  item_name: string
  item_no: string

  prepared_by: string
  approved_by: string

  steps: ProcessFlowStep[]
}

export const EMPTY_PROCESS_FLOW_STEP: ProcessFlowStep = {
  process_no: '',
  process_description: '',
}

export const EMPTY_PRODUCT_PROCESS_FLOW_CHART: ProductProcessFlowChartData = {
  title: '',
  doc_no: 'DES/D/05',
  rev_no: '00',
  rev_date: '17.12.2022',
  item_name: '',
  item_no: '',
  prepared_by: '',
  approved_by: '',
  steps: [{ ...EMPTY_PROCESS_FLOW_STEP }],
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-white`
const valueCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders — see
 * ListOfProductsSheet for why this must not be declared inline.
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  align = 'left',
  textarea = false,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  align?: 'left' | 'center'
  textarea?: boolean
}) {
  if (!editable) {
    return (
      <span className={align === 'center' ? 'block text-center whitespace-pre-wrap' : 'whitespace-pre-wrap'}>
        {value || '\u00A0'}
      </span>
    )
  }
  if (textarea) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        rows={2}
        className={`${inputCls} resize-none ${align === 'center' ? 'text-center' : ''}`}
      />
    )
  }
  return (
    <input
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${align === 'center' ? 'text-center' : ''}`}
    />
  )
}

/**
 * Renders the "PRODUCT PROCESS FLOW CHART" form (Doc No: DES/D/05) in the
 * exact bordered-table layout of the paper original — logo / VITHRAM INDIA
 * / doc-control block, the dark "PRODUCT PROCESS FLOW CHART" banner, Item
 * Name / Item No fields, a two-column Process No / Process Description
 * table with a downward arrow connecting each step to the next, and the
 * Prepared By / Approved By footer plus the CTQ/SOV/CSR legend.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Step" button and a per-step trash icon so the
 * chart can grow or shrink freely. No placeholder process data is
 * pre-filled — every sheet starts blank.
 */
export function ProductProcessFlowChartSheet({
  data,
  editable = false,
  onFieldChange,
  onStepChange,
  onAddStep,
  onRemoveStep,
}: {
  data: ProductProcessFlowChartData
  editable?: boolean
  onFieldChange?: (
    field: keyof Omit<ProductProcessFlowChartData, 'steps'>,
    value: string,
  ) => void
  onStepChange?: (stepIndex: number, field: keyof ProcessFlowStep, value: string) => void
  onAddStep?: () => void
  onRemoveStep?: (stepIndex: number) => void
}) {
  const totalCols = 2 + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 700 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '18%' }} />
          <col style={{ width: editable ? '72%' : '82%' }} />
          {editable && <col style={{ width: '10%' }} />}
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
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - 1)}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td
                      className="border border-black px-2 py-2 text-center font-bold text-xl tracking-wide"
                      rowSpan={3}
                    >
                      VITHRAM INDIA
                    </td>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/4">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="DES/D/05"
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
                        placeholder="17.12.2022"
                        align="center"
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: PRODUCT PROCESS FLOW CHART [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>PRODUCT PROCESS FLOW CHART</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>PRODUCT PROCESS FLOW CHART - {data.title.toUpperCase()}</span>
              ) : (
                <span>PRODUCT PROCESS FLOW CHART</span>
              )}
            </td>
          </tr>

          {/* ── Item Name / Item No ── */}
          <tr>
            <td className={labelCell}>Item Name :</td>
            <td className={valueCell} colSpan={Math.max(1, totalCols - 1)}>
              <CellInput
                value={data.item_name}
                editable={editable}
                placeholder="e.g. HGi 1HP"
                onChange={(v) => onFieldChange?.('item_name', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Item No :</td>
            <td className={valueCell} colSpan={Math.max(1, totalCols - 1)}>
              <CellInput
                value={data.item_no}
                editable={editable}
                placeholder="e.g. 1030120"
                onChange={(v) => onFieldChange?.('item_no', v)}
              />
            </td>
          </tr>

          {/* ── Column headers ── */}
          <tr>
            <td className={headCell}>PROCESS NO</td>
            <td className={headCell}>PROCESS DESCRIPTION</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: one step per row, with a connecting arrow to the next ── */}
          {data.steps.map((step, si) => (
            <React.Fragment key={si}>
              <tr>
                <td className={`${bodyCell} text-center font-semibold align-top`}>
                  <CellInput
                    value={step.process_no}
                    editable={editable}
                    align="center"
                    placeholder="10"
                    onChange={(v) => onStepChange?.(si, 'process_no', v)}
                  />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput
                    value={step.process_description}
                    editable={editable}
                    align="center"
                    textarea={editable}
                    placeholder="e.g. RAW MATERIAL"
                    onChange={(v) => onStepChange?.(si, 'process_description', v)}
                  />
                </td>
                {editable && (
                  <td className={`${bodyCell} text-center p-1 align-top`}>
                    <button
                      type="button"
                      title="Remove this step"
                      onClick={() => onRemoveStep?.(si)}
                      className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 transition-colors mx-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    </button>
                  </td>
                )}
              </tr>
              {/* Connecting arrow between this step and the next */}
              {si < data.steps.length - 1 && (
                <tr>
                  <td className={`${bodyCell} border-r-0`} />
                  <td className={`${bodyCell} border-l-0 text-center py-1`}>
                    <svg
                      width="22"
                      height="26"
                      viewBox="0 0 22 26"
                      className="mx-auto"
                      aria-hidden="true"
                    >
                      <path
                        d="M9 0 H13 V14 H18 L11 24 L4 14 H9 Z"
                        fill="white"
                        stroke="black"
                        strokeWidth="1.2"
                      />
                    </svg>
                  </td>
                  {editable && <td className={bodyCell} />}
                </tr>
              )}
            </React.Fragment>
          ))}

          {/* ── Add a new step ── */}
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={totalCols}>
                <button
                  type="button"
                  onClick={onAddStep}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Step
                </button>
              </td>
            </tr>
          )}

          {/* ── Footer: Prepared By | Approved By ── */}
          <tr>
            <td className={labelCell} colSpan={1}>
              Preapared By
            </td>
            <td className={valueCell} colSpan={Math.max(1, totalCols - 1)}>
              <CellInput
                value={data.prepared_by}
                editable={editable}
                placeholder="e.g. BALAJI & 13/05/2023"
                onChange={(v) => onFieldChange?.('prepared_by', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={1}>
              Approved By
            </td>
            <td className={valueCell} colSpan={Math.max(1, totalCols - 1)}>
              <CellInput
                value={data.approved_by}
                editable={editable}
                placeholder="e.g. DASS & 13/05/2023"
                onChange={(v) => onFieldChange?.('approved_by', v)}
              />
            </td>
          </tr>

          {/* ── Legend ── */}
          <tr>
            <td className={`${bodyCell} text-[10px] leading-relaxed`} colSpan={totalCols}>
              CTQ - CRITICAL TO QUALITY
              <br />
              SOV - SOURCE OF VARIATON
              <br />
              CSR - CUSTOMER SPECIFIC REQUIREMENT
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
