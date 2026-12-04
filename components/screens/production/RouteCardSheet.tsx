'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface RouteCardRow {
  process_name: string
  start_date: string
  end_date: string
  process_qty: string
  processed_by: string
  machine_number: string
  accepted_qty: string
  rej_qty: string
  inspected_by: string
  remarks: string
}

export interface RouteCardData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  oc_number: string
  oc_date: string
  customer_name: string
  customer_code: string
  product_description: string
  product_code: string
  expected_delivery_date: string
  completed_date: string
  team: string
  route_card_no: string

  signature: string
  invoice_no: string
  inv_date: string

  rows: RouteCardRow[]
}

export const EMPTY_ROUTE_CARD_ROW: RouteCardRow = {
  process_name: '',
  start_date: '',
  end_date: '',
  process_qty: '',
  processed_by: '',
  machine_number: '',
  accepted_qty: '',
  rej_qty: '',
  inspected_by: '',
  remarks: '',
}

export const EMPTY_ROUTE_CARD: RouteCardData = {
  title: '',
  doc_no: 'PRD/R/02',
  rev_no: '00',
  rev_date: '01.12.2022',
  oc_number: '',
  oc_date: '',
  customer_name: '',
  customer_code: '',
  product_description: '',
  product_code: '',
  expected_delivery_date: '',
  completed_date: '',
  team: '',
  route_card_no: '',
  signature: '',
  invoice_no: '',
  inv_date: '',
  rows: [{ ...EMPTY_ROUTE_CARD_ROW }],
}

/** Renders an ISO date as dd-mm-yyyy to match the printed form. */
export function formatRouteCardDMY(iso: string) {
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
const labelCell = `${cellBase} font-semibold text-blue-700 bg-white`
const valueCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside RouteCardSheet would create a new component type
 * on every keystroke, making React unmount/remount the <input> and drop
 * focus after a single character.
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
        {type === 'date' ? formatRouteCardDMY(value) || '\u00A0' : value || '\u00A0'}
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

// Leaf columns in on-screen order. "Process date" is a 2-wide header group
// spanning Start date / End date, matching the paper form.
const COLUMNS: Array<{ key: keyof RouteCardRow; label: string; width: string; group?: string; type?: 'text' | 'date'; placeholder?: string }> = [
  { key: 'process_name', label: 'Process Name', width: '16%' },
  { key: 'start_date', label: 'Start date', width: '8%', group: 'Process date', type: 'date' },
  { key: 'end_date', label: 'End date', width: '8%', group: 'Process date', type: 'date' },
  { key: 'process_qty', label: 'Process qty', width: '8%', placeholder: '0' },
  { key: 'processed_by', label: 'Processed By (Name)', width: '12%' },
  { key: 'machine_number', label: 'Machine Number', width: '10%' },
  { key: 'accepted_qty', label: 'Accepted Qty', width: '8%', placeholder: '0' },
  { key: 'rej_qty', label: 'Rej Qty', width: '7%', placeholder: '0' },
  { key: 'inspected_by', label: 'Inspected by (Name)', width: '12%' },
  { key: 'remarks', label: 'Remarks', width: '11%' },
]

function FieldRow({
  leftLabel,
  leftValue,
  leftEditable,
  onLeftChange,
  leftType,
  rightLabel,
  rightValue,
  rightEditable,
  onRightChange,
  rightType,
  totalCols,
}: {
  leftLabel: string
  leftValue: string
  leftEditable: boolean
  onLeftChange?: (v: string) => void
  leftType?: 'text' | 'date'
  rightLabel: string
  rightValue: string
  rightEditable: boolean
  onRightChange?: (v: string) => void
  rightType?: 'text' | 'date'
  totalCols: number
}) {
  const half = Math.max(1, Math.floor(totalCols / 2))
  return (
    <tr>
      <td className={labelCell} colSpan={1}>
        {leftLabel}
      </td>
      <td className={valueCell} colSpan={half - 1}>
        <CellInput value={leftValue} editable={leftEditable} onChange={onLeftChange} type={leftType} />
      </td>
      <td className={labelCell} colSpan={1}>
        {rightLabel}
      </td>
      <td className={valueCell} colSpan={totalCols - half - 1}>
        <CellInput value={rightValue} editable={rightEditable} onChange={onRightChange} type={rightType} />
      </td>
    </tr>
  )
}

/**
 * Renders the "ROUTE CARD" form (Doc No: PRD/R/02) in the exact
 * bordered-table layout of the paper original — logo / VITHRAM INDIA /
 * doc-control block, the dark "ROUTE CARD" banner, the OC/Customer/Product
 * detail fields, the process table with the grouped "Process date"
 * (Start date / End date) header, and the Signature / Invoice footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report), with an "Add Row" button and a per-row trash icon so the table
 * can grow or shrink freely.
 */
export function RouteCardSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: RouteCardData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<RouteCardData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof RouteCardRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
}) {
  const totalCols = 1 + COLUMNS.length + (editable ? 1 : 0) // + S.no column (+ row actions)

  // Build the grouped header row: consecutive columns sharing the same
  // `group` collapse into one colSpan-2 cell; everything else is rowSpan-2.
  const headerCells: React.ReactNode[] = []
  for (let i = 0; i < COLUMNS.length; i++) {
    const col = COLUMNS[i]
    if (col.group) {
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

  const detailCols = 1 + COLUMNS.length + (editable ? 1 : 0) // reuse total width for detail rows

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1200 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '4%' }} />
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={5}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={detailCols - 6}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="PRD/R/02"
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

          {/* ── Dark banner: ROUTE CARD [- <title>] ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={detailCols}
            >
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>ROUTE CARD</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>ROUTE CARD - {data.title.toUpperCase()}</span>
              ) : (
                <span>ROUTE CARD</span>
              )}
            </td>
          </tr>

          {/* ── OC / Customer / Product detail fields ── */}
          <FieldRow
            leftLabel="OC number"
            leftValue={data.oc_number}
            leftEditable={editable}
            onLeftChange={(v) => onFieldChange?.('oc_number', v)}
            rightLabel="OC  Date"
            rightValue={data.oc_date}
            rightEditable={editable}
            onRightChange={(v) => onFieldChange?.('oc_date', v)}
            rightType="date"
            totalCols={detailCols}
          />
          <FieldRow
            leftLabel="Customer Name"
            leftValue={data.customer_name}
            leftEditable={editable}
            onLeftChange={(v) => onFieldChange?.('customer_name', v)}
            rightLabel="Customer code"
            rightValue={data.customer_code}
            rightEditable={editable}
            onRightChange={(v) => onFieldChange?.('customer_code', v)}
            totalCols={detailCols}
          />
          <FieldRow
            leftLabel="Product description"
            leftValue={data.product_description}
            leftEditable={editable}
            onLeftChange={(v) => onFieldChange?.('product_description', v)}
            rightLabel="Product code"
            rightValue={data.product_code}
            rightEditable={editable}
            onRightChange={(v) => onFieldChange?.('product_code', v)}
            totalCols={detailCols}
          />
          <FieldRow
            leftLabel="Expected delivery date"
            leftValue={data.expected_delivery_date}
            leftEditable={editable}
            onLeftChange={(v) => onFieldChange?.('expected_delivery_date', v)}
            leftType="date"
            rightLabel="Completed date"
            rightValue={data.completed_date}
            rightEditable={editable}
            onRightChange={(v) => onFieldChange?.('completed_date', v)}
            rightType="date"
            totalCols={detailCols}
          />
          <FieldRow
            leftLabel="Team"
            leftValue={data.team}
            leftEditable={editable}
            onLeftChange={(v) => onFieldChange?.('team', v)}
            rightLabel="Route card No"
            rightValue={data.route_card_no}
            rightEditable={editable}
            onRightChange={(v) => onFieldChange?.('route_card_no', v)}
            totalCols={detailCols}
          />

          {/* ── Column headers (2 rows: grouped "Process date") ── */}
          <tr>
            <td className={headCell} rowSpan={2}>
              S.no
            </td>
            {headerCells}
            {editable && <td className={headCell} rowSpan={2} aria-label="Row actions" />}
          </tr>
          <tr>
            <td className={headCell}>Start date</td>
            <td className={headCell}>End date</td>
          </tr>

          {/* ── Body: flat rows, one per process step ── */}
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
              <td className={bodyCell}>
                <CellInput
                  value={row.process_name}
                  editable={editable}
                  placeholder="Process"
                  onChange={(v) => onRowChange?.(ri, 'process_name', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.start_date}
                  editable={editable}
                  type="date"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'start_date', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.end_date}
                  editable={editable}
                  type="date"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'end_date', v)}
                />
              </td>
              <td className={`${bodyCell} text-center`}>
                <CellInput
                  value={row.process_qty}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'process_qty', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.processed_by}
                  editable={editable}
                  placeholder="Name"
                  onChange={(v) => onRowChange?.(ri, 'processed_by', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.machine_number}
                  editable={editable}
                  placeholder="-"
                  onChange={(v) => onRowChange?.(ri, 'machine_number', v)}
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
                  value={row.rej_qty}
                  editable={editable}
                  placeholder="0"
                  align="center"
                  onChange={(v) => onRowChange?.(ri, 'rej_qty', v)}
                />
              </td>
              <td className={bodyCell}>
                <CellInput
                  value={row.inspected_by}
                  editable={editable}
                  placeholder="Name"
                  onChange={(v) => onRowChange?.(ri, 'inspected_by', v)}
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
              <td className={`${bodyCell} p-1`} colSpan={detailCols}>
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

          {/* ── Footer: Signature | Invoice no | Inv date ── */}
          <tr>
            <td className={labelCell} colSpan={2}>
              Signature
            </td>
            <td className={valueCell} colSpan={2}>
              <CellInput
                value={data.signature}
                editable={editable}
                placeholder="Signature"
                onChange={(v) => onFieldChange?.('signature', v)}
              />
            </td>
            <td className={labelCell} colSpan={2}>
              Invoice no
            </td>
            <td className={valueCell} colSpan={2}>
              <CellInput
                value={data.invoice_no}
                editable={editable}
                placeholder="-"
                onChange={(v) => onFieldChange?.('invoice_no', v)}
              />
            </td>
            <td className={labelCell} colSpan={1}>
              Inv date
            </td>
            <td className={valueCell} colSpan={Math.max(1, detailCols - 9)}>
              <CellInput
                value={data.inv_date}
                editable={editable}
                type="date"
                onChange={(v) => onFieldChange?.('inv_date', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
