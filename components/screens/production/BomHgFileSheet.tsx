'use client'

import React from 'react'
import { Plus, Trash2, LayoutList } from 'lucide-react'

export type BomHgEmphasis = 'none' | 'red' | 'blue'

export interface BomHgFileRow {
  kind: 'section' | 'item'
  label: string // section banner text (only used when kind === 'section')
  pos_no: string
  part_name: string
  drawing_no: string
  drawing_reviewed_date: string
  dimension: string
  material: string
  qty: string
  uom: string
  emphasis: BomHgEmphasis
}

export interface BomHgFileData {
  item_name: string // fills "Part List For <item_name>"
  doc_no: string
  rev_no: string
  rev_date: string
  report_date: string
  rows: BomHgFileRow[]
}

export const EMPTY_BOM_HG_ITEM_ROW: BomHgFileRow = {
  kind: 'item',
  label: '',
  pos_no: '',
  part_name: '',
  drawing_no: '',
  drawing_reviewed_date: '',
  dimension: '',
  material: '',
  qty: '',
  uom: '',
  emphasis: 'none',
}

export const EMPTY_BOM_HG_SECTION_ROW: BomHgFileRow = {
  ...EMPTY_BOM_HG_ITEM_ROW,
  kind: 'section',
}

export const EMPTY_BOM_HG_FILE: BomHgFileData = {
  item_name: '',
  doc_no: '',
  rev_no: '',
  rev_date: '',
  report_date: '',
  rows: [{ ...EMPTY_BOM_HG_ITEM_ROW }],
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

const EMPHASIS_TEXT: Record<BomHgEmphasis, string> = {
  none: 'text-black',
  red: 'text-red-600',
  blue: 'text-blue-700',
}

/** Module-scope so identity is stable across renders (avoids input focus loss on every keystroke). */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  align = 'left',
  className = '',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  align?: 'left' | 'center'
  className?: string
}) {
  if (!editable) {
    return (
      <span className={`${className} ${align === 'center' ? 'block text-center' : ''}`}>{value || '\u00A0'}</span>
    )
  }
  return (
    <input
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${className} ${align === 'center' ? 'text-center' : ''}`}
    />
  )
}

const COLUMNS: Array<{ key: keyof BomHgFileRow; label: string; width: string; align?: 'left' | 'center' }> = [
  { key: 'pos_no', label: 'Pos. No.', width: '7%', align: 'center' },
  { key: 'part_name', label: 'Part Name', width: '26%' },
  { key: 'drawing_no', label: 'Drawing No.', width: '15%', align: 'center' },
  { key: 'drawing_reviewed_date', label: 'Drawing Reviewed Date', width: '13%', align: 'center' },
  { key: 'dimension', label: 'Dimension', width: '17%', align: 'center' },
  { key: 'material', label: 'Material', width: '11%', align: 'center' },
  { key: 'qty', label: 'Qty', width: '6%', align: 'center' },
  { key: 'uom', label: 'UOM', width: '5%', align: 'center' },
]

/**
 * Renders the "Part List For <item>" BOM sheet (HG File) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA /
 * optional doc-control block, the "Part List For <item>" banner, then a
 * flat table of Pos. No./Part Name/Drawing No./Drawing Reviewed
 * Date/Dimension/Material/Qty/UOM, with "INHOUSE" / "B/O source" style
 * section-banner rows in between and a per-item colour emphasis (red for
 * in-house items, blue for bought-out items, matching the source form).
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with "Add Item" / "Add Section" buttons and a per-row trash
 * icon so the table can grow or shrink freely. No placeholder BOM data is
 * pre-filled — every sheet starts with a single blank item row.
 */
export function BomHgFileSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddItemRow,
  onAddSectionRow,
  onRemoveRow,
}: {
  data: BomHgFileData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<BomHgFileData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof BomHgFileRow, value: string) => void
  onAddItemRow?: () => void
  onAddSectionRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = COLUMNS.length + (editable ? 1 : 0)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1050 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          {COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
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
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/4">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center w-1/4">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="Optional"
                        align="center"
                        onChange={(v) => onFieldChange?.('doc_no', v)}
                      />
                    </td>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/4">Date :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center w-1/4">
                      <CellInput
                        value={data.report_date}
                        editable={editable}
                        placeholder="dd/mm/yyyy"
                        align="center"
                        onChange={(v) => onFieldChange?.('report_date', v)}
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
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV DATE :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.rev_date}
                        editable={editable}
                        placeholder="dd.mm.yyyy"
                        align="center"
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Banner: Part List For <item_name> ── */}
          <tr>
            <td className={`${cellBase} border-2 text-center font-bold text-base px-2 py-2`} colSpan={totalCols}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>Part List For</span>
                  <input
                    value={data.item_name}
                    onChange={(e) => onFieldChange?.('item_name', e.target.value)}
                    placeholder="Item / Product name"
                    className="bg-transparent outline-none border-b border-black text-black text-center placeholder:text-slate-400 font-normal w-56 max-w-[40vw]"
                  />
                </span>
              ) : (
                <span>Part List For {data.item_name || '\u00A0'}</span>
              )}
            </td>
          </tr>

          {/* ── Column headers ── */}
          <tr>
            {COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>
                {col.label}
              </td>
            ))}
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: section-banner rows and item rows ── */}
          {data.rows.map((row, ri) =>
            row.kind === 'section' ? (
              <tr key={ri}>
                <td className={`${cellBase} bg-blue-100 font-bold`} colSpan={editable ? totalCols - 1 : totalCols}>
                  {editable ? (
                    <input
                      value={row.label}
                      onChange={(e) => onRowChange?.(ri, 'label', e.target.value)}
                      placeholder="Section label, e.g. INHOUSE or B/O source"
                      className="w-full bg-transparent outline-none font-bold text-[11.5px] text-black"
                    />
                  ) : (
                    <span>{row.label || '\u00A0'}</span>
                  )}
                </td>
                {editable && (
                  <td className={`${cellBase} bg-blue-100 text-center p-1`}>
                    <button
                      type="button"
                      title="Remove this section"
                      onClick={() => onRemoveRow?.(ri)}
                      className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 transition-colors mx-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    </button>
                  </td>
                )}
              </tr>
            ) : (
              <tr key={ri}>
                {COLUMNS.map((col) => (
                  <td
                    key={col.key}
                    className={col.align === 'center' ? `${bodyCell} text-center` : bodyCell}
                  >
                    {col.key === 'part_name' ? (
                      <div className="flex items-center gap-1.5">
                        <CellInput
                          value={row[col.key]}
                          editable={editable}
                          align={col.align}
                          className={`font-medium ${EMPHASIS_TEXT[row.emphasis]}`}
                          onChange={(v) => onRowChange?.(ri, col.key, v)}
                        />
                        {editable && (
                          <select
                            value={row.emphasis}
                            onChange={(e) => onRowChange?.(ri, 'emphasis', e.target.value)}
                            title="Text colour (in-house / bought-out)"
                            className="text-[10px] border border-slate-300 rounded bg-white flex-shrink-0"
                          >
                            <option value="none">Black</option>
                            <option value="red">Red</option>
                            <option value="blue">Blue</option>
                          </select>
                        )}
                      </div>
                    ) : (
                      <CellInput
                        value={row[col.key]}
                        editable={editable}
                        align={col.align}
                        onChange={(v) => onRowChange?.(ri, col.key, v)}
                      />
                    )}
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
            ),
          )}

          {/* ── Add item / section ── */}
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={totalCols}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onAddItemRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Item
                  </button>
                  <button
                    type="button"
                    onClick={onAddSectionRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    <LayoutList className="w-3.5 h-3.5" />
                    Add Section
                  </button>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
