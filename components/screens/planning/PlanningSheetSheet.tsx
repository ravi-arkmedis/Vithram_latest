'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface PlanningItemRow {
  description: string
  spec: string
  required_qty: string
  stock_qty: string
  procure_qty: string
  supplier_po: string
  required_date: string
  remarks: string
}

export interface OutsourcingRow {
  operation_name: string
  qty: string
  supplier_code: string
  supplier_name: string
  poll: string
  target_start: string
  target_end: string
  critical_stage: string
  abc_rep: string
  remarks: string
}

export interface ReworkRow {
  supplier_code: string
  part_name: string
  operation_name: string
  planned_qty: string
  produced_qty: string
  accepted_qty: string
  rejected_qty: string
  rework_reason: string
  rework_detail: string
  rework_status: string
  verified_by: string
  delivery_target: string
  delivery_actual: string
  delivery_reason: string
  remarks: string
}

export type PlanningRowSection = 'items' | 'packing_rows' | 'outsourcing_rows' | 'rework_rows'

export interface PlanningSheetData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string
  sheet_no: string

  customer_name: string
  product_description: string
  packing_description: string

  po_number: string
  delivery_date: string
  logistics: string
  planned_on: string

  items: PlanningItemRow[]
  packing_rows: PlanningItemRow[]

  outsourcing_part_name: string
  outsourcing_qty: string
  outsourcing_drg_no: string
  outsourcing_rows: OutsourcingRow[]

  logistics_service_provider_plan: string
  logistics_service_provider_actual: string
  logistics_budget_plan: string
  logistics_budget_actual: string
  fir_ref_no: string
  dispatch_ref_no: string
  invoice_no: string
  packing_checklist_verified: boolean

  prepared_by_1: string
  prepared_date_1: string
  reviewed_by_1: string
  reviewed_date_1: string

  rework_rows: ReworkRow[]

  supplier_ncr_no: string
  ncr_raised_by: string
  ncr_closure_status: string

  lesson_positives: string
  lesson_negatives: string

  prepared_by_2: string
  prepared_date_2: string
  reviewed_by_2: string
  reviewed_date_2: string
}

export const EMPTY_PLANNING_ITEM_ROW: PlanningItemRow = {
  description: '',
  spec: '',
  required_qty: '',
  stock_qty: '',
  procure_qty: '',
  supplier_po: '',
  required_date: '',
  remarks: '',
}

export const EMPTY_OUTSOURCING_ROW: OutsourcingRow = {
  operation_name: '',
  qty: '',
  supplier_code: '',
  supplier_name: '',
  poll: '',
  target_start: '',
  target_end: '',
  critical_stage: '',
  abc_rep: '',
  remarks: '',
}

export const EMPTY_REWORK_ROW: ReworkRow = {
  supplier_code: '',
  part_name: '',
  operation_name: '',
  planned_qty: '',
  produced_qty: '',
  accepted_qty: '',
  rejected_qty: '',
  rework_reason: '',
  rework_detail: '',
  rework_status: '',
  verified_by: '',
  delivery_target: '',
  delivery_actual: '',
  delivery_reason: '',
  remarks: '',
}

export const EMPTY_PLANNING_SHEET: PlanningSheetData = {
  title: '',
  doc_no: 'PLN/R/01',
  rev_no: '00',
  rev_date: '01.12.2022',
  sheet_no: '',

  customer_name: '',
  product_description: '',
  packing_description: '',

  po_number: '',
  delivery_date: '',
  logistics: '',
  planned_on: '',

  items: [{ ...EMPTY_PLANNING_ITEM_ROW }],
  packing_rows: [{ ...EMPTY_PLANNING_ITEM_ROW }],

  outsourcing_part_name: '',
  outsourcing_qty: '',
  outsourcing_drg_no: '',
  outsourcing_rows: [{ ...EMPTY_OUTSOURCING_ROW }],

  logistics_service_provider_plan: '',
  logistics_service_provider_actual: '',
  logistics_budget_plan: '',
  logistics_budget_actual: '',
  fir_ref_no: '',
  dispatch_ref_no: '',
  invoice_no: '',
  packing_checklist_verified: false,

  prepared_by_1: '',
  prepared_date_1: '',
  reviewed_by_1: '',
  reviewed_date_1: '',

  rework_rows: [{ ...EMPTY_REWORK_ROW }],

  supplier_ncr_no: '',
  ncr_raised_by: '',
  ncr_closure_status: '',

  lesson_positives: '',
  lesson_negatives: '',

  prepared_by_2: '',
  prepared_date_2: '',
  reviewed_by_2: '',
  reviewed_date_2: '',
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
const labelCell = `${cellBase} font-semibold bg-slate-50`
const bannerCell = 'border border-black bg-slate-700 text-white font-bold text-center text-[13px] px-2 py-1.5'
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders — defining
 * it inside PlanningSheetSheet would recreate the component type on every
 * keystroke and drop input focus after one character (same fix already
 * applied on the other sheet forms in this codebase).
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

function AddRowButton({ onClick, colSpan }: { onClick?: () => void; colSpan: number }) {
  return (
    <tr>
      <td className={`${bodyCell} p-1`} colSpan={colSpan}>
        <button
          type="button"
          onClick={onClick}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Row
        </button>
      </td>
    </tr>
  )
}

function RemoveRowButton({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      title="Remove this row"
      onClick={onClick}
      className="w-5 h-5 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 transition-colors mx-auto"
    >
      <Trash2 className="w-3 h-3 text-red-600" />
    </button>
  )
}

const ITEM_COLUMNS: Array<{ label: string; width: string }> = [
  { label: 'S.No', width: '4%' },
  { label: 'Description', width: '26%' },
  { label: 'Spec', width: '16%' },
  { label: 'Required Qty', width: '9%' },
  { label: 'Stock in hand Qty', width: '10%' },
  { label: 'To Procure Qty', width: '9%' },
  { label: 'Supplier PO #', width: '10%' },
  { label: 'Required Date', width: '9%' },
  { label: 'Remarks', width: '7%' },
]

function ItemsTable({
  rows,
  editable,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  rows: PlanningItemRow[]
  editable: boolean
  onRowChange?: (index: number, field: keyof PlanningItemRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (index: number) => void
}) {
  const totalCols = ITEM_COLUMNS.length + (editable ? 1 : 0)
  return (
    <table className="w-full border-2 border-black border-collapse table-fixed">
      <colgroup>
        {ITEM_COLUMNS.map((c) => (
          <col key={c.label} style={{ width: c.width }} />
        ))}
        {editable && <col style={{ width: '4%' }} />}
      </colgroup>
      <tbody>
        <tr>
          {ITEM_COLUMNS.map((c) => (
            <td key={c.label} className={headCell}>
              {c.label}
            </td>
          ))}
          {editable && <td className={headCell} aria-label="Row actions" />}
        </tr>
        {rows.map((row, ri) => (
          <tr key={ri}>
            <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
            <td className={bodyCell}>
              <CellInput value={row.description} editable={editable} placeholder="Description" onChange={(v) => onRowChange?.(ri, 'description', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.spec} editable={editable} placeholder="Spec" onChange={(v) => onRowChange?.(ri, 'spec', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.required_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'required_qty', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.stock_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'stock_qty', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.procure_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'procure_qty', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.supplier_po} editable={editable} align="center" placeholder="-" onChange={(v) => onRowChange?.(ri, 'supplier_po', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.required_date} editable={editable} type="date" align="center" onChange={(v) => onRowChange?.(ri, 'required_date', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.remarks} editable={editable} align="center" placeholder="-" onChange={(v) => onRowChange?.(ri, 'remarks', v)} />
            </td>
            {editable && (
              <td className={`${bodyCell} text-center p-1`}>
                <RemoveRowButton onClick={() => onRemoveRow?.(ri)} />
              </td>
            )}
          </tr>
        ))}
        {editable && <AddRowButton onClick={onAddRow} colSpan={totalCols} />}
      </tbody>
    </table>
  )
}

/**
 * Renders the combined Planning Sheet (Doc No: PLN/R/01) in the exact
 * bordered-table layout of the two paper originals: the customer / input /
 * items / packing-material / outsourcing / logistics section, followed by
 * the supplier rework & delivery grid, NCR block and Lesson Learnt section.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved sheet) and a live input (filling in a new
 * sheet). Row-array sections (items, packing_rows, outsourcing_rows,
 * rework_rows) get an "Add Row" button and a per-row trash icon so the user
 * can grow or shrink each table freely.
 */
export function PlanningSheetSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  data: PlanningSheetData
  editable?: boolean
  onFieldChange?: <K extends keyof PlanningSheetData>(field: K, value: PlanningSheetData[K]) => void
  onRowChange?: (section: PlanningRowSection, index: number, field: string, value: string) => void
  onAddRow?: (section: PlanningRowSection) => void
  onRemoveRow?: (section: PlanningRowSection, index: number) => void
}) {
  return (
    <div className="bg-white text-black font-sans space-y-4" style={{ minWidth: 900 }}>
      {/* ── Header: logo | VITHRAM INDIA | doc control block ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '8%' }} />
          <col style={{ width: '52%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '20%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={`${cellBase} border-2 text-center`}>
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={2}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput value={data.doc_no} editable={editable} placeholder="PLN/R/01" align="center" onChange={(v) => onFieldChange?.('doc_no', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput value={data.rev_no} editable={editable} placeholder="00" align="center" onChange={(v) => onFieldChange?.('rev_no', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV DATE :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput value={data.rev_date} editable={editable} placeholder="01.12.2022" align="center" onChange={(v) => onFieldChange?.('rev_date', v)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td className={bannerCell} colSpan={3}>
              PLANNING SHEET
              {editable ? (
                <span className="inline-flex items-center gap-2 ml-3 font-normal text-[11px] normal-case">
                  <CellInput value={data.title} editable placeholder="Title, e.g. VMV S22 B-TYPE" onChange={(v) => onFieldChange?.('title', v)} />
                </span>
              ) : data.title ? (
                ` - ${data.title.toUpperCase()}`
              ) : null}
            </td>
            <td className={`${cellBase} border-2 text-[11px]`}>
              <span className="font-semibold">No : </span>
              <CellInput value={data.sheet_no} editable={editable} placeholder="—" onChange={(v) => onFieldChange?.('sheet_no', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Customer & Product Details / Input ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={bannerCell}>CUSTOMER &amp; PRODUCT DETAILS</td>
            <td className={bannerCell}>INPUT</td>
          </tr>
          <tr>
            <td className={`${cellBase} p-0`}>
              <table className="w-full border-collapse table-fixed">
                <colgroup>
                  <col style={{ width: '35%' }} />
                  <col style={{ width: '65%' }} />
                </colgroup>
                <tbody>
                  <tr>
                    <td className={labelCell}>Customer Name :</td>
                    <td className={bodyCell}>
                      <CellInput value={data.customer_name} editable={editable} placeholder="Customer name" onChange={(v) => onFieldChange?.('customer_name', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className={labelCell}>Product Description :</td>
                    <td className={bodyCell}>
                      <CellInput value={data.product_description} editable={editable} placeholder="Product description" onChange={(v) => onFieldChange?.('product_description', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className={labelCell}>Packing Description :</td>
                    <td className={bodyCell}>
                      <CellInput value={data.packing_description} editable={editable} placeholder="Packing description" onChange={(v) => onFieldChange?.('packing_description', v)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
            <td className={`${cellBase} p-0`}>
              <table className="w-full border-collapse table-fixed">
                <colgroup>
                  <col style={{ width: '35%' }} />
                  <col style={{ width: '65%' }} />
                </colgroup>
                <tbody>
                  <tr>
                    <td className={labelCell}>P.O :</td>
                    <td className={bodyCell}>
                      <CellInput value={data.po_number} editable={editable} placeholder="PO number" onChange={(v) => onFieldChange?.('po_number', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className={labelCell}>Delivery dt :</td>
                    <td className={bodyCell}>
                      <CellInput value={data.delivery_date} editable={editable} type="date" onChange={(v) => onFieldChange?.('delivery_date', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className={labelCell}>Logistics :</td>
                    <td className={bodyCell}>
                      <CellInput value={data.logistics} editable={editable} placeholder="Logistics" onChange={(v) => onFieldChange?.('logistics', v)} />
                    </td>
                  </tr>
                  <tr>
                    <td className={labelCell}>Plannned on :</td>
                    <td className={bodyCell}>
                      <CellInput value={data.planned_on} editable={editable} type="date" onChange={(v) => onFieldChange?.('planned_on', v)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Items table ── */}
      <ItemsTable
        rows={data.items}
        editable={editable}
        onRowChange={(i, f, v) => onRowChange?.('items', i, f, v)}
        onAddRow={() => onAddRow?.('items')}
        onRemoveRow={(i) => onRemoveRow?.('items', i)}
      />

      {/* ── Packing Material ── */}
      <table className="w-full border-2 border-black border-collapse">
        <tbody>
          <tr>
            <td className={bannerCell}>PACKING MATERIAL</td>
          </tr>
        </tbody>
      </table>
      <ItemsTable
        rows={data.packing_rows}
        editable={editable}
        onRowChange={(i, f, v) => onRowChange?.('packing_rows', i, f, v)}
        onAddRow={() => onAddRow?.('packing_rows')}
        onRemoveRow={(i) => onRemoveRow?.('packing_rows', i)}
      />

      {/* ── Outsourcing ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={bannerCell} colSpan={4}>
              OUTSOURCING
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Part Name / No :</td>
            <td className={bodyCell}>
              <CellInput value={data.outsourcing_part_name} editable={editable} onChange={(v) => onFieldChange?.('outsourcing_part_name', v)} />
            </td>
            <td className={labelCell}>Qty :</td>
            <td className={bodyCell}>
              <CellInput value={data.outsourcing_qty} editable={editable} align="center" onChange={(v) => onFieldChange?.('outsourcing_qty', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Drg No :</td>
            <td className={bodyCell} colSpan={3}>
              <CellInput value={data.outsourcing_drg_no} editable={editable} onChange={(v) => onFieldChange?.('outsourcing_drg_no', v)} />
            </td>
          </tr>
        </tbody>
      </table>
      <OutsourcingTable
        rows={data.outsourcing_rows}
        editable={editable}
        onRowChange={(i, f, v) => onRowChange?.('outsourcing_rows', i, f, v)}
        onAddRow={() => onAddRow?.('outsourcing_rows')}
        onRemoveRow={(i) => onRemoveRow?.('outsourcing_rows', i)}
      />

      {/* ── Logistics ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={bannerCell} colSpan={4}>
              LOGISTICS
            </td>
          </tr>
          <tr>
            <td className={headCell} />
            <td className={headCell}>Plan</td>
            <td className={headCell} colSpan={2}>
              Actual
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Service Provider Name :</td>
            <td className={bodyCell}>
              <CellInput value={data.logistics_service_provider_plan} editable={editable} onChange={(v) => onFieldChange?.('logistics_service_provider_plan', v)} />
            </td>
            <td className={bodyCell} colSpan={2}>
              <CellInput value={data.logistics_service_provider_actual} editable={editable} onChange={(v) => onFieldChange?.('logistics_service_provider_actual', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Budget :</td>
            <td className={bodyCell}>
              <CellInput value={data.logistics_budget_plan} editable={editable} onChange={(v) => onFieldChange?.('logistics_budget_plan', v)} />
            </td>
            <td className={bodyCell} colSpan={2}>
              <CellInput value={data.logistics_budget_actual} editable={editable} onChange={(v) => onFieldChange?.('logistics_budget_actual', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>FIR Ref # :</td>
            <td className={bodyCell} colSpan={3}>
              <CellInput value={data.fir_ref_no} editable={editable} onChange={(v) => onFieldChange?.('fir_ref_no', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Deaptach ref # :</td>
            <td className={bodyCell} colSpan={3}>
              <CellInput value={data.dispatch_ref_no} editable={editable} onChange={(v) => onFieldChange?.('dispatch_ref_no', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Invoice # :</td>
            <td className={bodyCell} colSpan={3}>
              <CellInput value={data.invoice_no} editable={editable} onChange={(v) => onFieldChange?.('invoice_no', v)} />
            </td>
          </tr>
          <tr>
            <td className={`${cellBase}`} colSpan={4}>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.packing_checklist_verified}
                  disabled={!editable}
                  onChange={(e) => onFieldChange?.('packing_checklist_verified', e.target.checked)}
                  className="w-4 h-4"
                />
                <span>As per Packing Checklist &mdash; if verified, put a (&radic;) mark in the box</span>
              </label>
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Footer 1: Prepared By / Reviewed &amp; Approved By ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '20%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '30%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Prepared By :</td>
            <td className={bodyCell}>
              <CellInput value={data.prepared_by_1} editable={editable} onChange={(v) => onFieldChange?.('prepared_by_1', v)} />
            </td>
            <td className={labelCell}>Reviewed &amp; Approved By :</td>
            <td className={bodyCell}>
              <CellInput value={data.reviewed_by_1} editable={editable} onChange={(v) => onFieldChange?.('reviewed_by_1', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Date :</td>
            <td className={bodyCell}>
              <CellInput value={data.prepared_date_1} editable={editable} type="date" onChange={(v) => onFieldChange?.('prepared_date_1', v)} />
            </td>
            <td className={labelCell}>Date :</td>
            <td className={bodyCell}>
              <CellInput value={data.reviewed_date_1} editable={editable} type="date" onChange={(v) => onFieldChange?.('reviewed_date_1', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Supplier Rework &amp; Delivery grid ── */}
      <ReworkTable
        rows={data.rework_rows}
        editable={editable}
        onRowChange={(i, f, v) => onRowChange?.('rework_rows', i, f, v)}
        onAddRow={() => onAddRow?.('rework_rows')}
        onRemoveRow={(i) => onRemoveRow?.('rework_rows', i)}
      />

      {/* ── Supplier NCR ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '16%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '16%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '17%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Supplier NCR # :</td>
            <td className={bodyCell}>
              <CellInput value={data.supplier_ncr_no} editable={editable} onChange={(v) => onFieldChange?.('supplier_ncr_no', v)} />
            </td>
            <td className={labelCell}>NCR raised By :</td>
            <td className={bodyCell}>
              <CellInput value={data.ncr_raised_by} editable={editable} onChange={(v) => onFieldChange?.('ncr_raised_by', v)} />
            </td>
            <td className={labelCell}>NCR Closure Status :</td>
            <td className={bodyCell}>
              <CellInput value={data.ncr_closure_status} editable={editable} onChange={(v) => onFieldChange?.('ncr_closure_status', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Lesson Learnt ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={bannerCell} colSpan={2}>
              LESSON LEARNT
            </td>
          </tr>
          <tr>
            <td className={headCell}>POSITIVES</td>
            <td className={headCell}>NEGATIVES</td>
          </tr>
          <tr>
            <td className={`${bodyCell} align-top`} style={{ height: 90 }}>
              {editable ? (
                <textarea
                  value={data.lesson_positives}
                  onChange={(e) => onFieldChange?.('lesson_positives', e.target.value)}
                  placeholder="Positives"
                  className="w-full h-20 bg-transparent outline-none resize-none text-[11.5px] text-black"
                />
              ) : (
                <div className="whitespace-pre-wrap min-h-[5rem]">{data.lesson_positives || '\u00A0'}</div>
              )}
            </td>
            <td className={`${bodyCell} align-top`} style={{ height: 90 }}>
              {editable ? (
                <textarea
                  value={data.lesson_negatives}
                  onChange={(e) => onFieldChange?.('lesson_negatives', e.target.value)}
                  placeholder="Negatives"
                  className="w-full h-20 bg-transparent outline-none resize-none text-[11.5px] text-black"
                />
              ) : (
                <div className="whitespace-pre-wrap min-h-[5rem]">{data.lesson_negatives || '\u00A0'}</div>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Footer 2: Prepared By / Reviewed By ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '20%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '30%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Prepared By :</td>
            <td className={bodyCell}>
              <CellInput value={data.prepared_by_2} editable={editable} onChange={(v) => onFieldChange?.('prepared_by_2', v)} />
            </td>
            <td className={labelCell}>Reviewed by :</td>
            <td className={bodyCell}>
              <CellInput value={data.reviewed_by_2} editable={editable} onChange={(v) => onFieldChange?.('reviewed_by_2', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Date :</td>
            <td className={bodyCell}>
              <CellInput value={data.prepared_date_2} editable={editable} type="date" onChange={(v) => onFieldChange?.('prepared_date_2', v)} />
            </td>
            <td className={labelCell}>Date :</td>
            <td className={bodyCell}>
              <CellInput value={data.reviewed_date_2} editable={editable} type="date" onChange={(v) => onFieldChange?.('reviewed_date_2', v)} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

const OUTSOURCING_COLUMNS: Array<{ label: string; width: string }> = [
  { label: 'S.No', width: '4%' },
  { label: 'Operation name / No.', width: '16%' },
  { label: 'Qty', width: '6%' },
  { label: 'Supplier Code', width: '10%' },
  { label: 'Supplier Name', width: '14%' },
  { label: 'Poll', width: '6%' },
  { label: 'Target Start', width: '9%' },
  { label: 'Target End', width: '9%' },
  { label: 'Critical Stage', width: '8%' },
  { label: 'ABC Company rep', width: '11%' },
  { label: 'Remarks', width: '7%' },
]

function OutsourcingTable({
  rows,
  editable,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  rows: OutsourcingRow[]
  editable: boolean
  onRowChange?: (index: number, field: keyof OutsourcingRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (index: number) => void
}) {
  const totalCols = OUTSOURCING_COLUMNS.length + (editable ? 1 : 0)
  return (
    <table className="w-full border-2 border-black border-collapse table-fixed">
      <colgroup>
        {OUTSOURCING_COLUMNS.map((c) => (
          <col key={c.label} style={{ width: c.width }} />
        ))}
        {editable && <col style={{ width: '4%' }} />}
      </colgroup>
      <tbody>
        <tr>
          {OUTSOURCING_COLUMNS.map((c) => (
            <td key={c.label} className={headCell}>
              {c.label}
            </td>
          ))}
          {editable && <td className={headCell} aria-label="Row actions" />}
        </tr>
        {rows.map((row, ri) => (
          <tr key={ri}>
            <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
            <td className={bodyCell}>
              <CellInput value={row.operation_name} editable={editable} placeholder="Operation name / No." onChange={(v) => onRowChange?.(ri, 'operation_name', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'qty', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.supplier_code} editable={editable} align="center" placeholder="-" onChange={(v) => onRowChange?.(ri, 'supplier_code', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.supplier_name} editable={editable} placeholder="Supplier name" onChange={(v) => onRowChange?.(ri, 'supplier_name', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.poll} editable={editable} align="center" placeholder="-" onChange={(v) => onRowChange?.(ri, 'poll', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.target_start} editable={editable} type="date" align="center" onChange={(v) => onRowChange?.(ri, 'target_start', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.target_end} editable={editable} type="date" align="center" onChange={(v) => onRowChange?.(ri, 'target_end', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.critical_stage} editable={editable} align="center" placeholder="-" onChange={(v) => onRowChange?.(ri, 'critical_stage', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.abc_rep} editable={editable} placeholder="ABC Company rep" onChange={(v) => onRowChange?.(ri, 'abc_rep', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.remarks} editable={editable} align="center" placeholder="-" onChange={(v) => onRowChange?.(ri, 'remarks', v)} />
            </td>
            {editable && (
              <td className={`${bodyCell} text-center p-1`}>
                <RemoveRowButton onClick={() => onRemoveRow?.(ri)} />
              </td>
            )}
          </tr>
        ))}
        {editable && <AddRowButton onClick={onAddRow} colSpan={totalCols} />}
      </tbody>
    </table>
  )
}

function ReworkTable({
  rows,
  editable,
  onRowChange,
  onAddRow,
  onRemoveRow,
}: {
  rows: ReworkRow[]
  editable: boolean
  onRowChange?: (index: number, field: keyof ReworkRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (index: number) => void
}) {
  const totalCols = 15 + (editable ? 1 : 0)
  return (
    <table className="w-full border-2 border-black border-collapse table-fixed">
      <colgroup>
        <col style={{ width: '3%' }} />
        <col style={{ width: '8%' }} />
        <col style={{ width: '8%' }} />
        <col style={{ width: '8%' }} />
        <col style={{ width: '5%' }} />
        <col style={{ width: '5%' }} />
        <col style={{ width: '5%' }} />
        <col style={{ width: '5%' }} />
        <col style={{ width: '6%' }} />
        <col style={{ width: '6%' }} />
        <col style={{ width: '5%' }} />
        <col style={{ width: '6%' }} />
        <col style={{ width: '6%' }} />
        <col style={{ width: '6%' }} />
        <col style={{ width: '7%' }} />
        {editable && <col style={{ width: '4%' }} />}
      </colgroup>
      <tbody>
        <tr>
          <td className={bannerCell} colSpan={totalCols}>
            SUPPLIER REWORK &amp; DELIVERY
          </td>
        </tr>
        <tr>
          <td className={headCell} rowSpan={2}>
            S.No
          </td>
          <td className={headCell} rowSpan={2}>
            Supplier Code / Name
          </td>
          <td className={headCell} rowSpan={2}>
            Part Name / No
          </td>
          <td className={headCell} rowSpan={2}>
            Operation Name
          </td>
          <td className={headCell} rowSpan={2}>
            Planned Qty
          </td>
          <td className={headCell} rowSpan={2}>
            Produced Qty
          </td>
          <td className={headCell} rowSpan={2}>
            Accepted Qty
          </td>
          <td className={headCell} rowSpan={2}>
            Rejected Qty
          </td>
          <td className={headCell} colSpan={4}>
            Rework Details
          </td>
          <td className={headCell} colSpan={2}>
            Delivery
          </td>
          <td className={headCell} rowSpan={2}>
            Remarks
          </td>
          {editable && <td className={headCell} rowSpan={2} aria-label="Row actions" />}
        </tr>
        <tr>
          <td className={headCell}>Reason</td>
          <td className={headCell}>Rework</td>
          <td className={headCell}>Its Status</td>
          <td className={headCell}>Verfied by</td>
          <td className={headCell}>Target</td>
          <td className={headCell}>Actual</td>
        </tr>
        {rows.map((row, ri) => (
          <tr key={ri}>
            <td className={`${bodyCell} text-center font-medium`}>{ri + 1}</td>
            <td className={bodyCell}>
              <CellInput value={row.supplier_code} editable={editable} placeholder="Supplier code / name" onChange={(v) => onRowChange?.(ri, 'supplier_code', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.part_name} editable={editable} placeholder="Part name / no" onChange={(v) => onRowChange?.(ri, 'part_name', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.operation_name} editable={editable} placeholder="Operation name" onChange={(v) => onRowChange?.(ri, 'operation_name', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.planned_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'planned_qty', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.produced_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'produced_qty', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.accepted_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'accepted_qty', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.rejected_qty} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'rejected_qty', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.rework_reason} editable={editable} placeholder="Reason" onChange={(v) => onRowChange?.(ri, 'rework_reason', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.rework_detail} editable={editable} placeholder="Rework" onChange={(v) => onRowChange?.(ri, 'rework_detail', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.rework_status} editable={editable} align="center" placeholder="Status" onChange={(v) => onRowChange?.(ri, 'rework_status', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.verified_by} editable={editable} placeholder="Verified by" onChange={(v) => onRowChange?.(ri, 'verified_by', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.delivery_target} editable={editable} type="date" align="center" onChange={(v) => onRowChange?.(ri, 'delivery_target', v)} />
            </td>
            <td className={`${bodyCell} text-center`}>
              <CellInput value={row.delivery_actual} editable={editable} type="date" align="center" onChange={(v) => onRowChange?.(ri, 'delivery_actual', v)} />
            </td>
            <td className={bodyCell}>
              <CellInput value={row.remarks} editable={editable} placeholder="Remarks" onChange={(v) => onRowChange?.(ri, 'remarks', v)} />
            </td>
            {editable && (
              <td className={`${bodyCell} text-center p-1`}>
                <RemoveRowButton onClick={() => onRemoveRow?.(ri)} />
              </td>
            )}
          </tr>
        ))}
        {editable && <AddRowButton onClick={onAddRow} colSpan={totalCols} />}
      </tbody>
    </table>
  )
}
