'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface DataSheetPumpColumn {
  pump_label: string
  // Process Parameters
  service: string
  product: string
  flow_rate: string
  discharge_head: string
  viscosity: string
  product_temp: string
  suction: string
  // Pump Selection & Spcs
  ps_product: string
  moc: string
  pump_model: string
  impeller_type: string
  impeller_dia: string
  hsg_end_conn: string
  hsg_end_conn_size: string
  mech_seal_design: string
  mech_seal_faces: string
  elastomer: string
  motor_size: string
  geared_motor_specs: string
  accessories: string
  surface_finish: string
  mounting: string
  motor_cover: string
  scope_of_supply: string
}

export interface DataSheetFormatData {
  title: string
  customer_name: string
  kind_attn: string
  quote_no: string
  enq_ref: string
  pumps: DataSheetPumpColumn[]
  prepared_by: string
}

export const EMPTY_DATA_SHEET_PUMP_COLUMN: DataSheetPumpColumn = {
  pump_label: '',
  service: '',
  product: '',
  flow_rate: '',
  discharge_head: '',
  viscosity: '',
  product_temp: '',
  suction: '',
  ps_product: '',
  moc: '',
  pump_model: '',
  impeller_type: '',
  impeller_dia: '',
  hsg_end_conn: '',
  hsg_end_conn_size: '',
  mech_seal_design: '',
  mech_seal_faces: '',
  elastomer: '',
  motor_size: '',
  geared_motor_specs: '',
  accessories: '',
  surface_finish: '',
  mounting: '',
  motor_cover: '',
  scope_of_supply: '',
}

export const EMPTY_DATA_SHEET_FORMAT: DataSheetFormatData = {
  title: '',
  customer_name: '',
  kind_attn: '',
  quote_no: '',
  enq_ref: '',
  pumps: [{ ...EMPTY_DATA_SHEET_PUMP_COLUMN }],
  prepared_by: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-emerald-50`
const sectionCell = `${cellBase} font-bold text-red-600 bg-red-50 underline`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/**
 * Module-scope so the component identity is stable across renders — see
 * the same note in DebitNoteInvoiceSheet.tsx for why this must not be
 * declared inside DataSheetFormatSheet.
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  align = 'left',
  multiline = false,
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  align?: 'left' | 'center' | 'right'
  multiline?: boolean
}) {
  const alignCls = align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : ''
  if (!editable) {
    return <span className={`${alignCls} whitespace-pre-wrap block`}>{value || '\u00A0'}</span>
  }
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        rows={2}
        className={`${inputCls} resize-none ${alignCls}`}
      />
    )
  }
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${alignCls}`}
    />
  )
}

/** Field rows shown under the "PROCESS PARAMETERS" section heading. */
const PROCESS_FIELDS: { key: keyof DataSheetPumpColumn; label: string; placeholder?: string }[] = [
  { key: 'service', label: 'Service', placeholder: 'e.g. Hot Water (Stem is not acceptable)' },
  { key: 'product', label: 'Product', placeholder: 'e.g. CFP' },
  { key: 'flow_rate', label: 'Flow Rate', placeholder: 'e.g. 200Ltr' },
  { key: 'discharge_head', label: 'Discharge Head', placeholder: 'e.g. 18-20Mtr' },
  { key: 'viscosity', label: 'Viscosity (In pump)', placeholder: 'e.g. 1Cp' },
  { key: 'product_temp', label: 'Product Temp', placeholder: 'e.g. 100°C' },
  { key: 'suction', label: 'Suction', placeholder: 'e.g. Flooded' },
]

/** Field rows shown under the "PUMP SELECTION & SPCS" section heading. */
const SPEC_FIELDS: { key: keyof DataSheetPumpColumn; label: string; placeholder?: string }[] = [
  { key: 'ps_product', label: 'Product', placeholder: 'e.g. Vithram Make Hygienic Centrifugal Pump' },
  { key: 'moc', label: 'MOC', placeholder: 'e.g. All Product Contact Parts : SS 304' },
  { key: 'pump_model', label: 'Pump Model', placeholder: 'e.g. VVD HGf D 1HP' },
  { key: 'impeller_type', label: 'Impeller Type', placeholder: 'e.g. Semi Open' },
  { key: 'impeller_dia', label: 'Impeller Dia', placeholder: 'e.g. 110mm' },
  { key: 'hsg_end_conn', label: 'Hsg End Conn', placeholder: 'e.g. SMS Union' },
  { key: 'hsg_end_conn_size', label: 'Hsg End Conn Size', placeholder: 'e.g. In : 25.4mm / Out : 25.4mm' },
  { key: 'mech_seal_design', label: 'Mech Seal Design', placeholder: 'e.g. Single Seal / Front Loading' },
  { key: 'mech_seal_faces', label: 'Mech Seal Faces', placeholder: 'e.g. Sic / Sic' },
  { key: 'elastomer', label: 'Elastomer', placeholder: 'e.g. EPDM' },
  { key: 'motor_size', label: 'Motor Size', placeholder: 'e.g. 1 HP' },
  { key: 'geared_motor_specs', label: 'Geared Motor Ele Spcs', placeholder: 'e.g. TEFC Electric motor/ IE2/2880 RPM' },
  { key: 'accessories', label: 'Accessories', placeholder: 'e.g. None' },
  { key: 'surface_finish', label: 'Surface finish', placeholder: 'e.g. 0.8 Ra Mech Mirror Finish' },
  { key: 'mounting', label: 'Mounting', placeholder: 'e.g. On SS Adj Legs' },
  { key: 'motor_cover', label: 'Motor Cover', placeholder: 'e.g. Provided' },
  { key: 'scope_of_supply', label: 'Our Scope of Supply', placeholder: 'e.g. Complete pump Assy + Motor + Adj Legs' },
]

/**
 * Renders the "TECHNICAL OFFER – DATA SHEET" form in the exact layout of
 * the paper original — Vithram logo / customer & quote details header,
 * a "PROCESS PARAMETERS" section and a "PUMP SELECTION & SPCS" section,
 * each laid out as a label column against one column per pump (so a
 * multi-pump quote reads left-to-right exactly like the source sheet),
 * and a stamp / signatory footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved sheet) and a live input (filling in a new
 * one), with an "Add Pump" button and a per-column trash icon so the
 * sheet can grow or shrink to however many pumps are being quoted.
 */
export function DataSheetFormatSheet({
  data,
  editable = false,
  onFieldChange,
  onPumpChange,
  onAddPump,
  onRemovePump,
}: {
  data: DataSheetFormatData
  editable?: boolean
  onFieldChange?: (field: keyof Omit<DataSheetFormatData, 'pumps'>, value: string) => void
  onPumpChange?: (pumpIndex: number, field: keyof DataSheetPumpColumn, value: string) => void
  onAddPump?: () => void
  onRemovePump?: (pumpIndex: number) => void
}) {
  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1100 }}>
      <table className="w-full border-2 border-black border-collapse">
        <tbody>
          {/* ── Header: customer / quote details | Vithram logo ── */}
          <tr>
            <td className={`${cellBase} border-2`} style={{ width: '78%' }}>
              <div className="font-bold">
                <CellInput value={data.customer_name} editable={editable} placeholder="VICTORIA INNOVATIVE LIMITED LIABILITY PARTNERSHIP" onChange={(v) => onFieldChange?.('customer_name', v)} />
              </div>
              <div className="font-semibold mt-0.5">
                Kind Attn:{' '}
                <CellInput value={data.kind_attn} editable={editable} placeholder="Mr Suresh Kumar" onChange={(v) => onFieldChange?.('kind_attn', v)} />
              </div>
              <div className="mt-1">
                Quote No :{' '}
                <CellInput value={data.quote_no} editable={editable} placeholder="VI/VILLP/260121/HGF dtd 06.07.2026" onChange={(v) => onFieldChange?.('quote_no', v)} />
              </div>
              <div>
                Enq Ref :{' '}
                <CellInput value={data.enq_ref} editable={editable} placeholder="By Verbal dtd 06.07.2026" onChange={(v) => onFieldChange?.('enq_ref', v)} />
              </div>
            </td>
            <td className={`${cellBase} border-2 text-center`} style={{ width: '22%' }}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-10 h-10 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-xs">vithram</span>
              </div>
            </td>
          </tr>

          {/* ── Banner ── */}
          <tr>
            <td className="border border-black bg-red-50 font-bold text-center text-base px-2 py-2 underline text-red-700" colSpan={2}>
              {editable ? (
                <span className="inline-flex items-center gap-2 justify-center flex-wrap max-w-full">
                  <span>TECHNICAL OFFER &ndash; DATA SHEET</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="Optional label (for reference only)"
                    className="bg-transparent outline-none border-b border-slate-400 text-black text-center placeholder:text-slate-400 font-normal text-sm no-underline w-56 max-w-[40vw]"
                  />
                </span>
              ) : data.title ? (
                <span>TECHNICAL OFFER &ndash; DATA SHEET - {data.title.toUpperCase()}</span>
              ) : (
                <span>TECHNICAL OFFER &ndash; DATA SHEET</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── PROCESS PARAMETERS ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse">
        <tbody>
          <tr>
            <td className={sectionCell} colSpan={1 + data.pumps.length}>PROCESS PARAMETERS :</td>
          </tr>
          <tr>
            <td className={headCell} style={{ width: '22%' }} />
            {data.pumps.map((pump, pi) => (
              <td key={pi} className={headCell}>
                <div className="flex items-center justify-center gap-1.5">
                  <CellInput value={pump.pump_label} editable={editable} align="center" placeholder={`Pump ${pi + 1}`} onChange={(v) => onPumpChange?.(pi, 'pump_label', v)} />
                  {editable && (
                    <button
                      type="button"
                      title="Remove this pump column"
                      onClick={() => onRemovePump?.(pi)}
                      className="w-5 h-5 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 transition-colors flex-shrink-0"
                    >
                      <Trash2 className="w-3 h-3 text-red-600" />
                    </button>
                  )}
                </div>
              </td>
            ))}
          </tr>
          {PROCESS_FIELDS.map((f) => (
            <tr key={f.key}>
              <td className={labelCell}>{f.label}</td>
              {data.pumps.map((pump, pi) => (
                <td key={pi} className={`${bodyCell} text-center`}>
                  <CellInput value={pump[f.key]} editable={editable} align="center" placeholder={f.placeholder} onChange={(v) => onPumpChange?.(pi, f.key, v)} />
                </td>
              ))}
            </tr>
          ))}

          {/* ── PUMP SELECTION & SPCS ── */}
          <tr>
            <td className={sectionCell} colSpan={1 + data.pumps.length}>PUMP SELECTION &amp; SPCS :</td>
          </tr>
          {SPEC_FIELDS.map((f) => (
            <tr key={f.key}>
              <td className={labelCell}>{f.label}</td>
              {data.pumps.map((pump, pi) => (
                <td key={pi} className={`${bodyCell} text-center`}>
                  <CellInput value={pump[f.key]} editable={editable} align="center" placeholder={f.placeholder} onChange={(v) => onPumpChange?.(pi, f.key, v)} />
                </td>
              ))}
            </tr>
          ))}

          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={1 + data.pumps.length}>
                <button
                  type="button"
                  onClick={onAddPump}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-slate-400 text-[11.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Pump
                </button>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* ── Footer: stamp | prepared by ── */}
      <table className="w-full border-2 border-t-0 border-black border-collapse">
        <tbody>
          <tr>
            <td className={`${bodyCell} align-bottom`} style={{ height: '5rem', width: '30%' }}>
              <img
                src="/images/vithram-stamp.png"
                alt="Vithram India stamp"
                className="w-16 h-16 object-contain"
                crossOrigin="anonymous"
              />
            </td>
            <td className={`${bodyCell} align-bottom`}>
              <CellInput value={data.prepared_by} editable={editable} placeholder="Sruthika /Vithram India" onChange={(v) => onFieldChange?.('prepared_by', v)} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
