'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface ListOfDrawingsRow {
  // Free-text group number. Consecutive rows sharing the same non-blank
  // s_no are merged into one spanning cell on view/print, matching the
  // paper form's grouped "1 / 2 / 3 ..." numbering (e.g. all "DRIVE
  // SHAFT" process rows share s_no "1").
  s_no: string
  part_name: string
  part_number: string
  drawing_number: string
  rev_no: string
  rev_date: string
  remarks: string
}

export interface ListOfDrawingsData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  prepared_by: string
  approved_by: string

  rows: ListOfDrawingsRow[]
}

export const EMPTY_LIST_OF_DRAWINGS_ROW: ListOfDrawingsRow = {
  s_no: '',
  part_name: '',
  part_number: '',
  drawing_number: '',
  rev_no: '',
  rev_date: '',
  remarks: '',
}

export const EMPTY_LIST_OF_DRAWINGS: ListOfDrawingsData = {
  title: '',
  doc_no: 'DES/D/02',
  rev_no: '00',
  rev_date: '01.12.2022',
  prepared_by: '',
  approved_by: '',
  rows: [{ ...EMPTY_LIST_OF_DRAWINGS_ROW }],
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-700 text-white`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders — see
 * DrawingIssueRegisterSheet for why this must not be declared inline
 * inside ListOfDrawingsSheet.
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
 * Computes, for every row, how many rows a shared S.No cell should span
 * on view/print (1 for a row that starts a new group, 0 for a row that
 * is already covered by the group above it, i.e. don't render its own
 * S.No cell at all). Grouping only kicks in when consecutive rows share
 * the exact same non-blank s_no value — this lets the user reproduce the
 * paper form's "1" spanning 4 process rows for one part while leaving
 * every other row numbered independently.
 */
function computeRowSpans(rows: ListOfDrawingsRow[]): number[] {
  const spans = new Array(rows.length).fill(1)
  let groupStart = 0
  for (let i = 1; i <= rows.length; i++) {
    const sameAsPrev = i < rows.length && rows[i].s_no.trim() !== '' && rows[i].s_no === rows[groupStart].s_no
    if (!sameAsPrev) {
      const groupLen = i - groupStart
      spans[groupStart] = groupLen
      for (let j = groupStart + 1; j < i; j++) spans[j] = 0
      groupStart = i
    }
  }
  return spans
}

/**
 * Renders the "LIST OF DRAWINGS" form (Doc No: DES/D/02) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA /
 * doc-control block, the "LIST OF DRAWINGS [- <title>]" banner, the
 * S.No / Part Name / Part number / Drawing number / Rev.No / Rev.Date /
 * Remarks table, and the Prepared by / Approved by footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the
 * table can grow or shrink freely. No placeholder drawing data is
 * pre-filled — every sheet starts blank. While editing, the S.No column
 * is a free-text field per row (type the same number into consecutive
 * rows to group them, e.g. "1" for every process row of one part); once
 * saved and viewed/printed/exported, consecutive rows sharing a S.No are
 * merged into a single spanning cell exactly like the paper form.
 */
export function ListOfDrawingsSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: ListOfDrawingsData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<ListOfDrawingsData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof ListOfDrawingsRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  // S.No + Part Name + Part number + Drawing number + Rev.No + Rev.Date + Remarks (+ row actions)
  const totalCols = 7 + (editable ? 1 : 0)
  const rowSpans = editable ? null : computeRowSpans(data.rows)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1100 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '15%' }} />
          <col style={{ width: '16%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '20%' }} />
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={2}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={Math.max(1, totalCols - 3)}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="DES/D/02"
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

          {/* ── Dark banner: LIST OF DRAWINGS [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>LIST OF DRAWINGS</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="e.g. VVR 085"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>LIST OF DRAWINGS - {data.title.toUpperCase()}</span>
              ) : (
                <span>LIST OF DRAWINGS</span>
              )}
            </td>
          </tr>

          {/* ── Column headers ── */}
          <tr>
            <td className={headCell}>S.No</td>
            <td className={headCell}>Part Name</td>
            <td className={headCell}>Part number</td>
            <td className={headCell}>Drawing number</td>
            <td className={headCell}>Rev.No</td>
            <td className={headCell}>Rev.Date</td>
            <td className={headCell}>Remarks</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: rows grouped by shared S.No when viewing/printing ── */}
          {data.rows.map((row, ri) => {
            const span = rowSpans ? rowSpans[ri] : 1
            return (
              <tr key={ri}>
                {editable ? (
                  <td className={`${bodyCell} text-center`}>
                    <CellInput
                      value={row.s_no}
                      editable
                      align="center"
                      placeholder={String(ri + 1)}
                      onChange={(v) => onRowChange?.(ri, 's_no', v)}
                    />
                  </td>
                ) : span > 0 ? (
                  <td className={`${bodyCell} text-center font-medium`} rowSpan={span}>
                    {row.s_no || ri + 1}
                  </td>
                ) : null}
                <td className={bodyCell}>
                  <CellInput
                    value={row.part_name}
                    editable={editable}
                    placeholder="Part name"
                    onChange={(v) => onRowChange?.(ri, 'part_name', v)}
                  />
                </td>
                <td className={bodyCell}>
                  <CellInput
                    value={row.part_number}
                    editable={editable}
                    placeholder="Part number"
                    onChange={(v) => onRowChange?.(ri, 'part_number', v)}
                  />
                </td>
                <td className={bodyCell}>
                  <CellInput
                    value={row.drawing_number}
                    editable={editable}
                    placeholder="Drawing number"
                    onChange={(v) => onRowChange?.(ri, 'drawing_number', v)}
                  />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput
                    value={row.rev_no}
                    editable={editable}
                    align="center"
                    placeholder="0"
                    onChange={(v) => onRowChange?.(ri, 'rev_no', v)}
                  />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput
                    value={row.rev_date}
                    editable={editable}
                    align="center"
                    placeholder="-"
                    onChange={(v) => onRowChange?.(ri, 'rev_date', v)}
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
            )
          })}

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

          {/* ── Footer: Prepared by | Approved by ── */}
          <tr>
            <td className={labelCell} colSpan={4}>
              Prepared by
            </td>
            <td className={labelCell} colSpan={totalCols - 4}>
              Approved by
            </td>
          </tr>
          <tr>
            <td className={`${bodyCell} h-12 align-bottom`} colSpan={4}>
              <CellInput
                value={data.prepared_by}
                editable={editable}
                placeholder="Name / Signature"
                onChange={(v) => onFieldChange?.('prepared_by', v)}
              />
            </td>
            <td className={`${bodyCell} h-12 align-bottom`} colSpan={totalCols - 4}>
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
