'use client'

import React from 'react'

export interface ClearanceAssemblyData {
  title: string
  doc_no: string
  rev_no: string
  rev_date: string

  pump_model: string
  date: string
  pump_sr_no: string
  our_so_no: string
  cust_po_no: string

  side_clearance_top_left_motor_1: string
  side_clearance_top_left_motor_2: string
  side_clearance_top_right_motor_1: string
  side_clearance_top_right_motor_2: string
  side_clearance_bottom_left_motor_1: string
  side_clearance_bottom_left_motor_2: string
  side_clearance_bottom_right_motor_1: string
  side_clearance_bottom_right_motor_2: string
  top_rotor_a_center_side_1: string
  top_rotor_a_center_side_2: string
  bottom_rotor_b_center_side_1: string
  bottom_rotor_b_center_side_2: string

  mesh_clearance_1st: string
  mesh_clearance_2nd: string
  mesh_clearance_3rd: string

  front_clearance_top_rotor_a: string
  front_clearance_bottom_rotor_b: string

  back_clearance_top_rotor_a: string
  back_clearance_bottom_rotor_b: string

  shim_thickness_top_side: string
  shim_thickness_bottom_side: string

  height_block_length_motor_side: string
  height_block_length_pump_side: string
  height_block_shim_thickness_motor_side: string
  height_block_shim_thickness_pump_side: string

  remarks: string
  assembled_by: string
  inspected_by: string
}

export type ClearanceAssemblyFieldKey = keyof ClearanceAssemblyData

export const EMPTY_CLEARANCE_ASSEMBLY: ClearanceAssemblyData = {
  title: '',
  doc_no: 'QCD/R/09',
  rev_no: '00',
  rev_date: '22.12.2021',

  pump_model: '',
  date: '',
  pump_sr_no: '',
  our_so_no: '',
  cust_po_no: '',

  side_clearance_top_left_motor_1: '',
  side_clearance_top_left_motor_2: '',
  side_clearance_top_right_motor_1: '',
  side_clearance_top_right_motor_2: '',
  side_clearance_bottom_left_motor_1: '',
  side_clearance_bottom_left_motor_2: '',
  side_clearance_bottom_right_motor_1: '',
  side_clearance_bottom_right_motor_2: '',
  top_rotor_a_center_side_1: '',
  top_rotor_a_center_side_2: '',
  bottom_rotor_b_center_side_1: '',
  bottom_rotor_b_center_side_2: '',

  mesh_clearance_1st: '',
  mesh_clearance_2nd: '',
  mesh_clearance_3rd: '',

  front_clearance_top_rotor_a: '',
  front_clearance_bottom_rotor_b: '',

  back_clearance_top_rotor_a: '',
  back_clearance_bottom_rotor_b: '',

  shim_thickness_top_side: '',
  shim_thickness_bottom_side: '',

  height_block_length_motor_side: '',
  height_block_length_pump_side: '',
  height_block_shim_thickness_motor_side: '',
  height_block_shim_thickness_pump_side: '',

  remarks: '',
  assembled_by: '',
  inspected_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11px] align-middle leading-snug break-words'
const labelCell = `${cellBase} font-semibold bg-slate-100`
const bodyCell = `${cellBase} bg-white`
const sectionBanner = 'border border-black bg-slate-700 text-white font-bold text-left text-[12px] px-2 py-1.5 uppercase'
const inputCls = 'w-full bg-transparent outline-none text-[11px] text-black text-center'

/** Module-scope so the component identity is stable across renders — see InprocessInspectionReportSheet for why. */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  align = 'center',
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
      type="text"
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${align === 'left' ? 'text-left' : ''}`}
    />
  )
}

function CellTextarea({
  value,
  editable,
  onChange,
  rows = 3,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  rows?: number
}) {
  if (!editable) {
    return <span className="whitespace-pre-wrap block min-h-[3.5em]">{value || '\u00A0'}</span>
  }
  return (
    <textarea
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      rows={rows}
      className="w-full bg-transparent outline-none text-[11px] text-black resize-none"
    />
  )
}

type FieldChangeHandler = (field: ClearanceAssemblyFieldKey, value: string) => void

/** Two-value-column row (e.g. "Side Clearance Top Left Motor" with Reading 1 / Reading 2). */
function TwoValueRow({
  label,
  keys,
  data,
  editable,
  onFieldChange,
}: {
  label: string
  keys: [ClearanceAssemblyFieldKey, ClearanceAssemblyFieldKey]
  data: ClearanceAssemblyData
  editable: boolean
  onFieldChange?: FieldChangeHandler
}) {
  return (
    <tr>
      <td className={labelCell}>{label}</td>
      <td className={bodyCell}>
        <CellInput value={String(data[keys[0]])} editable={editable} onChange={(v) => onFieldChange?.(keys[0], v)} />
      </td>
      <td className={bodyCell}>
        <CellInput value={String(data[keys[1]])} editable={editable} onChange={(v) => onFieldChange?.(keys[1], v)} />
      </td>
    </tr>
  )
}

/** Single-value-column row (e.g. "1st" mesh clearance reading). */
function OneValueRow({
  label,
  fieldKey,
  data,
  editable,
  onFieldChange,
}: {
  label: string
  fieldKey: ClearanceAssemblyFieldKey
  data: ClearanceAssemblyData
  editable: boolean
  onFieldChange?: FieldChangeHandler
}) {
  return (
    <tr>
      <td className={labelCell}>{label}</td>
      <td className={bodyCell} colSpan={2}>
        <CellInput value={String(data[fieldKey])} editable={editable} onChange={(v) => onFieldChange?.(fieldKey, v)} />
      </td>
    </tr>
  )
}

/**
 * Renders the "Clearance Recorded During Assembly" form (Doc No: QCD/R/09,
 * Horizontal Port) in the bordered-table layout of the paper original —
 * logo / VITHRAM INDIA / doc-control block, the Pump Model/Date/Pump Sr
 * No/Our SO No/Cust PO No header, a Horizontal Port marker (no
 * illustrative diagram — intentionally omitted), the Rotor & Rotorcase
 * Clearance table, the Left & Right (Mesh) Clearance, Front cover &
 * Rotor Clearance, Back Face Clearance, Shim Thickness and Height Block
 * sections, and the Remarks/Assembled-By/Inspected-By footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report). The layout is a fixed set of named fields rather than
 * dynamic rows, matching the printed form's fixed sections.
 */
export function ClearanceAssemblyReportSheet({
  data,
  editable = false,
  onFieldChange,
}: {
  data: ClearanceAssemblyData
  editable?: boolean
  onFieldChange?: FieldChangeHandler
}) {
  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 900 }}>
      {/* ── Doc-control header + title banner ── */}
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '17%' }} />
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
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`} colSpan={2}>
              VITHRAM INDIA
            </td>
            <td className={`${cellBase} border-2 p-0`} colSpan={2}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="QCD/R/09"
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
                        placeholder="22.12.2021"
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          <tr>
            <td className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2" colSpan={5}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>CLEARANCE RECORDED DURING ASSEMBLY</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal normal-case w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>CLEARANCE RECORDED DURING ASSEMBLY - {data.title.toUpperCase()}</span>
              ) : (
                <span>CLEARANCE RECORDED DURING ASSEMBLY</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Pump Model/Date/Pump Sr No/Our SO No/Cust PO No header ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Pump Model:</td>
            <td className={bodyCell}>
              <CellInput value={data.pump_model} editable={editable} align="left" onChange={(v) => onFieldChange?.('pump_model', v)} />
            </td>
            <td className={labelCell}>Date:</td>
            <td className={bodyCell}>
              <CellInput value={data.date} editable={editable} align="left" onChange={(v) => onFieldChange?.('date', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Pump Sr No:</td>
            <td className={bodyCell}>
              <CellInput value={data.pump_sr_no} editable={editable} align="left" onChange={(v) => onFieldChange?.('pump_sr_no', v)} />
            </td>
            <td className={labelCell}>Our So No:</td>
            <td className={bodyCell}>
              <CellInput value={data.our_so_no} editable={editable} align="left" onChange={(v) => onFieldChange?.('our_so_no', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Cust Po No:</td>
            <td className={bodyCell} colSpan={3}>
              <CellInput value={data.cust_po_no} editable={editable} align="left" onChange={(v) => onFieldChange?.('cust_po_no', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Horizontal Port marker — no illustrative diagram, per spec ── */}
      <div className="border-2 border-t-0 border-black bg-white px-3 py-2">
        <p className="text-[12px] font-bold uppercase">☑ Horizontal Port</p>
      </div>

      {/* ── Rotor & Rotorcase Clearance ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={sectionBanner} colSpan={3}>Rotor & Rotorcase Clearance</td>
          </tr>
          <tr>
            <td className={labelCell}></td>
            <td className="border border-black px-2 py-1.5 text-black text-[11px] font-bold text-center bg-slate-200">Reading 1</td>
            <td className="border border-black px-2 py-1.5 text-black text-[11px] font-bold text-center bg-slate-200">Reading 2</td>
          </tr>
          <TwoValueRow
            label="Side Clearance Top Left Motor"
            keys={['side_clearance_top_left_motor_1', 'side_clearance_top_left_motor_2']}
            data={data}
            editable={editable}
            onFieldChange={onFieldChange}
          />
          <TwoValueRow
            label="Side Clearance Top Right Motor"
            keys={['side_clearance_top_right_motor_1', 'side_clearance_top_right_motor_2']}
            data={data}
            editable={editable}
            onFieldChange={onFieldChange}
          />
          <TwoValueRow
            label="Side Clearance Bottom Left Motor"
            keys={['side_clearance_bottom_left_motor_1', 'side_clearance_bottom_left_motor_2']}
            data={data}
            editable={editable}
            onFieldChange={onFieldChange}
          />
          <TwoValueRow
            label="Side Clearance Bottom Right Motor"
            keys={['side_clearance_bottom_right_motor_1', 'side_clearance_bottom_right_motor_2']}
            data={data}
            editable={editable}
            onFieldChange={onFieldChange}
          />
          <TwoValueRow
            label="Top Rotor (A) - Center Side"
            keys={['top_rotor_a_center_side_1', 'top_rotor_a_center_side_2']}
            data={data}
            editable={editable}
            onFieldChange={onFieldChange}
          />
          <TwoValueRow
            label="Bottom Rotor (B) - Center Side"
            keys={['bottom_rotor_b_center_side_1', 'bottom_rotor_b_center_side_2']}
            data={data}
            editable={editable}
            onFieldChange={onFieldChange}
          />
        </tbody>
      </table>

      {/* ── Left & Right (Mesh) Clearance ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={sectionBanner} colSpan={2}>Left & Right Clearance — Mesh Clearance</td>
          </tr>
          <OneValueRow label="1st" fieldKey="mesh_clearance_1st" data={data} editable={editable} onFieldChange={onFieldChange} />
          <OneValueRow label="2nd" fieldKey="mesh_clearance_2nd" data={data} editable={editable} onFieldChange={onFieldChange} />
          <OneValueRow label="3rd" fieldKey="mesh_clearance_3rd" data={data} editable={editable} onFieldChange={onFieldChange} />
        </tbody>
      </table>

      {/* ── Front cover & Rotor Clearance / Back Face Clearance ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={sectionBanner} colSpan={2}>Front cover & Rotor Clearance — Front Clearance</td>
          </tr>
          <OneValueRow label="Top Rotor (A)" fieldKey="front_clearance_top_rotor_a" data={data} editable={editable} onFieldChange={onFieldChange} />
          <OneValueRow label="Bottom Rotor (B)" fieldKey="front_clearance_bottom_rotor_b" data={data} editable={editable} onFieldChange={onFieldChange} />
          <tr>
            <td className={sectionBanner} colSpan={2}>Back Face Rotor & Motor Case Front Face — Back Clearance</td>
          </tr>
          <OneValueRow label="Top Rotor (A)" fieldKey="back_clearance_top_rotor_a" data={data} editable={editable} onFieldChange={onFieldChange} />
          <OneValueRow label="Bottom Rotor (B)" fieldKey="back_clearance_bottom_rotor_b" data={data} editable={editable} onFieldChange={onFieldChange} />
        </tbody>
      </table>

      {/* ── Shim Thickness / Height Block ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '50%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={sectionBanner} colSpan={2}>Shim Thickness in mm</td>
          </tr>
          <OneValueRow label="Top Side" fieldKey="shim_thickness_top_side" data={data} editable={editable} onFieldChange={onFieldChange} />
          <OneValueRow label="Bottom Side" fieldKey="shim_thickness_bottom_side" data={data} editable={editable} onFieldChange={onFieldChange} />
          <tr>
            <td className={sectionBanner} colSpan={2}>Height Block length in mm</td>
          </tr>
          <OneValueRow label="Motor Side" fieldKey="height_block_length_motor_side" data={data} editable={editable} onFieldChange={onFieldChange} />
          <OneValueRow label="Pump Side" fieldKey="height_block_length_pump_side" data={data} editable={editable} onFieldChange={onFieldChange} />
          <tr>
            <td className={sectionBanner} colSpan={2}>Height Block Shim Thickness in mm</td>
          </tr>
          <OneValueRow label="Motor Side" fieldKey="height_block_shim_thickness_motor_side" data={data} editable={editable} onFieldChange={onFieldChange} />
          <OneValueRow label="Pump Side" fieldKey="height_block_shim_thickness_pump_side" data={data} editable={editable} onFieldChange={onFieldChange} />
        </tbody>
      </table>

      {/* ── Remarks / Assembled By / Inspected By footer ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '25%' }} />
          <col style={{ width: '75%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className={labelCell}>Remarks:</td>
            <td className={bodyCell}>
              <CellTextarea value={data.remarks} editable={editable} onChange={(v) => onFieldChange?.('remarks', v)} rows={2} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Assembled By:</td>
            <td className={bodyCell}>
              <CellInput value={data.assembled_by} editable={editable} align="left" onChange={(v) => onFieldChange?.('assembled_by', v)} />
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Inspected By:</td>
            <td className={bodyCell}>
              <CellInput value={data.inspected_by} editable={editable} align="left" onChange={(v) => onFieldChange?.('inspected_by', v)} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
