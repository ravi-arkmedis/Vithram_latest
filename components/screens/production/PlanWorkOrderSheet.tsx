'use client'

import React from 'react'

export interface PlanWorkOrderData {
  doc_no: string
  rev_no: string
  rev_date: string
  work_order_no: string
  wo_date: string
  product_description: string
  customer_po_no: string
  customer_po_date: string
  customer_name: string
  req_date: string
  req_qty: string
  dc_inv_no: string
  dc_inv_date: string
  machine_sl_no: string
  customer_requirements: string
  process_explanation: string
  issued_by: string
  received_by: string
}

export const EMPTY_PLAN_WORK_ORDER: PlanWorkOrderData = {
  doc_no: 'PLN/R/02',
  rev_no: '00',
  rev_date: '01.12.2022',
  work_order_no: '',
  wo_date: '',
  product_description: '',
  customer_po_no: '',
  customer_po_date: '',
  customer_name: '',
  req_date: '',
  req_qty: '',
  dc_inv_no: '',
  dc_inv_date: '',
  machine_sl_no: '',
  customer_requirements: '',
  process_explanation: '',
  issued_by: '',
  received_by: '',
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

const cellBase = 'border border-black px-2 py-1.5 text-black text-[12px] align-middle'
const labelCell = `${cellBase} font-semibold bg-slate-50`
const inputCls = 'w-full bg-transparent outline-none text-[12px] text-black'

/**
 * Module-scope so the component identity is stable across renders. Declaring
 * this inside PlanWorkOrderSheet would create a new component type on every
 * keystroke, making React unmount/remount the <input> and drop focus after a
 * single character.
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  type = 'text',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
}) {
  if (!editable) {
    return <span>{(type === 'date' ? formatDMY(value) : value) || '\u00A0'}</span>
  }
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={inputCls}
    />
  )
}

function CellTextarea({
  value,
  editable,
  onChange,
  placeholder,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
}) {
  if (!editable) {
    return <p className="whitespace-pre-wrap min-h-[110px]">{value || '\u00A0'}</p>
  }
  return (
    <textarea
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      rows={5}
      className="w-full bg-transparent outline-none text-[12px] text-black resize-none min-h-[110px]"
    />
  )
}

/**
 * Renders the "WORK ORDER" form in the exact bordered-table layout of the
 * paper original (Doc No: PLN/R/02).
 *
 * `editable` swaps every cell between plain text (used for viewing, and
 * PDF download of a saved work order) and a live input (used while filling
 * in a new one).
 */
export function PlanWorkOrderSheet({
  data,
  editable = false,
  onFieldChange,
}: {
  data: PlanWorkOrderData
  editable?: boolean
  onFieldChange?: (field: keyof PlanWorkOrderData, value: string) => void
}) {
  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 720 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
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
              colSpan={1}
            >
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={2}>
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
                        placeholder="PLN/R/02"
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
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: WORK ORDER ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={4}
            >
              WORK ORDER
            </td>
          </tr>

          {/* ── Work Order No / Date ── */}
          <tr>
            <td className={labelCell}>Work Order No :</td>
            <td className={cellBase} colSpan={1}>
              <CellInput
                value={data.work_order_no}
                editable={editable}
                placeholder="WO number"
                onChange={(v) => onFieldChange?.('work_order_no', v)}
              />
            </td>
            <td className={labelCell}>Date</td>
            <td className={cellBase}>
              <CellInput
                value={data.wo_date}
                editable={editable}
                type="date"
                onChange={(v) => onFieldChange?.('wo_date', v)}
              />
            </td>
          </tr>

          {/* ── Product Description / Customer PO No & Date ── */}
          <tr>
            <td className={labelCell}>Product Description</td>
            <td className={cellBase}>
              <CellInput
                value={data.product_description}
                editable={editable}
                placeholder="Product description"
                onChange={(v) => onFieldChange?.('product_description', v)}
              />
            </td>
            <td className={labelCell}>Customer PO No. &amp; Date</td>
            <td className={`${cellBase} p-0`}>
              <table className="w-full h-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border-r border-black px-2 py-1.5 w-1/2">
                      <CellInput
                        value={data.customer_po_no}
                        editable={editable}
                        placeholder="PO No."
                        onChange={(v) => onFieldChange?.('customer_po_no', v)}
                      />
                    </td>
                    <td className="px-2 py-1.5 w-1/2">
                      <CellInput
                        value={data.customer_po_date}
                        editable={editable}
                        type="date"
                        onChange={(v) => onFieldChange?.('customer_po_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Customer Name / Req Date ── */}
          <tr>
            <td className={labelCell}>Customer Name</td>
            <td className={cellBase}>
              <CellInput
                value={data.customer_name}
                editable={editable}
                placeholder="Customer name"
                onChange={(v) => onFieldChange?.('customer_name', v)}
              />
            </td>
            <td className={labelCell}>Req. Date :</td>
            <td className={cellBase}>
              <CellInput
                value={data.req_date}
                editable={editable}
                type="date"
                onChange={(v) => onFieldChange?.('req_date', v)}
              />
            </td>
          </tr>

          {/* ── Req Qty / DC/Inv No & Date ── */}
          <tr>
            <td className={labelCell}>Req. Qty</td>
            <td className={cellBase}>
              <CellInput
                value={data.req_qty}
                editable={editable}
                placeholder="Quantity"
                onChange={(v) => onFieldChange?.('req_qty', v)}
              />
            </td>
            <td className={labelCell}>DC / Inv. No &amp; Date</td>
            <td className={`${cellBase} p-0`}>
              <table className="w-full h-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border-r border-black px-2 py-1.5 w-1/2">
                      <CellInput
                        value={data.dc_inv_no}
                        editable={editable}
                        placeholder="DC/Inv No."
                        onChange={(v) => onFieldChange?.('dc_inv_no', v)}
                      />
                    </td>
                    <td className="px-2 py-1.5 w-1/2">
                      <CellInput
                        value={data.dc_inv_date}
                        editable={editable}
                        type="date"
                        onChange={(v) => onFieldChange?.('dc_inv_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Machine Sl No ── */}
          <tr>
            <td className={labelCell}>Machine Sl. No.:</td>
            <td className={cellBase} colSpan={3}>
              <CellInput
                value={data.machine_sl_no}
                editable={editable}
                placeholder="Machine serial number"
                onChange={(v) => onFieldChange?.('machine_sl_no', v)}
              />
            </td>
          </tr>

          {/* ── Customer Requirements ── */}
          <tr>
            <td className={`${cellBase} font-semibold underline`} colSpan={4}>
              Customer Requirements :
            </td>
          </tr>
          <tr>
            <td className={cellBase} colSpan={4}>
              <CellTextarea
                value={data.customer_requirements}
                editable={editable}
                placeholder="Describe the customer requirements..."
                onChange={(v) => onFieldChange?.('customer_requirements', v)}
              />
            </td>
          </tr>

          {/* ── Process Explanation ── */}
          <tr>
            <td className={`${cellBase} font-semibold underline`} colSpan={4}>
              Process Explanation:-
            </td>
          </tr>
          <tr>
            <td className={cellBase} colSpan={4}>
              <CellTextarea
                value={data.process_explanation}
                editable={editable}
                placeholder="Describe the process explanation..."
                onChange={(v) => onFieldChange?.('process_explanation', v)}
              />
            </td>
          </tr>

          {/* ── Footer: Issued By / Received By ── */}
          <tr>
            <td className={`${labelCell} border-t-2`} colSpan={2}>
              Issued By:
              <div className="mt-1">
                <CellInput
                  value={data.issued_by}
                  editable={editable}
                  placeholder="Issued by"
                  onChange={(v) => onFieldChange?.('issued_by', v)}
                />
              </div>
            </td>
            <td className={`${labelCell} border-t-2`} colSpan={2}>
              Received By:
              <div className="mt-1">
                <CellInput
                  value={data.received_by}
                  editable={editable}
                  placeholder="Received by"
                  onChange={(v) => onFieldChange?.('received_by', v)}
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
