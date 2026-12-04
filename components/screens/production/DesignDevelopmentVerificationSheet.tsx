'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface DesignDevelopmentVerificationRow {
  design_input_requirements: string
  design_output_requirements: string
  verification_results: string
  action_plan: string
}

export interface DesignDevelopmentVerificationData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  customer_name: string
  product_name: string
  product_description: string

  verified_by: string
  approved_by: string

  rows: DesignDevelopmentVerificationRow[]
}

export const EMPTY_DESIGN_DEVELOPMENT_VERIFICATION_ROW: DesignDevelopmentVerificationRow = {
  design_input_requirements: '',
  design_output_requirements: '',
  verification_results: '',
  action_plan: '',
}

export const EMPTY_DESIGN_DEVELOPMENT_VERIFICATION: DesignDevelopmentVerificationData = {
  title: '',
  doc_no: 'DES/R/06',
  rev_no: '00',
  rev_date: '01.12.2022',
  customer_name: '',
  product_name: '',
  product_description: '',
  verified_by: '',
  approved_by: '',
  rows: [{ ...EMPTY_DESIGN_DEVELOPMENT_VERIFICATION_ROW }],
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-700 text-white`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold text-blue-700 bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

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
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${align === 'center' ? 'text-center' : ''}`}
    />
  )
}

/**
 * Renders the "DESIGN & DEVELOPMENT VERIFICATION" form (Doc No:
 * DES/R/06) in the exact bordered-table layout of the paper original —
 * logo / VITHRAM INDIA / doc-control block, the "DESIGN & DEVELOPMENT
 * VERIFICATION" banner, the Customer Name / Product Name / Product
 * Description fields, the S. No. / Design Input Requirements / Design
 * Output Requirements / Verification Results / Action Plan table, and
 * the "by:" / "Verification approved by:" footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the
 * table can grow or shrink freely. No placeholder verification data is
 * pre-filled — every sheet starts blank.
 */
export function DesignDevelopmentVerificationSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: DesignDevelopmentVerificationData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<DesignDevelopmentVerificationData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof DesignDevelopmentVerificationRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  // S.No + Design Input Requirements + Design Output Requirements +
  // Verification Results + Action Plan (+ row actions)
  const totalCols = 5 + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1150 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '5%' }} />
          <col style={{ width: '24%' }} />
          <col style={{ width: '24%' }} />
          <col style={{ width: '24%' }} />
          <col style={{ width: '23%' }} />
          {editable && <col style={{ width: '5%' }} />}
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={1}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - 2)}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="DES/R/06"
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

          {/* ── Dark banner: DESIGN & DEVELOPMENT VERIFICATION [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>DESIGN &amp; DEVELOPMENT VERIFICATION</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>DESIGN &amp; DEVELOPMENT VERIFICATION - {data.title.toUpperCase()}</span>
              ) : (
                <span>DESIGN &amp; DEVELOPMENT VERIFICATION</span>
              )}
            </td>
          </tr>

          {/* ── Customer Name / Product Name / Product Description ── */}
          <tr>
            <td className={labelCell} colSpan={1}>
              Customer Name
            </td>
            <td className={bodyCell} colSpan={totalCols - 1}>
              <CellInput
                value={data.customer_name}
                editable={editable}
                placeholder="Customer name"
                onChange={(v) => onFieldChange?.('customer_name', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={1}>
              Product Name:
            </td>
            <td className={bodyCell} colSpan={totalCols - 1}>
              <CellInput
                value={data.product_name}
                editable={editable}
                placeholder="Product name"
                onChange={(v) => onFieldChange?.('product_name', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={1}>
              Product Desprciption
            </td>
            <td className={bodyCell} colSpan={totalCols - 1}>
              <CellInput
                value={data.product_description}
                editable={editable}
                placeholder="Product description"
                onChange={(v) => onFieldChange?.('product_description', v)}
              />
            </td>
          </tr>

          {/* ── Column headers ── */}
          <tr>
            <td className={headCell}>S. No.</td>
            <td className={headCell}>Design Input Requirements</td>
            <td className={headCell}>Design Output Requirements</td>
            <td className={headCell}>Verification Results</td>
            <td className={headCell}>Action Plan</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: flat rows, one per verification item ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
              <td className={bodyCell}>
                <CellInput
                  value={row.design_input_requirements}
                  editable={editable}
                  placeholder="Design input requirements"
                  onChange={(v) => onRowChange?.(ri, 'design_input_requirements', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.design_output_requirements}
                  editable={editable}
                  placeholder="Design output requirements"
                  onChange={(v) => onRowChange?.(ri, 'design_output_requirements', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.verification_results}
                  editable={editable}
                  placeholder="Verification results"
                  onChange={(v) => onRowChange?.(ri, 'verification_results', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.action_plan}
                  editable={editable}
                  placeholder="Action plan"
                  onChange={(v) => onRowChange?.(ri, 'action_plan', v)}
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

          {/* ── Footer: by: | Verification approved by: ── */}
          <tr>
            <td className={labelCell} colSpan={1}>
              by:
            </td>
            <td className={bodyCell} colSpan={totalCols - 1}>
              <CellInput
                value={data.verified_by}
                editable={editable}
                placeholder="Name / Signature"
                onChange={(v) => onFieldChange?.('verified_by', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={1}>
              Verification approved by:
            </td>
            <td className={bodyCell} colSpan={totalCols - 1}>
              <CellInput
                value={data.approved_by}
                editable={editable}
                placeholder="Name / Signature"
                onChange={(v) => onFieldChange?.('approved_by', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
