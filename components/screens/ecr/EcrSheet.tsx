'use client'

import React from 'react'

export interface EcrData {
  ecr_no: string
  ecr_date: string
  ecr_raised_by: string
  nature_of_change_request: string
  product_family: string
  product_size_variant: string
  part_name: string
  drawing_number_rev_no: string
  item_code: string
  type_of_request: string
  request_description: string
  ecr_approved_by: string
  ecr_approved_date: string
  ecn_to_be_generated_by: string
}

export const EMPTY_ECR: EcrData = {
  ecr_no: '',
  ecr_date: '',
  ecr_raised_by: '',
  nature_of_change_request: '',
  product_family: '',
  product_size_variant: '',
  part_name: '',
  drawing_number_rev_no: '',
  item_code: '',
  type_of_request: '',
  request_description: '',
  ecr_approved_by: '',
  ecr_approved_date: '',
  ecn_to_be_generated_by: '',
}

function formatDate(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB')
}

const cellBase = 'border border-black px-2 py-1.5 align-top text-black text-[13px]'
// Labels must wrap (not nowrap) inside this table-fixed layout, otherwise a
// long label like "Drawing Number + Rev. No." overflows its fixed-width
// cell and visually overlaps neighboring content — the exact bug fixed on
// the Flash Report sheet. Wrapping keeps every label fully visible.
const labelCell = `${cellBase} font-bold text-center bg-white leading-snug break-words`
const sectionHeaderCell = `${cellBase} font-bold text-center bg-white`
const valueCell = `${cellBase} bg-white break-words`
const inputCls = 'w-full bg-transparent outline-none text-[13px] text-black'

/**
 * Defined at module scope (not inside EcrSheet) so its component identity
 * stays stable across re-renders — mirrors the fix applied to
 * FlashReportSheet's `Value` helper. Defining it inside the parent function
 * would recreate a new component type on every keystroke, causing React to
 * unmount/remount the <input> and drop focus after each character typed.
 */
function Value({
  data,
  field,
  editable,
  onChange,
  placeholder,
  type = 'text',
}: {
  data: EcrData
  field: keyof EcrData
  editable: boolean
  onChange?: (field: keyof EcrData, value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
}) {
  if (!editable) {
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

/**
 * Renders the ECR in the exact bordered-table layout of the
 * "ENGINEERING CHANGE REQUEST FORM" paper form.
 *
 * `editable` swaps each value cell between a plain-text display (used for
 * viewing/printing/downloading the saved report) and a live input (used
 * while filling out a new report).
 */
export function EcrSheet({
  data,
  editable = false,
  onChange,
}: {
  data: EcrData
  editable?: boolean
  onChange?: (field: keyof EcrData, value: string) => void
}) {
  return (
    <div className="bg-white text-black font-sans" style={{ maxWidth: 820 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '34%' }} />
          <col style={{ width: '33%' }} />
          <col style={{ width: '33%' }} />
        </colgroup>
        <tbody>
          {/* Header: logo | form title (spans remaining columns) */}
          <tr>
            <td className={`${cellBase} text-center border-2`}>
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
            <td className={`${cellBase} text-center border-2 font-bold text-lg tracking-wide`} colSpan={2}>
              ENGINEERING CHANGE REQUEST FORM
            </td>
          </tr>

          {/* ECR No. / ECR Date / ECR Raised by — header labels */}
          <tr>
            <td className={labelCell}>ECR No.</td>
            <td className={labelCell}>ECR Date</td>
            <td className={labelCell}>ECR Raised by</td>
          </tr>
          <tr>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="ecr_no" placeholder="ECR-000000" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="ecr_date" type="date" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="ecr_raised_by" placeholder="Raised by" />
            </td>
          </tr>

          {/* Nature of change request */}
          <tr>
            <td className={labelCell}>Nature of change request</td>
            <td className={valueCell} colSpan={2} style={{ height: 48 }}>
              <Value data={data} editable={editable} onChange={onChange} field="nature_of_change_request" placeholder="Nature of change request" />
            </td>
          </tr>

          {/* Product family */}
          <tr>
            <td className={labelCell}>Product family</td>
            <td className={valueCell} colSpan={2} style={{ height: 48 }}>
              <Value data={data} editable={editable} onChange={onChange} field="product_family" placeholder="Product family" />
            </td>
          </tr>

          {/* Product size variant */}
          <tr>
            <td className={labelCell}>Product size variant</td>
            <td className={valueCell} colSpan={2} style={{ height: 48 }}>
              <Value data={data} editable={editable} onChange={onChange} field="product_size_variant" placeholder="Product size variant" />
            </td>
          </tr>

          {/* Part details — section header */}
          <tr>
            <td className={sectionHeaderCell} colSpan={3}>Part details</td>
          </tr>
          <tr>
            <td className={labelCell}>Part Name</td>
            <td className={labelCell}>Drawing Number + Rev. No.</td>
            <td className={labelCell}>Item Code</td>
          </tr>
          <tr>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="part_name" placeholder="Part name" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="drawing_number_rev_no" placeholder="Drawing no. + Rev. no." />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="item_code" placeholder="Item code" />
            </td>
          </tr>

          {/* Type of request */}
          <tr>
            <td className={labelCell}>Type of request</td>
            <td className={valueCell} colSpan={2} style={{ height: 48 }}>
              <Value data={data} editable={editable} onChange={onChange} field="type_of_request" placeholder="Type of request" />
            </td>
          </tr>

          {/* Request description — section header + body */}
          <tr>
            <td className={sectionHeaderCell} colSpan={3}>Request description</td>
          </tr>
          <tr>
            <td className={valueCell} colSpan={3} style={{ height: 180 }}>
              {editable ? (
                <textarea
                  value={data.request_description}
                  onChange={(e) => onChange?.('request_description', e.target.value)}
                  placeholder="Describe the request in detail..."
                  className="w-full h-44 bg-transparent outline-none resize-none text-[13px] text-black"
                />
              ) : (
                <div className="whitespace-pre-wrap min-h-[11rem] text-black">
                  {data.request_description || '\u00A0'}
                </div>
              )}
            </td>
          </tr>

          {/* Footer: ECR Approved by / ECR Approved Date / ECN to be generated by */}
          <tr>
            <td className={labelCell}>ECR Approved by</td>
            <td className={labelCell}>ECR Approved Date</td>
            <td className={labelCell}>ECN to be generated by</td>
          </tr>
          <tr>
            <td className={valueCell} style={{ height: 48 }}>
              <Value data={data} editable={editable} onChange={onChange} field="ecr_approved_by" placeholder="Approved by" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="ecr_approved_date" type="date" />
            </td>
            <td className={valueCell}>
              <Value data={data} editable={editable} onChange={onChange} field="ecn_to_be_generated_by" placeholder="ECN to be generated by" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
