'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { type SalesQuotationData, type SalesQuotationRow } from './SalesQuotationSheet'
import { CustomerSelect, PaymentTermsInput, SupplierSelect, type SalesQuotationExtras } from './SalesQuotationPartyControls'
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

const label = 'block text-xs font-semibold text-slate-600 mb-1'
const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
const textarea = `${input} resize-none`

function Field({
  labelText,
  value,
  onChange,
  placeholder,
  multiline,
  type = 'text',
  readOnly = false,
}: {
  labelText: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  multiline?: boolean
  type?: string
  readOnly?: boolean
}) {
  const readOnlyCls = readOnly ? ' bg-slate-100 text-slate-600 cursor-not-allowed' : ''
  return (
    <div>
      <label className={label}>{labelText}</label>
      {multiline ? (
        <textarea
          className={textarea + readOnlyCls}
          rows={3}
          value={value}
          placeholder={placeholder}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          className={input + readOnlyCls}
          type={type}
          value={value}
          placeholder={placeholder}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}

/**
 * A plain, labeled-field version of the Sales Quotation form — the same
 * underlying `SalesQuotationData` as the exact paper-format sheet
 * (`SalesQuotationSheet`), just laid out like a regular order-creation form
 * instead of a printed table. Either view can create/edit the same record.
 */
export function SalesQuotationRegularForm({
  data,
  onFieldChange,
  onRowChange,
  onAddRow,
  onRemoveRow,
  extras,
  lineItems,
  onAttachmentsChange,
}: {
  data: SalesQuotationData
  onAttachmentsChange?: (list: SqAttachment[]) => void
  onFieldChange: (field: keyof Omit<SalesQuotationData, 'rows'>, value: string) => void
  onRowChange: (rowIndex: number, field: keyof SalesQuotationRow, value: string) => void
  onAddRow: () => void
  onRemoveRow: (rowIndex: number) => void
  extras?: SalesQuotationExtras
  lineItems?: SalesQuotationLineItemControls
}) {
  const lockSupplier = !!extras?.lockSupplier
  const sqLocked = !!extras?.lockSqNumber
  const sqManual = data.sq_number_mode === 'manual'
  const structured = isStructuredTaxType(data.tax_type)
  const interstate = data.tax_type === 'interstate'
  const lineMode = structured && !!lineItems
  const calc = computeQuotation(data)
  return (
    <div className="space-y-8">
      {/* SQ Details */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">SQ Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex flex-col gap-2">
            <div>
              <label className={label}>SQ Number Mode</label>
              <select
                className={input + (sqLocked ? ' bg-slate-100 text-slate-600 cursor-not-allowed' : '')}
                value={sqManual ? 'manual' : 'automatic'}
                disabled={sqLocked}
                onChange={(e) => {
                  onFieldChange('sq_number_mode', e.target.value)
                  if (e.target.value === 'automatic') onFieldChange('sq_number', '')
                }}
              >
                <option value="automatic">Automatic</option>
                <option value="manual">Manual</option>
              </select>
            </div>
            <Field
              labelText="SQ Number"
              value={sqManual || sqLocked ? data.sq_number : ''}
              onChange={(v) => onFieldChange('sq_number', v)}
              placeholder={sqManual ? 'VI/ALFATEH/220472/PC' : 'Auto-generated on save'}
              readOnly={sqLocked || !sqManual}
            />
          </div>
          <Field labelText="SQ Date" value={data.sq_date} onChange={(v) => onFieldChange('sq_date', v)} type="date" />
          <Field labelText="Delivery / Dispatch Date" value={data.delivery_date} onChange={(v) => onFieldChange('delivery_date', v)} type="date" />
          <Field labelText="Amendment" value={data.amendment || '0'} onChange={() => {}} readOnly />
          <Field labelText="Enquiry No" value={data.enquiry_no} onChange={(v) => onFieldChange('enquiry_no', v)} />
          <Field labelText="Enquiry Date" value={data.enquiry_date} onChange={(v) => onFieldChange('enquiry_date', v)} type="date" />
          <Field
            labelText="No of Items"
            value={structured ? String(calc.itemCount) : data.no_of_items}
            onChange={(v) => onFieldChange('no_of_items', v)}
            readOnly={structured}
          />
          <Field
            labelText="Total Amount"
            value={structured ? calc.grandTotal.toFixed(2) : data.total_amount}
            onChange={(v) => onFieldChange('total_amount', v)}
            placeholder="0.00"
            readOnly={structured}
          />
          <div>
            <label className={label}>Tax Type</label>
            <select
              className={input}
              value={data.tax_type ?? 'within_state'}
              onChange={(e) => onFieldChange('tax_type', e.target.value)}
            >
              {(Object.keys(TAX_TYPE_LABELS) as TaxType[]).map((t) => (
                <option key={t} value={t}>
                  {TAX_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Discount Type</label>
            <select
              className={input}
              value={data.discount_type ?? ''}
              onChange={(e) => onFieldChange('discount_type', e.target.value)}
            >
              <option value="">No discount</option>
              {(Object.keys(DISCOUNT_TYPE_LABELS) as DiscountType[]).map((t) => (
                <option key={t} value={t}>
                  {DISCOUNT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          {data.discount_type ? (
            <div>
              <Field
                labelText={data.discount_type === 'percentage' ? 'Discount (%)' : 'Discount Amount'}
                value={data.discount_value ?? ''}
                onChange={(v) => onFieldChange('discount_value', v)}
                type="number"
                placeholder="0"
              />
              {calc.discountError && <p className="text-xs text-red-600 mt-1">{calc.discountError}</p>}
            </div>
          ) : null}
          <Field labelText="Title (internal reference)" value={data.title} onChange={(v) => onFieldChange('title', v)} placeholder="Optional label for your own reference" />
        </div>
      </section>

      {/* Supplier / Buyer / Delivery */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Supplier, Buyer &amp; Delivery Location</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wide">Supplier Details</h4>
            {extras?.onSupplierSelect && extras.suppliers && (
              <div>
                <label className={label}>Select Supplier</label>
                <SupplierSelect
                  suppliers={extras.suppliers}
                  selectedId={extras.selectedSupplierId ?? ''}
                  defaultLabel={VITHRAM_COMPANY.name}
                  onSelect={extras.onSupplierSelect}
                  loading={extras.suppliersLoading}
                  error={extras.suppliersError}
                  className={input}
                />
              </div>
            )}
            <Field labelText="Company Name" value={data.supplier_name} onChange={(v) => onFieldChange('supplier_name', v)} placeholder="Vithram India" readOnly={lockSupplier} />
            <Field labelText="Address" value={data.supplier_address} onChange={(v) => onFieldChange('supplier_address', v)} multiline placeholder="338/3, Venkateshwara Industrial Estate..." readOnly={lockSupplier} />
            <Field labelText="Contact Person" value={data.supplier_contact_person} onChange={(v) => onFieldChange('supplier_contact_person', v)} placeholder="siddivinayak M" />
            <Field labelText="Email" value={data.supplier_email} onChange={(v) => onFieldChange('supplier_email', v)} type="email" placeholder="vsupport@vithram.com" />
            <Field labelText="Contact No" value={data.supplier_contact_no} onChange={(v) => onFieldChange('supplier_contact_no', v)} placeholder="9880822269" />
            <Field labelText="GSTIN" value={data.supplier_gstin} onChange={(v) => onFieldChange('supplier_gstin', v)} placeholder="33AALFV2868E1ZZ" readOnly={lockSupplier} />
          </div>
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wide">Buyer Details</h4>
            {extras ? (
              <div>
                <label className={label}>Company Name</label>
                <CustomerSelect
                  customers={extras.customers}
                  selectedId={extras.selectedCustomerId}
                  currentName={data.buyer_name}
                  onSelect={extras.onCustomerSelect}
                  className={input}
                />
              </div>
            ) : (
              <Field labelText="Company Name" value={data.buyer_name} onChange={(v) => onFieldChange('buyer_name', v)} placeholder="AL Fateh Group" />
            )}
            <Field labelText="Address" value={data.buyer_address} onChange={(v) => onFieldChange('buyer_address', v)} multiline placeholder="No.63, Periyamuthur Village..." />
            <Field labelText="Contact Person" value={data.buyer_contact_person} onChange={(v) => onFieldChange('buyer_contact_person', v)} />
            <Field labelText="Email" value={data.buyer_email} onChange={(v) => onFieldChange('buyer_email', v)} type="email" />
            <Field labelText="Contact No" value={data.buyer_contact_no} onChange={(v) => onFieldChange('buyer_contact_no', v)} />
            <Field labelText="GSTIN" value={data.buyer_gstin} onChange={(v) => onFieldChange('buyer_gstin', v)} placeholder="33AABFA2318H1ZX" />
            <Field labelText="Place of Supply" value={data.buyer_place_of_supply} onChange={(v) => onFieldChange('buyer_place_of_supply', v)} placeholder="Krishnagiri (Tamil Nadu (33))" />
            <Field labelText="Kind Attention" value={data.buyer_kind_attention} onChange={(v) => onFieldChange('buyer_kind_attention', v)} placeholder="Mr JAYAPRAKASH" />
          </div>
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wide">Delivery Location</h4>
            <Field labelText="Company Name" value={data.delivery_name} onChange={(v) => onFieldChange('delivery_name', v)} placeholder="AL Fateh Group" />
            <Field labelText="Address" value={data.delivery_address} onChange={(v) => onFieldChange('delivery_address', v)} multiline placeholder="No.63, Periyamuthur Village..." />
            <Field labelText="GSTIN" value={data.delivery_gstin} onChange={(v) => onFieldChange('delivery_gstin', v)} />
          </div>
        </div>
      </section>

      {/* Line items */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">Line Items</h3>
          <button
            type="button"
            onClick={onAddRow}
            className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Item
          </button>
        </div>
        <div className="space-y-4">
          {data.rows.map((row, i) => {
            const c = calc.rows[i]
            const taxable = c.taxable
            return (
              <div key={i} className="rounded-lg border border-slate-200 p-4 relative">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-slate-500">Item {i + 1}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveRow(i)}
                    className="text-slate-400 hover:text-red-600"
                    aria-label={`Remove item ${i + 1}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  {lineMode && lineItems && (
                    <>
                      <div>
                        <label className={label}>Item Type</label>
                        <LineTypeSelect row={row} rowIndex={i} controls={lineItems} className={input} />
                      </div>
                      <div className="md:col-span-3">
                        <label className={label}>
                          {row.line_type === 'component' ? 'Component (Inventory Master)' : 'Product (Product Master)'}
                        </label>
                        <MasterItemSelect row={row} rowIndex={i} controls={lineItems} className={input} />
                        {lineItems.loadError && (
                          <p className="text-xs text-red-600 mt-1">Could not load the item list. Please reload the page.</p>
                        )}
                      </div>
                    </>
                  )}
                  <div className="md:col-span-2">
                    <Field labelText="Description" value={row.description} onChange={(v) => onRowChange(i, 'description', v)} placeholder="Gasket EPDM 50.8 SMS" />
                  </div>
                  <Field labelText="Item ID" value={row.item_id} onChange={(v) => onRowChange(i, 'item_id', v)} placeholder="40169340" readOnly={lineMode} />
                  <Field labelText="HSN/SAC Code" value={row.hsn_code} onChange={(v) => onRowChange(i, 'hsn_code', v)} placeholder="73072900" />
                  <Field labelText="Delivery Date" value={row.delivery_date} onChange={(v) => onRowChange(i, 'delivery_date', v)} type="date" />
                  <Field labelText="Quantity" value={row.quantity} onChange={(v) => onRowChange(i, 'quantity', v)} type="number" placeholder="1.00" />
                  <Field labelText="Unit" value={row.unit} onChange={(v) => onRowChange(i, 'unit', v)} placeholder="Nos" readOnly={lineMode} />
                  <Field labelText="Rate" value={row.rate} onChange={(v) => onRowChange(i, 'rate', v)} type="number" placeholder="0.00" />
                  {interstate ? (
                    <Field labelText="IGST Rate %" value={row.igst_rate ?? ''} onChange={(v) => onRowChange(i, 'igst_rate', v)} type="number" placeholder="18" />
                  ) : (
                    <>
                      <Field labelText="CGST Rate %" value={row.cgst_rate} onChange={(v) => onRowChange(i, 'cgst_rate', v)} type="number" placeholder="9" />
                      <Field labelText="SGST Rate %" value={row.sgst_rate} onChange={(v) => onRowChange(i, 'sgst_rate', v)} type="number" placeholder="9" />
                    </>
                  )}
                  {structured && (
                    <div className="md:col-span-4">
                      <Field labelText="Line Comments" value={row.comments ?? ''} onChange={(v) => onRowChange(i, 'comments', v)} placeholder="Optional note for this line" />
                    </div>
                  )}
                  <div className="flex items-end md:col-span-2">
                    <p className="text-xs text-slate-500">
                      {structured ? 'Amount' : 'Taxable Amount'}:{' '}
                      <span className="font-semibold text-slate-800">₹{taxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      {structured && c.discountShare > 0 && (
                        <>
                          {' '}| After discount:{' '}
                          <span className="font-semibold text-slate-800">₹{c.afterDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Extra Charges — outside the line items, never discounted */}
      {structured && (
        <section>
          <h3 className="text-sm font-bold text-slate-900 mb-3">Extra Charges</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Field labelText="Packing Charges" value={data.packing_charges ?? ''} onChange={(v) => onFieldChange('packing_charges', v)} type="number" placeholder="0.00" />
            <Field labelText="Packing GST Rate %" value={data.packing_gst_rate ?? ''} onChange={(v) => onFieldChange('packing_gst_rate', v)} type="number" placeholder="18" />
            <Field labelText="Freight Charges" value={data.freight_charges ?? ''} onChange={(v) => onFieldChange('freight_charges', v)} type="number" placeholder="0.00" />
            <Field labelText="Freight GST Rate %" value={data.freight_gst_rate ?? ''} onChange={(v) => onFieldChange('freight_gst_rate', v)} type="number" placeholder="18" />
          </div>
        </section>
      )}

      {/* Amounts in words + additional taxes */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Amounts &amp; Additional Taxes</h3>
        {structured ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field labelText="Product/Component Subtotal" value={calc.subtotal.toFixed(2)} onChange={() => {}} readOnly />
              <Field labelText="Quotation Discount Amount" value={calc.discountAmount.toFixed(2)} onChange={() => {}} readOnly />
              <Field labelText="Taxable Amount After Discount" value={calc.taxableAfterDiscount.toFixed(2)} onChange={() => {}} readOnly />
              <Field labelText="Packing Charges" value={calc.packing.amount.toFixed(2)} onChange={() => {}} readOnly />
              <Field labelText="Freight Charges" value={calc.freight.amount.toFixed(2)} onChange={() => {}} readOnly />
              <Field labelText="Total Taxable Amount (incl. Extra Charges)" value={calc.totalTaxable.toFixed(2)} onChange={() => {}} readOnly />
              {interstate ? (
                <Field labelText="IGST Total" value={calc.igstTotal.toFixed(2)} onChange={() => {}} readOnly />
              ) : (
                <>
                  <Field labelText="CGST Total" value={calc.cgstTotal.toFixed(2)} onChange={() => {}} readOnly />
                  <Field labelText="SGST Total" value={calc.sgstTotal.toFixed(2)} onChange={() => {}} readOnly />
                </>
              )}
              <Field labelText="Cess Total (optional)" value={data.cess_total} onChange={(v) => onFieldChange('cess_total', v)} type="number" placeholder="0.00" />
              <div>
                <label className={label}>Round Off</label>
                <select
                  className={input}
                  value={calc.roundOffMode}
                  onChange={(e) => onFieldChange('round_off_mode', e.target.value)}
                >
                  {SQ_ROUND_OFF_MODES.map((m) => (
                    <option key={m} value={m}>{SQ_ROUND_OFF_LABELS[m]}</option>
                  ))}
                </select>
              </div>
              {calc.roundOffMode !== 'none' && (
                <>
                  <Field labelText="Grand Total (before Round Off)" value={calc.grandTotalBeforeRoundOff.toFixed(2)} onChange={() => {}} readOnly />
                  <Field labelText="Round Off Adjustment" value={calc.roundOffAdjustment.toFixed(2)} onChange={() => {}} readOnly />
                </>
              )}
              <Field labelText="Grand Total" value={calc.grandTotal.toFixed(2)} onChange={() => {}} readOnly />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field labelText="SQ Amount (in words)" value={calc.words.total} onChange={() => {}} readOnly />
              {interstate ? (
                <Field labelText="IGST (in words)" value={calc.words.igst} onChange={() => {}} readOnly />
              ) : (
                <>
                  <Field labelText="CGST (in words)" value={calc.words.cgst} onChange={() => {}} readOnly />
                  <Field labelText="SGST (in words)" value={calc.words.sgst} onChange={() => {}} readOnly />
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field labelText="SQ Amount (in words)" value={data.sq_amount_words} onChange={(v) => onFieldChange('sq_amount_words', v)} />
            <Field labelText="CGST (in words)" value={data.cgst_words} onChange={(v) => onFieldChange('cgst_words', v)} />
            <Field labelText="SGST (in words)" value={data.sgst_words} onChange={(v) => onFieldChange('sgst_words', v)} />
            <Field labelText="IGST Total" value={data.igst_total} onChange={(v) => onFieldChange('igst_total', v)} type="number" placeholder="0.00" />
            <Field labelText="Cess Total" value={data.cess_total} onChange={(v) => onFieldChange('cess_total', v)} type="number" placeholder="0.00" />
          </div>
        )}
      </section>

      {/* Transit Insurance */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Transit Insurance</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={label}>Transit Insurance</label>
            <select
              className={input}
              value={data.transit_insurance ?? ''}
              onChange={(e) => onFieldChange('transit_insurance', e.target.value)}
            >
              <option value="">Select scope</option>
              {TRANSIT_INSURANCE_OPTIONS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              Our Scope: Vithram arranges transit insurance. Your Scope: the customer arranges it.
            </p>
          </div>
        </div>
      </section>

      {/* Comments */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Comments</h3>
        <Field labelText="Comments" value={data.comments} onChange={(v) => onFieldChange('comments', v)} multiline placeholder="Additional notes, packing charges, freight terms, etc." />
      </section>

      {/* Attachments */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Attachments</h3>
        <SalesQuotationAttachments
          attachments={data.attachments ?? []}
          editable
          onChange={onAttachmentsChange}
        />
      </section>

      {/* Payment Terms / T&C */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Payment Terms &amp; Conditions</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {extras ? (
            <div>
              <label className={label}>Payment Terms</label>
              <PaymentTermsInput
                value={data.payment_terms_footer}
                options={extras.paymentTermOptions}
                placeholder="40% adv and bal agst PI before dispatch"
                onChange={(v) => onFieldChange('payment_terms_footer', v)}
                selectClassName={input}
                inputClassName={input}
              />
            </div>
          ) : (
            <Field labelText="Payment Terms" value={data.payment_terms_footer} onChange={(v) => onFieldChange('payment_terms_footer', v)} placeholder="40% adv and bal agst PI before dispatch" />
          )}
          <Field labelText="Terms And Conditions" value={data.terms_and_conditions} onChange={(v) => onFieldChange('terms_and_conditions', v)} multiline placeholder="Standard terms and conditions" />
        </div>
      </section>

      {/* Bank details */}
      <section>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Bank Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field labelText="Bank Name" value={VITHRAM_BANK.bank_name} onChange={() => {}} readOnly />
          <Field labelText="A/C Name" value={VITHRAM_BANK.ac_name} onChange={() => {}} readOnly />
          <Field labelText="A/C Number" value={VITHRAM_BANK.ac_number} onChange={() => {}} readOnly />
          <Field labelText="Branch" value={VITHRAM_BANK.branch} onChange={() => {}} readOnly />
          <Field labelText="IFSC Code" value={VITHRAM_BANK.ifsc_code} onChange={() => {}} readOnly />
          <Field labelText="MICR Code" value={VITHRAM_BANK.micr_code} onChange={() => {}} readOnly />
          <Field labelText="SWIFT Code" value={VITHRAM_BANK.swift_code} onChange={() => {}} readOnly />
        </div>
      </section>
    </div>
  )
}
