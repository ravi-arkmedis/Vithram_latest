'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  CustomerSelect,
  PaymentTermsInput,
  SupplierSelect,
  type SalesQuotationExtras,
} from './SalesQuotationPartyControls'
import { VITHRAM_BANK, VITHRAM_COMPANY } from '@/lib/constants/vithram-company'
import { TRANSIT_INSURANCE_OPTIONS, type SqAttachment } from '@/lib/sales-quotation-extras'
import { SalesQuotationAttachments } from './SalesQuotationAttachments'
import {
  LineTypeSelect,
  MasterItemSelect,
  type SalesQuotationLineItemControls,
} from './SalesQuotationLineItemControls'
import {
  computeQuotation,
  isStructuredTaxType,
  DISCOUNT_TYPE_LABELS,
  LINE_TYPE_LABELS,
  SQ_ROUND_OFF_LABELS,
  SQ_ROUND_OFF_MODES,
  TAX_TYPE_LABELS,
  type DiscountType,
  type LineType,
  type TaxType,
} from '@/lib/sales-quotation-calc'

export interface SalesQuotationRow {
  description: string
  item_id: string
  hsn_code: string
  delivery_date: string
  quantity: string
  unit: string
  rate: string
  cgst_rate: string
  sgst_rate: string
  // Added with the Product/Component line picker. Optional so quotations
  // saved before it existed still load and type-check.
  line_type?: string
  master_id?: string
  igst_rate?: string
  comments?: string
}

export interface SalesQuotationData {
  title: string

  sq_number: string
  sq_date: string
  delivery_date: string
  amendment: string
  enquiry_no: string
  enquiry_date: string
  no_of_items: string
  payment_terms: string
  total_amount: string

  supplier_name: string
  supplier_address: string
  supplier_contact_person: string
  supplier_contact_no: string
  supplier_email: string
  supplier_gstin: string

  buyer_name: string
  buyer_address: string
  buyer_contact_person: string
  buyer_contact_no: string
  buyer_email: string
  buyer_gstin: string
  buyer_place_of_supply: string
  buyer_kind_attention: string

  delivery_name: string
  delivery_address: string
  delivery_gstin: string

  rows: SalesQuotationRow[]

  sq_amount_words: string
  cgst_words: string
  sgst_words: string

  igst_total: string
  cess_total: string

  comments: string

  payment_terms_footer: string
  terms_and_conditions: string
  bank_name: string
  ac_name: string
  ac_number: string
  branch: string
  ifsc_code: string
  micr_code: string
  swift_code: string

  // Empty/absent = a quotation saved before Tax Type and Discount existed.
  tax_type?: string
  discount_type?: string
  discount_value?: string
  discount_amount?: string
  taxable_after_discount?: string
  // Extra Charges (new-style quotations only); blank = zero.
  packing_charges?: string
  packing_gst_rate?: string
  freight_charges?: string
  freight_gst_rate?: string
  // Added by script 147; absent on quotations saved before it.
  sq_number_mode?: string
  round_off_mode?: string
  grand_total_before_round_off?: string
  round_off_adjustment?: string
  // Added by script 116; absent on quotations saved before it.
  transit_insurance?: string
  attachments?: SqAttachment[]
  igst_words?: string
}

export const EMPTY_SALES_QUOTATION_ROW: SalesQuotationRow = {
  description: '',
  item_id: '',
  hsn_code: '',
  delivery_date: '',
  quantity: '',
  unit: '',
  rate: '',
  cgst_rate: '',
  sgst_rate: '',
  line_type: '',
  master_id: '',
  igst_rate: '',
  comments: '',
}

const DEFAULT_ROW_COUNT = 3

export const EMPTY_SALES_QUOTATION: SalesQuotationData = {
  title: '',

  sq_number: '',
  sq_date: '',
  delivery_date: '',
  amendment: '',
  enquiry_no: '',
  enquiry_date: '',
  no_of_items: '',
  payment_terms: '',
  total_amount: '',

  supplier_name: '',
  supplier_address: '',
  supplier_contact_person: '',
  supplier_contact_no: '',
  supplier_email: '',
  supplier_gstin: '',

  buyer_name: '',
  buyer_address: '',
  buyer_contact_person: '',
  buyer_contact_no: '',
  buyer_email: '',
  buyer_gstin: '',
  buyer_place_of_supply: '',
  buyer_kind_attention: '',

  delivery_name: '',
  delivery_address: '',
  delivery_gstin: '',

  rows: Array.from({ length: DEFAULT_ROW_COUNT }, () => ({ ...EMPTY_SALES_QUOTATION_ROW })),

  sq_amount_words: '',
  cgst_words: '',
  sgst_words: '',

  igst_total: '',
  cess_total: '',

  comments: '',

  payment_terms_footer: '',
  terms_and_conditions: '',
  bank_name: '',
  ac_name: '',
  ac_number: '',
  branch: '',
  ifsc_code: '',
  micr_code: '',
  swift_code: '',
}

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const headCell = `${cellBase} font-bold text-center bg-slate-200`
const bodyCell = `${cellBase} bg-white`
const labelCell = `${cellBase} font-semibold bg-slate-100`
const sectionHeadCell = `${cellBase} font-bold bg-blue-50 text-blue-900`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

function money(n: number): string {
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Module-scope so the component identity is stable across renders —
 * declaring this inside SalesQuotationSheet would create a new component
 * type on every keystroke, making React unmount/remount the <input> and
 * drop focus after a single character.
 */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  align = 'left',
  multiline = false,
  inputType = 'text',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  align?: 'left' | 'center' | 'right'
  multiline?: boolean
  inputType?: 'text' | 'date'
}) {
  const alignCls = align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : ''
  if (!editable) {
    return (
      <span className={`${alignCls} whitespace-pre-wrap block`}>{value || '\u00A0'}</span>
    )
  }
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        rows={4}
        className={`${inputCls} resize-none ${alignCls}`}
      />
    )
  }
  return (
    <input
      type={inputType}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${alignCls}`}
    />
  )
}

// Structured labeled sub-fields for the Supplier / Buyer / Delivery
// Location blocks, matching the paper form's separate Name, Address,
// Contact Person, Email, Contact No, GSTIN etc. lines exactly (instead
// of one free-text block per party).
function PartyField({
  labelText,
  value,
  editable,
  onChange,
  placeholder,
  bold = false,
}: {
  labelText?: string
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  bold?: boolean
}) {
  return (
    <div className="flex items-baseline gap-1 py-0.5">
      {labelText && <span className="text-[10.5px] text-slate-500 shrink-0">{labelText}:</span>}
      <span className={`flex-1 ${bold ? 'font-semibold' : ''}`}>
        <CellInput value={value} editable={editable} placeholder={placeholder} onChange={onChange} />
      </span>
    </div>
  )
}

// Key/value spec rows for the SQ Details block, matching the paper form's
// two-column layout exactly.
const SQ_DETAIL_ROWS: Array<{
  leftLabel: string
  leftKey: keyof SalesQuotationData
  rightLabel: string
  rightKey: keyof SalesQuotationData
}> = [
  { leftLabel: 'SQ Number', leftKey: 'sq_number', rightLabel: 'SQ Date', rightKey: 'sq_date' },
  { leftLabel: 'Delivery/dispatch Date', leftKey: 'delivery_date', rightLabel: 'Amendment', rightKey: 'amendment' },
  { leftLabel: 'Enquiry No', leftKey: 'enquiry_no', rightLabel: 'Enquiry Date', rightKey: 'enquiry_date' },
  { leftLabel: 'No of Items', leftKey: 'no_of_items', rightLabel: 'Total Amount', rightKey: 'total_amount' },
]

// Amendment is assigned by the system (never typed); Enquiry Date uses a
// calendar picker.
const READ_ONLY_DETAIL_KEYS: Array<keyof SalesQuotationData> = ['amendment']
const DATE_DETAIL_KEYS: Array<keyof SalesQuotationData> = ['enquiry_date']

/** Approved bank details are fixed; a quotation saved without them still shows them. */
function bankValue(data: SalesQuotationData, key: keyof typeof VITHRAM_BANK): string {
  return VITHRAM_BANK[key]
}

const BANK_FIELDS: Array<{ label: string; key: keyof typeof VITHRAM_BANK }> = [
  { label: 'Bank Name:', key: 'bank_name' },
  { label: 'A/C Name:', key: 'ac_name' },
  { label: 'A/C Number:', key: 'ac_number' },
]
const BANK_FIELDS_ROW2: Array<{ label: string; key: keyof typeof VITHRAM_BANK }> = [
  { label: 'Branch:', key: 'branch' },
  { label: 'IFSC Code:', key: 'ifsc_code' },
  { label: 'MICR:', key: 'micr_code' },
]

/**
 * Renders the "Sales Quotation" form in the exact bordered-table layout
 * of the paper original — logo / title / SQ number header, Supplier /
 * Buyer / Delivery Location blocks, an SQ Details key/value grid, a
 * line-items table (Description, HSN/SAC, Delivery Date, Quantity, Unit,
 * Rate, Taxable/CGST/SGST/Total amounts — the last four derived live
 * from Quantity, Rate and the tax rates), amount-in-words lines, a
 * CGST/SGST/IGST/Cess tax summary, Comments, and a footer with Payment
 * Terms, Terms and Conditions, Bank Details and Authorised Signatory.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved quotation) and a live input (filling in a
 * new quotation), with an "Add Row" button and a per-row trash icon on
 * the line-items table so it can grow or shrink freely.
 */
export function SalesQuotationSheet({
  data,
  editable = false,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
  extras,
  lineItems,
  onAttachmentsChange,
}: {
  data: SalesQuotationData
  editable?: boolean
  onAttachmentsChange?: (list: SqAttachment[]) => void
  onFieldChange?: (field: keyof Omit<SalesQuotationData, 'rows'>, value: string) => void
  onRowChange?: (rowIndex: number, field: keyof SalesQuotationRow, value: string) => void
  onAddRow?: () => void
  onRemoveRow?: (rowIndex: number) => void
  extras?: SalesQuotationExtras
  lineItems?: SalesQuotationLineItemControls
}) {
  const supplierEditable = editable && !extras?.lockSupplier
  const paymentTermsValue = data.payment_terms_footer || data.payment_terms
  // Quotations with a Tax Type use the Product/Component line layout, the
  // discount and the selected tax; older quotations render as they always did.
  const structured = isStructuredTaxType(data.tax_type)
  const interstate = data.tax_type === 'interstate'
  const lineMode = editable && structured && !!lineItems
  const calc = computeQuotation(data)
  const computedRows = calc.rows
  const totalBeforeTax = calc.subtotal
  const cgstTotal = calc.cgstTotal
  const sgstTotal = calc.sgstTotal
  const igstTotal = calc.igstTotal
  const cessTotal = calc.cessTotal
  const totalTax = calc.totalTax
  const totalAfterTax = calc.roundOffMode === 'none' ? calc.grandTotal : calc.grandTotalBeforeRoundOff
  const grandTotal = calc.grandTotal
  const sqLocked = !!extras?.lockSqNumber
  const sqManual = data.sq_number_mode === 'manual'
  const readOnlyDetailKeys: Array<keyof SalesQuotationData> = structured
    ? [...READ_ONLY_DETAIL_KEYS, 'no_of_items', 'total_amount']
    : READ_ONLY_DETAIL_KEYS
  const derivedDetailValue = (key: keyof SalesQuotationData): string => {
    if (structured && key === 'no_of_items') return String(calc.itemCount)
    if (structured && key === 'total_amount') return calc.grandTotal.toFixed(2)
    return String(data[key] ?? '')
  }
  const pickerSelectCls =
    'w-full border border-slate-300 rounded px-1 py-1 text-[11px] text-black bg-white'

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 1200 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <tbody>
          {/* ── Header: logo | Sales Quotation title + SQ number ── */}
          <tr>
            <td className={`${cellBase} border-2`} style={{ width: '30%' }}>
              <div className="flex items-center gap-2 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-9 h-9 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-base">vithram</span>
              </div>
            </td>
            <td className={`${cellBase} border-2 text-right`} style={{ width: '70%' }}>
              <div className="font-bold text-xl text-slate-900">Sales Quotation</div>
              <div className="mt-1">
                {editable ? (
                  <div className="flex items-center justify-end gap-2">
                    {!sqLocked && (
                      <select
                        aria-label="SQ Number Mode"
                        className="border border-slate-300 rounded px-1 py-1 text-[11px] text-black bg-white"
                        value={sqManual ? 'manual' : 'automatic'}
                        onChange={(e) => {
                          onFieldChange?.('sq_number_mode', e.target.value)
                          if (e.target.value === 'automatic') onFieldChange?.('sq_number', '')
                        }}
                      >
                        <option value="automatic">Automatic</option>
                        <option value="manual">Manual</option>
                      </select>
                    )}
                    {sqLocked || sqManual ? (
                      <CellInput
                        value={data.sq_number}
                        editable={!sqLocked}
                        align="right"
                        placeholder="VI/ALFATEH/220472/PC"
                        onChange={(v) => onFieldChange?.('sq_number', v)}
                      />
                    ) : (
                      <span className="text-[11.5px] italic text-slate-500">Auto-generated on save</span>
                    )}
                  </div>
                ) : (
                  <span className="font-semibold">{data.sq_number || '\u00A0'}</span>
                )}
              </div>
            </td>
          </tr>

          {/* ── Optional label (for reference only) ── */}
          {editable && (
            <tr>
              <td className={`${cellBase} border-2 bg-slate-50`} colSpan={2}>
                <span className="inline-flex items-center gap-2 text-[11.5px] text-slate-600">
                  <span>Reference label (optional, for your records only):</span>
                  <input
                    value={data.title}
                    onChange={(e) => onFieldChange?.('title', e.target.value)}
                    placeholder="e.g. Al Fateh Group - April Quote"
                    className="bg-transparent outline-none border-b border-slate-400 text-black flex-1"
                  />
                </span>
              </td>
            </tr>
          )}

          {/* ── Supplier / Buyer / Delivery Location ── */}
          <tr>
            <td className={sectionHeadCell} colSpan={2}>
              <div className="grid grid-cols-3 gap-0 -mx-2 -my-1.5">
                <div className="px-2 py-1 border-r border-blue-200">Supplier Details</div>
                <div className="px-2 py-1 border-r border-blue-200">Buyer Details</div>
                <div className="px-2 py-1">Delivery Location</div>
              </div>
            </td>
          </tr>
          <tr>
            <td className={bodyCell} colSpan={2} style={{ padding: 0 }}>
              <div className="grid grid-cols-3 gap-0">
                <div className="p-2 border-r border-black">
                  {editable && extras?.onSupplierSelect && extras.suppliers && (
                    <div className="py-0.5">
                      <SupplierSelect
                        suppliers={extras.suppliers}
                        selectedId={extras.selectedSupplierId ?? ''}
                        defaultLabel={VITHRAM_COMPANY.name}
                        onSelect={extras.onSupplierSelect}
                        loading={extras.suppliersLoading}
                        error={extras.suppliersError}
                        className="w-full border border-slate-300 rounded px-1 py-1 text-[11.5px] text-black bg-white"
                      />
                    </div>
                  )}
                  <PartyField
                    value={data.supplier_name}
                    editable={supplierEditable}
                    bold
                    placeholder="Company Name"
                    onChange={(v) => onFieldChange?.('supplier_name', v)}
                  />
                  <PartyField
                    value={data.supplier_address}
                    editable={supplierEditable}
                    placeholder="Address"
                    onChange={(v) => onFieldChange?.('supplier_address', v)}
                  />
                  <PartyField
                    labelText="Contact Person"
                    value={data.supplier_contact_person}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('supplier_contact_person', v)}
                  />
                  <PartyField
                    labelText="Email"
                    value={data.supplier_email}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('supplier_email', v)}
                  />
                  <PartyField
                    labelText="Contact No"
                    value={data.supplier_contact_no}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('supplier_contact_no', v)}
                  />
                  <PartyField
                    labelText="GSTIN"
                    value={data.supplier_gstin}
                    editable={supplierEditable}
                    onChange={(v) => onFieldChange?.('supplier_gstin', v)}
                  />
                </div>
                <div className="p-2 border-r border-black">
                  {editable && extras ? (
                    <div className="py-0.5">
                      <CustomerSelect
                        customers={extras.customers}
                        selectedId={extras.selectedCustomerId}
                        currentName={data.buyer_name}
                        onSelect={extras.onCustomerSelect}
                        className="w-full border border-slate-300 rounded px-1 py-1 text-[11.5px] text-black bg-white font-semibold"
                      />
                    </div>
                  ) : (
                    <PartyField
                      value={data.buyer_name}
                      editable={editable}
                      bold
                      placeholder="Company Name"
                      onChange={(v) => onFieldChange?.('buyer_name', v)}
                    />
                  )}
                  <PartyField
                    value={data.buyer_address}
                    editable={editable}
                    placeholder="Address"
                    onChange={(v) => onFieldChange?.('buyer_address', v)}
                  />
                  <PartyField
                    labelText="Contact Person"
                    value={data.buyer_contact_person}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('buyer_contact_person', v)}
                  />
                  <PartyField
                    labelText="Email"
                    value={data.buyer_email}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('buyer_email', v)}
                  />
                  <PartyField
                    labelText="Contact No"
                    value={data.buyer_contact_no}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('buyer_contact_no', v)}
                  />
                  <PartyField
                    labelText="GSTIN"
                    value={data.buyer_gstin}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('buyer_gstin', v)}
                  />
                  <PartyField
                    labelText="Place of Supply"
                    value={data.buyer_place_of_supply}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('buyer_place_of_supply', v)}
                  />
                  <PartyField
                    labelText="Kind Attention"
                    value={data.buyer_kind_attention}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('buyer_kind_attention', v)}
                  />
                </div>
                <div className="p-2">
                  <PartyField
                    value={data.delivery_name}
                    editable={editable}
                    bold
                    placeholder="Company Name"
                    onChange={(v) => onFieldChange?.('delivery_name', v)}
                  />
                  <PartyField
                    value={data.delivery_address}
                    editable={editable}
                    placeholder="Address"
                    onChange={(v) => onFieldChange?.('delivery_address', v)}
                  />
                  <PartyField
                    labelText="GSTIN"
                    value={data.delivery_gstin}
                    editable={editable}
                    onChange={(v) => onFieldChange?.('delivery_gstin', v)}
                  />
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* SQ Details — own table so its 4 columns aren't forced into the header's 2-column grid */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '17%' }} />
          <col style={{ width: '33%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '33%' }} />
        </colgroup>
        <tbody>
          {/* ── SQ Details ── */}
          <tr>
            <td className={sectionHeadCell} colSpan={4}>SQ Details</td>
          </tr>
          {SQ_DETAIL_ROWS.map((row, i) => (
            <tr key={i}>
              <td className={labelCell} style={{ width: '17%' }}>{row.leftLabel}</td>
              <td className={bodyCell} style={{ width: '33%' }}>
                <CellInput
                  value={derivedDetailValue(row.leftKey)}
                  editable={editable && !readOnlyDetailKeys.includes(row.leftKey)}
                  inputType={DATE_DETAIL_KEYS.includes(row.leftKey) ? 'date' : 'text'}
                  onChange={(v) => onFieldChange?.(row.leftKey as keyof Omit<SalesQuotationData, 'rows'>, v)}
                />
              </td>
              {row.rightLabel ? (
                <>
                  <td className={labelCell} style={{ width: '17%' }}>{row.rightLabel}</td>
                  <td className={bodyCell} style={{ width: '33%' }}>
                    <CellInput
                      value={derivedDetailValue(row.rightKey)}
                      editable={editable && !readOnlyDetailKeys.includes(row.rightKey)}
                      inputType={DATE_DETAIL_KEYS.includes(row.rightKey) ? 'date' : 'text'}
                      onChange={(v) => onFieldChange?.(row.rightKey as keyof Omit<SalesQuotationData, 'rows'>, v)}
                    />
                  </td>
                </>
              ) : (
                <td className={bodyCell} colSpan={2} />
              )}
            </tr>
          ))}
          {structured && (
            <>
              <tr>
                <td className={labelCell}>Tax Type</td>
                <td className={bodyCell}>
                  {editable ? (
                    <select
                      value={data.tax_type ?? 'within_state'}
                      onChange={(e) => onFieldChange?.('tax_type', e.target.value)}
                      className={pickerSelectCls}
                      aria-label="Tax type"
                    >
                      {(Object.keys(TAX_TYPE_LABELS) as TaxType[]).map((t) => (
                        <option key={t} value={t}>
                          {TAX_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{TAX_TYPE_LABELS[data.tax_type as TaxType]}</span>
                  )}
                </td>
                <td className={labelCell}>Discount Type</td>
                <td className={bodyCell}>
                  {editable ? (
                    <select
                      value={data.discount_type ?? ''}
                      onChange={(e) => onFieldChange?.('discount_type', e.target.value)}
                      className={pickerSelectCls}
                      aria-label="Discount type"
                    >
                      <option value="">No discount</option>
                      {(Object.keys(DISCOUNT_TYPE_LABELS) as DiscountType[]).map((t) => (
                        <option key={t} value={t}>
                          {DISCOUNT_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>
                      {data.discount_type
                        ? DISCOUNT_TYPE_LABELS[data.discount_type as DiscountType] ?? data.discount_type
                        : 'No discount'}
                    </span>
                  )}
                </td>
              </tr>
              {data.discount_type ? (
                <tr>
                  <td className={labelCell}>
                    {data.discount_type === 'percentage' ? 'Discount (%)' : 'Discount Amount'}
                  </td>
                  <td className={bodyCell}>
                    <CellInput
                      value={data.discount_value ?? ''}
                      editable={editable}
                      placeholder="0"
                      onChange={(v) => onFieldChange?.('discount_value', v)}
                    />
                    {calc.discountError && editable && (
                      <div className="text-[10.5px] text-red-600 mt-0.5">{calc.discountError}</div>
                    )}
                  </td>
                  <td className={labelCell}>Discount Applied</td>
                  <td className={bodyCell}>{money(calc.discountAmount)}</td>
                </tr>
              ) : null}
            </>
          )}
        </tbody>
      </table>

      {/* Line items table — separate table so its 10 columns don't have to align with the 4-col grids above */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <colgroup>
          {(structured
            ? interstate
              ? [4, 26, 8, 8, 6, 5, 8, 10, 11, 10]
              : [4, 22, 8, 8, 6, 5, 8, 9, 9, 9, 8]
            : [4, 20, 8, 9, 7, 5, 8, 8, 9, 9, 9]
          ).map((w, i) => (
            <col key={i} style={{ width: `${w}%` }} />
          ))}
          {editable && <col style={{ width: '4%' }} />}
        </colgroup>
        <tbody>
          <tr>
            <td className={headCell}>#</td>
            <td className={headCell}>Description</td>
            <td className={headCell}>HSN/SAC Code</td>
            <td className={headCell}>Delivery Date</td>
            <td className={headCell}>Quantity</td>
            <td className={headCell}>Unit</td>
            <td className={headCell}>Rate</td>
            <td className={headCell}>{structured ? 'Amount' : 'Taxable Amount'}</td>
            {!interstate && <td className={headCell}>CGST</td>}
            {!interstate && <td className={headCell}>SGST</td>}
            {interstate && <td className={headCell}>IGST</td>}
            <td className={headCell}>Total</td>
            {editable && <td className={headCell} aria-label="Row actions" />}
          </tr>
          {data.rows.map((row, ri) => {
            const c = computedRows[ri]
            return (
              <tr key={ri}>
                <td className={`${bodyCell} text-center`}>{ri + 1}</td>
                <td className={bodyCell}>
                  {lineMode && lineItems && (
                    <div className="flex flex-col gap-1 mb-1">
                      <LineTypeSelect row={row} rowIndex={ri} controls={lineItems} className={pickerSelectCls} />
                      <MasterItemSelect row={row} rowIndex={ri} controls={lineItems} className={pickerSelectCls} />
                    </div>
                  )}
                  <CellInput
                    value={row.description}
                    editable={editable}
                    placeholder="Item description"
                    onChange={(v) => onRowChange?.(ri, 'description', v)}
                  />
                  {(editable || row.item_id) && (
                    <div className="mt-1 text-[10.5px] text-slate-500">
                      Item ID:{' '}
                      {editable && !lineMode ? (
                        <input
                          value={row.item_id}
                          onChange={(e) => onRowChange?.(ri, 'item_id', e.target.value)}
                          placeholder="e.g. 12EGSS0000"
                          className="bg-transparent outline-none text-[10.5px] text-slate-600 border-b border-dashed border-slate-300 w-28"
                        />
                      ) : (
                        row.item_id
                      )}
                      {structured && !editable && row.line_type && LINE_TYPE_LABELS[row.line_type as LineType]
                        ? ` (${LINE_TYPE_LABELS[row.line_type as LineType]})`
                        : ''}
                    </div>
                  )}
                  {structured && (editable || row.comments) && (
                    <div className="mt-1 text-[10.5px] text-slate-500">
                      Comments:{' '}
                      {editable ? (
                        <input
                          value={row.comments ?? ''}
                          onChange={(e) => onRowChange?.(ri, 'comments', e.target.value)}
                          placeholder="Line comments"
                          className="bg-transparent outline-none text-[10.5px] text-slate-600 border-b border-dashed border-slate-300 w-full"
                        />
                      ) : (
                        row.comments
                      )}
                    </div>
                  )}
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.hsn_code} editable={editable} align="center" onChange={(v) => onRowChange?.(ri, 'hsn_code', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.delivery_date} editable={editable} align="center" onChange={(v) => onRowChange?.(ri, 'delivery_date', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.quantity} editable={editable} align="center" placeholder="0" onChange={(v) => onRowChange?.(ri, 'quantity', v)} />
                </td>
                <td className={`${bodyCell} text-center`}>
                  <CellInput value={row.unit} editable={editable && !lineMode} align="center" placeholder="Nos" onChange={(v) => onRowChange?.(ri, 'unit', v)} />
                </td>
                <td className={`${bodyCell} text-right`}>
                  <CellInput value={row.rate} editable={editable} align="right" placeholder="0.00" onChange={(v) => onRowChange?.(ri, 'rate', v)} />
                </td>
                <td className={`${bodyCell} text-right`}>
                  {money(c.taxable)}
                  {structured && c.discountShare > 0 && (
                    <div className="text-[10px] text-slate-500">
                      <div>Less disc: {money(c.discountShare)}</div>
                      <div>Taxable: {money(c.afterDiscount)}</div>
                    </div>
                  )}
                </td>
                {interstate && (
                  <td className={`${bodyCell} text-right`}>
                    {editable ? (
                      <div className="flex items-center justify-end gap-1">
                        <input
                          value={row.igst_rate ?? ''}
                          onChange={(e) => onRowChange?.(ri, 'igst_rate', e.target.value)}
                          placeholder="0"
                          className={`${inputCls} text-right w-8`}
                        />
                        <span className="text-[10px] text-slate-500">%</span>
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-500">{row.igst_rate ? `${row.igst_rate}%` : ''}</span>
                    )}
                    <div>{money(c.igstAmount)}</div>
                  </td>
                )}
                {!interstate && (
                <td className={`${bodyCell} text-right`}>
                  {editable ? (
                    <div className="flex items-center justify-end gap-1">
                      <input
                        value={row.cgst_rate}
                        onChange={(e) => onRowChange?.(ri, 'cgst_rate', e.target.value)}
                        placeholder="0"
                        className={`${inputCls} text-right w-8`}
                      />
                      <span className="text-[10px] text-slate-500">%</span>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-500">{row.cgst_rate ? `${row.cgst_rate}%` : ''}</span>
                  )}
                  <div>{money(c.cgstAmount)}</div>
                </td>
                )}
                {!interstate && (
                <td className={`${bodyCell} text-right`}>
                  {editable ? (
                    <div className="flex items-center justify-end gap-1">
                      <input
                        value={row.sgst_rate}
                        onChange={(e) => onRowChange?.(ri, 'sgst_rate', e.target.value)}
                        placeholder="0"
                        className={`${inputCls} text-right w-8`}
                      />
                      <span className="text-[10px] text-slate-500">%</span>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-500">{row.sgst_rate ? `${row.sgst_rate}%` : ''}</span>
                  )}
                  <div>{money(c.sgstAmount)}</div>
                </td>
                )}
                <td className={`${bodyCell} text-right font-semibold`}>{money(c.total)}</td>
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
            )
          })}
          {editable && (
            <tr>
              <td className={`${bodyCell} p-1`} colSpan={(interstate ? 10 : 11) + 1}>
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

      {/* Extra Charges — kept outside the line items and never discounted */}
      {structured && (
        <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
          <tbody>
            <tr>
              <td className={sectionHeadCell} colSpan={interstate ? 4 : 5}>Extra Charges</td>
            </tr>
            <tr>
              <td className={headCell} style={{ width: '22%' }}>Charge</td>
              <td className={headCell}>Amount</td>
              <td className={headCell}>GST Rate %</td>
              {interstate ? (
                <td className={headCell}>IGST</td>
              ) : (
                <>
                  <td className={headCell}>CGST</td>
                  <td className={headCell}>SGST</td>
                </>
              )}
            </tr>
            {(
              [
                ['Packing Charges', 'packing_charges', 'packing_gst_rate', calc.packing],
                ['Freight Charges', 'freight_charges', 'freight_gst_rate', calc.freight],
              ] as const
            ).map(([name, amountKey, rateKey, charge]) => (
              <tr key={amountKey}>
                <td className={labelCell}>{name}</td>
                <td className={`${bodyCell} text-right`}>
                  {editable ? (
                    <CellInput value={data[amountKey] ?? ''} editable align="right" placeholder="0.00" onChange={(v) => onFieldChange?.(amountKey, v)} />
                  ) : (
                    money(charge.amount)
                  )}
                </td>
                <td className={`${bodyCell} text-right`}>
                  {editable ? (
                    <CellInput value={data[rateKey] ?? ''} editable align="right" placeholder="0" onChange={(v) => onFieldChange?.(rateKey, v)} />
                  ) : (
                    `${charge.rate}%`
                  )}
                </td>
                {interstate ? (
                  <td className={`${bodyCell} text-right`}>{money(charge.igstAmount)}</td>
                ) : (
                  <>
                    <td className={`${bodyCell} text-right`}>{money(charge.cgstAmount)}</td>
                    <td className={`${bodyCell} text-right`}>{money(charge.sgstAmount)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Amount in words + tax summary */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={labelCell} style={{ width: '15%' }}>SQ Amount</td>
            <td className={bodyCell} style={{ width: '45%' }}>
              {structured ? (
                <span>{calc.words.total}</span>
              ) : (
                <CellInput value={data.sq_amount_words} editable={editable} placeholder="Amount in words" onChange={(v) => onFieldChange?.('sq_amount_words', v)} />
              )}
            </td>
            <td className={bodyCell} style={{ width: '40%' }} rowSpan={3} colSpan={1}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${headCell} border`}>CGST</td>
                    <td className={`${headCell} border`}>SGST</td>
                    <td className={`${headCell} border`}>IGST</td>
                    <td className={`${headCell} border`}>Cess</td>
                  </tr>
                  <tr>
                    <td className={`${bodyCell} border text-center`}>{money(cgstTotal)}</td>
                    <td className={`${bodyCell} border text-center`}>{money(sgstTotal)}</td>
                    <td className={`${bodyCell} border text-center`}>
                      {editable && !structured ? (
                        <CellInput value={data.igst_total} editable align="center" placeholder="0.00" onChange={(v) => onFieldChange?.('igst_total', v)} />
                      ) : (
                        money(igstTotal)
                      )}
                    </td>
                    <td className={`${bodyCell} border text-center`}>
                      {editable ? (
                        <CellInput value={data.cess_total} editable align="center" placeholder="0.00" onChange={(v) => onFieldChange?.('cess_total', v)} />
                      ) : (
                        money(cessTotal)
                      )}
                    </td>
                  </tr>
                  {structured ? (
                    <>
                      <tr>
                        <td className={labelCell}>Product/Component Subtotal :</td>
                        <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(totalBeforeTax)}</td>
                      </tr>
                      <tr>
                        <td className={labelCell}>
                          Discount
                          {data.discount_type === 'percentage' && data.discount_value ? ` (${data.discount_value}%)` : ''} :
                        </td>
                        <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>
                          {calc.discountAmount > 0 ? `- ${money(calc.discountAmount)}` : money(0)}
                        </td>
                      </tr>
                      <tr>
                        <td className={labelCell}>Taxable Amount After Discount :</td>
                        <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(calc.taxableAfterDiscount)}</td>
                      </tr>
                      <tr>
                        <td className={labelCell}>Packing Charges :</td>
                        <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(calc.packing.amount)}</td>
                      </tr>
                      <tr>
                        <td className={labelCell}>Freight Charges :</td>
                        <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(calc.freight.amount)}</td>
                      </tr>
                      <tr>
                        <td className={labelCell}>Total Taxable Amount :</td>
                        <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(calc.totalTaxable)}</td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td className={labelCell}>Total (before Tax) :</td>
                      <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(totalBeforeTax)}</td>
                    </tr>
                  )}
                  <tr>
                    <td className={labelCell}>Total Tax :</td>
                    <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(totalTax)}</td>
                  </tr>
                  <tr>
                    <td className={labelCell}>Total (after Tax) :</td>
                    <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>{money(totalAfterTax)}</td>
                  </tr>
                  {structured && (editable || calc.roundOffMode !== 'none') && (
                    <tr>
                      <td className={labelCell}>Round Off :</td>
                      <td className={`${bodyCell} text-right font-semibold`} colSpan={3}>
                        {editable ? (
                          <div className="flex items-center justify-end gap-2">
                            <select
                              aria-label="Round Off"
                              className="border border-slate-300 rounded px-1 py-1 text-[11px] text-black bg-white"
                              value={calc.roundOffMode}
                              onChange={(e) => onFieldChange?.('round_off_mode', e.target.value)}
                            >
                              {SQ_ROUND_OFF_MODES.map((m) => (
                                <option key={m} value={m}>{SQ_ROUND_OFF_LABELS[m]}</option>
                              ))}
                            </select>
                            {calc.roundOffMode !== 'none' && <span>{money(calc.roundOffAdjustment)}</span>}
                          </div>
                        ) : (
                          money(calc.roundOffAdjustment)
                        )}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className={`${labelCell} bg-slate-200`}>Grand Total :</td>
                    <td className={`${bodyCell} text-right font-bold bg-slate-50`} colSpan={3}>{money(grandTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
          {structured ? (
            <>
              <tr>
                <td className={labelCell}>{interstate ? 'IGST' : 'CGST'}</td>
                <td className={bodyCell}>
                  <span>{interstate ? calc.words.igst : calc.words.cgst}</span>
                </td>
              </tr>
              <tr>
                <td className={labelCell}>{interstate ? '' : 'SGST'}</td>
                <td className={bodyCell}>
                  <span>{interstate ? '' : calc.words.sgst}</span>
                </td>
              </tr>
            </>
          ) : (
            <>
              <tr>
                <td className={labelCell}>CGST</td>
                <td className={bodyCell}>
                  <CellInput value={data.cgst_words} editable={editable} placeholder="Amount in words" onChange={(v) => onFieldChange?.('cgst_words', v)} />
                </td>
              </tr>
              <tr>
                <td className={labelCell}>SGST</td>
                <td className={bodyCell}>
                  <CellInput value={data.sgst_words} editable={editable} placeholder="Amount in words" onChange={(v) => onFieldChange?.('sgst_words', v)} />
                </td>
              </tr>
            </>
          )}
        </tbody>
      </table>

      {/* Transit Insurance */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={labelCell} style={{ width: '15%' }}>Transit Insurance</td>
            <td className={bodyCell}>
              {editable ? (
                <select
                  value={data.transit_insurance ?? ''}
                  onChange={(e) => onFieldChange?.('transit_insurance', e.target.value)}
                  className="w-full border border-slate-300 rounded px-1 py-1 text-[11.5px] text-black bg-white"
                >
                  <option value="">Select scope</option>
                  {TRANSIT_INSURANCE_OPTIONS.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <span>{data.transit_insurance || '-'}</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Comments */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={labelCell} style={{ width: '15%' }}>Comments</td>
            <td className={bodyCell}>
              <CellInput value={data.comments} editable={editable} multiline placeholder="Additional notes, packing charges, freight terms, etc." onChange={(v) => onFieldChange?.('comments', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* Attachments */}
      {(editable || (data.attachments && data.attachments.length > 0)) && (
        <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
          <tbody>
            <tr>
              <td className={labelCell} style={{ width: '15%' }}>Attachments</td>
              <td className={bodyCell}>
                <SalesQuotationAttachments
                  attachments={data.attachments ?? []}
                  editable={editable}
                  onChange={onAttachmentsChange}
                />
              </td>
            </tr>
          </tbody>
        </table>
      )}

      {/* Footer: signatory line */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={`${bodyCell} text-right`} style={{ height: 28 }}>For Vithram India</td>
          </tr>
        </tbody>
      </table>

      {/* Footer: Payment Terms / Terms and Conditions */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={labelCell} style={{ width: '20%' }}>Payment Terms:</td>
            <td className={bodyCell}>
              {editable && extras ? (
                <PaymentTermsInput
                  value={paymentTermsValue}
                  options={extras.paymentTermOptions}
                  placeholder="e.g. 40% adv and bal agst PI before dispatch"
                  onChange={(v) => onFieldChange?.('payment_terms_footer', v)}
                  selectClassName="w-full border border-slate-300 rounded px-1 py-1 text-[11.5px] text-black bg-white"
                  inputClassName={inputCls}
                />
              ) : (
                <CellInput value={paymentTermsValue} editable={editable} placeholder="e.g. 40% adv and bal agst PI before dispatch" onChange={(v) => onFieldChange?.('payment_terms_footer', v)} />
              )}
            </td>
          </tr>
          <tr>
            <td className={labelCell}>Terms And Conditions:</td>
            <td className={bodyCell}>
              <CellInput value={data.terms_and_conditions} editable={editable} multiline placeholder="Standard terms and conditions" onChange={(v) => onFieldChange?.('terms_and_conditions', v)} />
            </td>
          </tr>
        </tbody>
      </table>

      {/* Footer: Bank Details + Authorised Signatory */}
      <table className="w-full border-2 border-t-0 border-black border-collapse table-fixed">
        <tbody>
          <tr>
            <td className={sectionHeadCell} colSpan={6}>Bank Details</td>
          </tr>
          <tr>
            {BANK_FIELDS.map((f) => (
              <React.Fragment key={f.key}>
                <td className={labelCell} style={{ width: '9%' }}>{f.label}</td>
                <td className={bodyCell} style={{ width: '24%' }}>
                  <CellInput value={bankValue(data, f.key)} editable={false} />
                </td>
              </React.Fragment>
            ))}
          </tr>
          <tr>
            {BANK_FIELDS_ROW2.map((f) => (
              <React.Fragment key={f.key}>
                <td className={labelCell} style={{ width: '9%' }}>{f.label}</td>
                <td className={bodyCell} style={{ width: '24%' }}>
                  <CellInput value={bankValue(data, f.key)} editable={false} />
                </td>
              </React.Fragment>
            ))}
          </tr>
          <tr>
            <td className={labelCell}>SWIFT Code:</td>
            <td className={bodyCell}>
              <CellInput value={bankValue(data, 'swift_code')} editable={false} placeholder="-" />
            </td>
            <td className={bodyCell} colSpan={4} />
          </tr>
          <tr>
            <td className={`${bodyCell} text-right font-semibold`} colSpan={6} style={{ height: 32 }}>
              Authorised Signatory
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
