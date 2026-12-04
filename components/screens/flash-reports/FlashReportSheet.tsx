'use client'

import React from 'react'

export interface FlashReportData {
  fr_no: string
  report_date: string
  part_name: string
  part_no_rev_no: string
  supplier_name: string
  defect_qty_lot_qty: string
  product_group: string
  dc_number_ref_number: string
  issue_details: string
  request_by: string
  approved_by: string
  remarks: string
}

export const EMPTY_FLASH_REPORT: FlashReportData = {
  fr_no: '',
  report_date: '',
  part_name: '',
  part_no_rev_no: '',
  supplier_name: '',
  defect_qty_lot_qty: '',
  product_group: '',
  dc_number_ref_number: '',
  issue_details: '',
  request_by: '',
  approved_by: '',
  remarks: '',
}

function formatDate(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB')
}

/**
 * Renders the Flash Report in the exact bordered-table layout of the
 * "VITHRAM INDIA - FLASH REPORT" (Format No: QCD/R/09) paper form.
 *
 * `editable` swaps each value cell between a plain-text display (used for
 * viewing/printing/downloading the saved report) and a live input (used
 * while filling out a new report).
 */
const cellBase = 'border border-black px-2 py-1.5 align-top text-black text-[13px]'
// NOTE: label cells must NOT use whitespace-nowrap — inside a table-fixed
// layout, nowrap forces long labels (e.g. "Defect quantity / Lot quantity",
// "DC Number/ Ref number") to overflow their fixed-width cell and visually
// overlap the value text next to them. Wrapping keeps each label inside its
// own cell border, growing the row height instead of spilling over.
const labelCell = `${cellBase} font-semibold bg-white leading-snug break-words`
const valueCell = `${cellBase} bg-white break-words`
const inputCls = 'w-full bg-transparent outline-none text-[13px] text-black'

/**
 * Defined at module scope (not inside FlashReportSheet) so its component
 * identity stays stable across re-renders. Defining it inside the parent
 * function would recreate it on every keystroke, causing React to
 * unmount/remount the <input> and drop focus after each character.
 */
function Value({
  data,
  field,
  editable,
  onChange,
  placeholder,
  type = 'text',
}: {
  data: FlashReportData
  field: keyof FlashReportData
  editable: boolean
  onChange?: (field: keyof FlashReportData, value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
}) {
  if (!editable || field === 'fr_no' || field === 'request_by' || field === 'approved_by') {
    const raw = data[field]
    return (
      <span className="text-black">
        {type === 'date' ? formatDate(raw) : raw || '\u00A0'}
      </span>
    )
  }
  return (
    <input
      type={type}
      value={data[field]}
      onChange={(e) => onChange?.(field, e.target.value)}
      placeholder={placeholder}
      className={inputCls}
    />
  )
}

export function FlashReportSheet({
  data,
  editable = false,
  onChange,
}: {
  data: FlashReportData
  editable?: boolean
  onChange?: (field: keyof FlashReportData, value: string) => void
}) {
  return (
    <div className="bg-white text-black font-serif" style={{ maxWidth: 820 }}>
      <table className="w-full border border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '18%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '22%' }} />
          <col style={{ width: '30%' }} />
        </colgroup>
        <tbody>
          {/* Header row: logo | company name + form title | FR NO / DATE */}
          <tr>
            <td className={`${cellBase} text-center`}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-7 h-7 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-sm">vithram</span>
              </div>
            </td>
            <td className={`${cellBase} text-center p-0`} colSpan={2}>
              <div className="border-b border-black py-1.5 font-bold text-lg tracking-wide">
                VITHRAM INDIA
              </div>
              <div className="py-1.5 font-bold text-base">FLASH REPORT</div>
            </td>
            <td className={`${cellBase} p-0`}>
              <div className="border-b border-black px-2 py-1.5 flex items-center gap-2">
                <span className="font-semibold whitespace-nowrap">FR NO:</span>
                <Value data={data} editable={editable} onChange={onChange} field="fr_no" placeholder="FR-000000" />
              </div>
              <div className="px-2 py-1.5 flex items-center gap-2">
                <span className="font-semibold whitespace-nowrap">DATE:</span>
                <Value data={data} editable={editable} onChange={onChange} field="report_date" type="date" />
              </div>
            </td>
          </tr>

          {/* PART NAME / PART NO./REV NO. */}
          <tr>
            <td className={labelCell}>PART NAME</td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="part_name" placeholder="Part name" />
            </td>
            <td className={labelCell}>PART NO./ REV NO.</td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="part_no_rev_no" placeholder="Part no. / Rev no." />
            </td>
          </tr>

          {/* SUPPLIER NAME / Defect quantity / Lot quantity */}
          <tr>
            <td className={labelCell}>SUPPLIER NAME</td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="supplier_name" placeholder="Supplier name" />
            </td>
            <td className={labelCell}>
              Defect quantity / Lot quantity
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="defect_qty_lot_qty" placeholder="e.g. 5 / 200" />
            </td>
          </tr>

          {/* PRODUCT GROUP / DC Number / Ref number */}
          <tr>
            <td className={labelCell}>PRODUCT GROUP</td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="product_group" placeholder="Product group" />
            </td>
            <td className={labelCell}>
              DC Number/ Ref number
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="dc_number_ref_number" placeholder="DC / Ref number" />
            </td>
          </tr>

          {/* Details of Non-conformance / Issue — header */}
          <tr>
            <td className={`${cellBase} font-semibold`} colSpan={4}>
              Details of Non-conformance / Issue
            </td>
          </tr>

          {/* Details body */}
          <tr>
            <td className={valueCell} colSpan={4} style={{ height: 160 }}>
              {editable ? (
                <textarea
                  value={data.issue_details}
                  onChange={(e) => onChange?.('issue_details', e.target.value)}
                  placeholder="Describe the non-conformance / issue in detail..."
                  className="w-full h-40 bg-transparent outline-none resize-none text-[13px] text-black"
                />
              ) : (
                <div className="whitespace-pre-wrap min-h-[9rem] text-black">
                  {data.issue_details || '\u00A0'}
                </div>
              )}
            </td>
          </tr>

          {/* REQUEST BY / APPROVED BY */}
          <tr>
            <td className={labelCell}>REQUEST BY</td>
            <td className={valueCell} style={{ height: 56 }}>
              <Value data={data} editable={editable} onChange={onChange} field="request_by" placeholder="Requested by" />
            </td>
            <td className={labelCell}>APPROVED BY</td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="approved_by" placeholder="Approved by" />
            </td>
          </tr>

          {/* Remarks */}
          <tr>
            <td className={labelCell}>Remarks</td>
            <td className={valueCell} colSpan={3}>
              <Value data={data} editable={editable} onChange={onChange} field="remarks" placeholder="Remarks" />
            </td>
          </tr>
        </tbody>
      </table>

      <div className="text-xs text-black mt-1.5">
        Format No: QCD/R/09 : 01.06.2026
      </div>
    </div>
  )
}
