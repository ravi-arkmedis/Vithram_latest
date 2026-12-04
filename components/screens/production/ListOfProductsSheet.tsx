'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface ListOfProductsRow {
  description: string
  products: string
  raw_material_used: string
  remarks: string
}

export interface ListOfProductsData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  prepared_by: string
  approved_by: string

  rows: ListOfProductsRow[]
}

export const EMPTY_LIST_OF_PRODUCTS_ROW: ListOfProductsRow = {
  description: '',
  products: '',
  raw_material_used: '',
  remarks: '',
}

export const EMPTY_LIST_OF_PRODUCTS: ListOfProductsData = {
  title: '',
  doc_no: 'MKT/D/01',
  rev_no: '00',
  rev_date: '01.12.2022',
  prepared_by: '',
  approved_by: '',
  rows: [{ ...EMPTY_LIST_OF_PRODUCTS_ROW }],
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-white`
const valueCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside ListOfProductsSheet would create a new component
 * type on every keystroke, making React unmount/remount the <input> and
 * drop focus after a single character.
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

// Leaf columns in on-screen order, matching the paper form exactly.
const COLUMNS: Array<{ key: keyof ListOfProductsRow; label: string; width: string; align?: 'left' | 'center' }> = [
  { key: 'description', label: 'Description', width: '32%' },
  { key: 'products', label: 'Products', width: '20%', align: 'center' },
  { key: 'raw_material_used', label: 'Raw Material Used', width: '22%' },
  { key: 'remarks', label: 'Remarks', width: '22%' },
]

/**
 * Renders the "LIST OF PRODUCTS" form (Doc No: MKT/D/01) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA /
 * doc-control block, the "LIST OF PRODUCTS" banner, the flat product table
 * (S.No., Description, Products, Raw Material Used, Remarks), and the
 * Prepared By / Approved By footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely. No placeholder product data is pre-filled —
 * every sheet starts blank.
 */
export function ListOfProductsSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: ListOfProductsData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<ListOfProductsData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof ListOfProductsRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = 1 + COLUMNS.length + (editable ? 1 : 0) // + S.No column (+ row actions)

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1000 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '5%' }} />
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
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="MKT/D/01"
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

          {/* ── Dark banner: LIST OF PRODUCTS [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>LIST OF PRODUCTS</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>LIST OF PRODUCTS - {data.title.toUpperCase()}</span>
              ) : (
                <span>LIST OF PRODUCTS</span>
              )}
            </td>
          </tr>

          {/* ── Column headers ── */}
          <tr>
            <td className={headCell}>S.No.</td>
            {COLUMNS.map((col) => (
              <td key={col.key} className={headCell}>
                {col.label}
              </td>
            ))}
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>

          {/* ── Body: flat rows, one per product ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
              {COLUMNS.map((col) => (
                <td key={col.key} className={col.align === 'center' ? `${bodyCell} text-center` : bodyCell}>
                  <CellInput
                    value={row[col.key]}
                    editable={editable}
                    align={col.align}
                    onChange={(v) => onRowChange?.(ri, col.key, v)}
                  />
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

          {/* ── Footer: Prepared By | Approved By ── */}
          <tr>
            <td className={labelCell} colSpan={1}>
              Prepared By
            </td>
            <td className={valueCell} colSpan={Math.max(1, Math.floor((totalCols - 2) / 2))}>
              <CellInput
                value={data.prepared_by}
                editable={editable}
                placeholder="Name"
                onChange={(v) => onFieldChange?.('prepared_by', v)}
              />
            </td>
            <td className={labelCell} colSpan={1}>
              Approved By
            </td>
            <td className={valueCell} colSpan={Math.max(1, totalCols - 2 - Math.floor((totalCols - 2) / 2))}>
              <CellInput
                value={data.approved_by}
                editable={editable}
                placeholder="Name"
                onChange={(v) => onFieldChange?.('approved_by', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
