'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface ProductionPlanRow {
  entry_date: string
  operator_name: string
  customer_name: string
  part_name: string
  oc_po_no: string
  operation: string
  planned_qty: string
  produced_qty: string
  accepted_qty: string
  rejected_qty: string
  rework_qty: string
  running_time_hrs: string
  down_time_hrs: string
  reason: string
  remarks: string
}

export interface DailyProductionPlanData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string
  // Flat list — every row is one day/operation entry, mirroring the paper
  // form which has no S.No column (the Date column identifies each row).
  rows: ProductionPlanRow[]
}

export const EMPTY_PRODUCTION_PLAN_ROW: ProductionPlanRow = {
  entry_date: '',
  operator_name: '',
  customer_name: '',
  part_name: '',
  oc_po_no: '',
  operation: '',
  planned_qty: '',
  produced_qty: '',
  accepted_qty: '',
  rejected_qty: '',
  rework_qty: '',
  running_time_hrs: '',
  down_time_hrs: '',
  reason: '',
  remarks: '',
}

export const EMPTY_DAILY_PRODUCTION_PLAN: DailyProductionPlanData = {
  title: '',
  doc_no: 'PRD/R/01',
  rev_no: '00',
  rev_date: '01.12.2022',
  rows: [{ ...EMPTY_PRODUCTION_PLAN_ROW }],
}

/** Renders an ISO date as dd-mm-yyyy to match the printed form. */
export function formatDMY(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}-${mm}-${d.getFullYear()}`
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-100`
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside DailyProductionPlanSheet would create a new
 * component type on every keystroke, making React unmount/remount the
 * <input> and drop focus after a single character (the same bug already
 * fixed on the other sheet forms in this codebase).
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  type = 'text',
  align = 'left',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
  align?: 'left' | 'center'
}) {
  if (!editable) {
    return (
      <span className={align === 'center' ? 'block text-center' : ''}>
        {type === 'date' ? formatDMY(value) || '\u00A0' : value || '\u00A0'}
      </span>
    )
  }
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${align === 'center' ? 'text-center' : ''}`}
    />
  )
}

// Leaf columns in on-screen order. `group` marks the two 2-wide header
// groups ("Actual Qty" / "N.C Products in Qty") so the header can render a
// merged cell above them; everything else gets a plain rowSpan-2 header.
const COLUMNS: Array<{ key: keyof ProductionPlanRow; label: string; width: string; group?: string; type?: 'text' | 'date'; placeholder?: string }> = [
  { key: 'entry_date', label: 'Date', width: '6%', type: 'date' },
  { key: 'operator_name', label: 'Operator Name', width: '8%' },
  { key: 'customer_name', label: 'Customer Name', width: '8%' },
  { key: 'part_name', label: 'Part Name', width: '8%' },
  { key: 'oc_po_no', label: 'OC No.(or) PO.No', width: '7%' },
  { key: 'operation', label: 'Operation', width: '7%' },
  { key: 'planned_qty', label: 'Planned Qty (NOS)', width: '6%', placeholder: '0' },
  { key: 'produced_qty', label: 'Produced', width: '6%', group: 'Actual Qty', placeholder: '0' },
  { key: 'accepted_qty', label: 'Accepted', width: '6%', group: 'Actual Qty', placeholder: '0' },
  { key: 'rejected_qty', label: 'Rejected', width: '6%', group: 'N.C Products in Qty', placeholder: '0' },
  { key: 'rework_qty', label: 'Rework', width: '6%', group: 'N.C Products in Qty', placeholder: '0' },
  { key: 'running_time_hrs', label: 'Running Time in HRS', width: '6%', placeholder: '0' },
  { key: 'down_time_hrs', label: 'Down Time in HRS', width: '6%', placeholder: '0' },
  { key: 'reason', label: 'Reason', width: '8%' },
  { key: 'remarks', label: 'Remarks', width: '6%' },
]

/**
 * Renders the "DAILY PRODUCTION PLAN CUM REPORT" form (Doc No: PRD/R/01) in
 * the exact bordered-table layout of the paper original — logo / VITHRAM
 * INDIA / doc-control block, the dark banner, the grouped "Actual Qty" /
 * "N.C Products in Qty" column headers, and one row per day/operation entry.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the sheet
 * can grow or shrink freely.
 */
export function DailyProductionPlanSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: DailyProductionPlanData
  editable?: boolean
  onFieldChange?: (field: 'title' | 'doc_no' | 'rev_no' | 'rev_date', value: string) => void
  onRowChange?: (rowIndex: number, field: keyof ProductionPlanRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = COLUMNS.length + (editable ? 1 : 0)

  // Build the grouped header row: consecutive columns sharing the same
  // `group` collapse into one colSpan-2 cell; everything else is rowSpan-2.
  const headerCells: React.ReactNode[] = []
  for (let i = 0; i < COLUMNS.length; i++) {
    const col = COLUMNS[i]
    if (col.group) {
      // Only emit the merged group cell once, on its first column.
      if (COLUMNS[i - 1]?.group === col.group) continue
      headerCells.push(
        <td key={col.group} className={headCell} colSpan={2}>
          {col.group}
        </td>,
      )
    } else {
      headerCells.push(
        <td key={col.key} className={headCell} rowSpan={2}>
          {col.label}
        </td>,
      )
    }
  }

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1200 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          {COLUMNS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          {editable && <col style={{ width: '4%' }} />}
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
            <td
              className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`}
              colSpan={4}
            >
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={totalCols - 5}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">
                      DOC NO :
                    </td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="PRD/R/01"
                        align="center"
                        onChange={(v) => onFieldChange?.('doc_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">
                      REV NO :
                    </td>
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
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">
                      REV DATE :
                    </td>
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

          {/* ── Dark banner: DAILY PRODUCTION PLAN CUM REPORT [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={totalCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>DAILY PRODUCTION PLAN CUM REPORT</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>DAILY PRODUCTION PLAN CUM REPORT - {data.title.toUpperCase()}</span>
              ) : (
                <span>DAILY PRODUCTION PLAN CUM REPORT</span>
              )}
            </td>
          </tr>

          {/* ── Column headers (2 rows: grouped "Actual Qty" / "N.C Products in Qty") ── */}
          <tr>
            {headerCells}
            {editable && <td className={headCell} rowSpan={2} aria-label="Row actions" />}
          </tr>
          <tr>
            <td className={headCell}>Produced</td>
            <td className={headCell}>Accepted</td>
            <td className={headCell}>Rejected</td>
            <td className={headCell}>Rework</td>
          </tr>

          {/* ── Body: flat rows, one per day/operation entry ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.entry_date}
                  editable={editable}
                  type="date"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'entry_date', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.operator_name}
                  editable={editable}
                  placeholder="Operator"
                  onChange={(v) => onRowChange?.(ri, 'operator_name', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.customer_name}
                  editable={editable}
                  placeholder="Customer"
                  onChange={(v) => onRowChange?.(ri, 'customer_name', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.part_name}
                  editable={editable}
                  placeholder="Part name"
                  onChange={(v) => onRowChange?.(ri, 'part_name', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.oc_po_no}
                  editable={editable}
                  placeholder="-"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'oc_po_no', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.operation}
                  editable={editable}
                  placeholder="Operation"
                  onChange={(v) => onRowChange?.(ri, 'operation', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.planned_qty}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'planned_qty', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.produced_qty}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'produced_qty', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.accepted_qty}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'accepted_qty', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.rejected_qty}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'rejected_qty', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.rework_qty}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'rework_qty', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.running_time_hrs}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'running_time_hrs', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.down_time_hrs}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'down_time_hrs', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.reason}
                  editable={editable}
                  placeholder="Reason"
                  onChange={(v) => onRowChange?.(ri, 'reason', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.remarks}
                  editable={editable}
                  placeholder="-"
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
        </tbody>
      </table>
    </div>
  )
}
