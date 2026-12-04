'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface DesignDevelopmentValidationRow {
  validation_test: string
  results: string
  remarks: string
}

export interface DesignDevelopmentValidationData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  customer_name: string
  product_name: string
  product_description: string

  validation_carried_out_by: string
  approved_by: string

  rows: DesignDevelopmentValidationRow[]
}

export const EMPTY_DESIGN_DEVELOPMENT_VALIDATION_ROW: DesignDevelopmentValidationRow = {
  validation_test: '',
  results: '',
  remarks: '',
}

export const EMPTY_DESIGN_DEVELOPMENT_VALIDATION: DesignDevelopmentValidationData = {
  title: '',
  doc_no: 'DES/R/07',
  rev_no: '00',
  rev_date: '01.12.2022',
  customer_name: '',
  product_name: '',
  product_description: '',
  validation_carried_out_by: '',
  approved_by: '',
  rows: [{ ...EMPTY_DESIGN_DEVELOPMENT_VALIDATION_ROW }],
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-700 text-white`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold text-blue-700 bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders — see
 * DesignDevelopmentVerificationSheet for why this must not be declared
 * inline inside DesignDevelopmentValidationSheet.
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
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${align === 'center' ? 'text-center' : ''}`}
    />
  )
}

/**
 * Renders the "DESIGN & DEVELOPMENT VALIDATION" form (Doc No: DES/R/07)
 * in the exact bordered-table layout of the paper original — logo /
 * VITHRAM INDIA / doc-control block, the "DESIGN & DEVELOPMENT
 * VALIDATION" banner, the Customer Name / Product Name / Product
 * Description fields, the S. No. / Validation-Test / Results / Remarks
 * table, and the "Validation carried out by:" / "Validation approved
 * by:" footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the
 * table can grow or shrink freely. No placeholder validation data is
 * pre-filled — every sheet starts blank.
 */
export function DesignDevelopmentValidationSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: DesignDevelopmentValidationData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<DesignDevelopmentValidationData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof DesignDevelopmentValidationRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  // S.No + Validation/Test + Results + Remarks (+ row actions)
  const totalCols = 4 + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1000 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '34%' }} />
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
                        placeholder="DES/R/07"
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

          {/* ── Dark banner: DESIGN & DEVELOPMENT VALIDATION [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>DESIGN &amp; DEVELOPMENT VALIDATION</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>DESIGN &amp; DEVELOPMENT VALIDATION - {data.title.toUpperCase()}</span>
              ) : (
                <span>DESIGN &amp; DEVELOPMENT VALIDATION</span>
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
            <td className={headCell}>Validation / Test</td>
            <td className={headCell}>Results</td>
            <td className={headCell}>Remarks</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: flat rows, one per validation item ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
              <td className={bodyCell}>
                <CellInput
                  value={row.validation_test}
                  editable={editable}
                  placeholder="Validation / test"
                  onChange={(v) => onRowChange?.(ri, 'validation_test', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.results}
                  editable={editable}
                  placeholder="Results"
                  onChange={(v) => onRowChange?.(ri, 'results', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.remarks}
                  editable={editable}
                  placeholder="Remarks"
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

          {/* ── Footer: Validation carried out by: | Validation approved by: ── */}
          <tr>
            <td className={labelCell} colSpan={1}>
              Validation carried out by:
            </td>
            <td className={bodyCell} colSpan={totalCols - 1}>
              <CellInput
                value={data.validation_carried_out_by}
                editable={editable}
                placeholder="Name / Signature"
                onChange={(v) => onFieldChange?.('validation_carried_out_by', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={labelCell} colSpan={1}>
              Validation approved by:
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
