'use client'

import React from 'react'

export interface CustomerOption {
  id: string
  customer_name: string
  billing_address: string | null
  shipping_address: string | null
  contact_name: string | null
  contact_email: string | null
  contact_mobile: string | null
  gstin: string | null
  status?: string | null
}

/**
 * Optional extras for the quotation form. When omitted (e.g. on screens that
 * reuse the sheet for other flows) the sheet keeps its previous free-text
 * behaviour for Buyer name, Supplier details and Payment Terms.
 */
export interface SalesQuotationExtras {
  customers: CustomerOption[]
  selectedCustomerId: string
  onCustomerSelect: (customerId: string) => void
  paymentTermOptions: string[]
  lockSupplier: boolean
  /** Amendments keep the SQ Number and its mode fixed. */
  lockSqNumber?: boolean
  /** Supplier/Vendor Master picker. Only present on screens that opt in. */
  suppliers?: SupplierOption[]
  selectedSupplierId?: string
  onSupplierSelect?: (supplierId: string) => void
  suppliersLoading?: boolean
  suppliersError?: boolean
}

export interface SupplierOption {
  id: string
  code: string
  name: string
  party_type: string
  approval_status?: string | null
  gstin: string | null
  contact_person: string | null
  phone: string | null
  email: string | null
  status?: string | null
}

/**
 * Picks a party from the Supplier/Vendor Master. The empty option keeps the
 * default Vithram supplier details.
 */
export function SupplierSelect({
  suppliers,
  selectedId,
  defaultLabel,
  onSelect,
  loading,
  error,
  className,
}: {
  suppliers: SupplierOption[]
  selectedId: string
  defaultLabel: string
  onSelect: (supplierId: string) => void
  loading?: boolean
  error?: boolean
  className?: string
}) {
  const emptyLabel = loading
    ? 'Loading suppliers...'
    : error
      ? 'Could not load Supplier Master'
      : suppliers.length === 0
        ? 'No active suppliers in Supplier Master'
        : `${defaultLabel} (default) - or pick from Supplier Master`
  return (
    <select
      value={selectedId}
      onChange={(e) => onSelect(e.target.value)}
      className={className}
      aria-label="Select supplier from Supplier Master"
    >
      <option value="">{emptyLabel}</option>
      {suppliers.map((s) => (
        <option key={s.id} value={s.id}>
          {s.code} - {s.name} ({s.party_type === 'vendor' ? 'Vendor' : 'Supplier'}
          {s.approval_status && s.approval_status !== 'approved' ? `, ${s.approval_status}` : ''})
        </option>
      ))}
    </select>
  )
}

export function CustomerSelect({
  customers,
  selectedId,
  currentName,
  onSelect,
  className,
}: {
  customers: CustomerOption[]
  selectedId: string
  currentName: string
  onSelect: (customerId: string) => void
  className?: string
}) {
  const showCurrent = !selectedId && currentName.trim() !== ''
  return (
    <select
      value={selectedId || (showCurrent ? '__current' : '')}
      onChange={(e) => {
        if (e.target.value === '__current') return
        onSelect(e.target.value)
      }}
      className={className}
      aria-label="Select customer from Customer Master"
    >
      <option value="">Select customer from Customer Master...</option>
      {showCurrent && <option value="__current">{currentName}</option>}
      {customers.map((c) => (
        <option key={c.id} value={c.id}>
          {c.customer_name}
        </option>
      ))}
    </select>
  )
}

/**
 * Payment Terms: pick a preset from the Payment Terms Master, then freely
 * edit the text. Edits apply to this quotation only — the master is never
 * modified.
 */
export function PaymentTermsInput({
  value,
  options,
  onChange,
  selectClassName,
  inputClassName,
  placeholder,
}: {
  value: string
  options: string[]
  onChange: (value: string) => void
  selectClassName?: string
  inputClassName?: string
  placeholder?: string
}) {
  return (
    <div className="space-y-1.5">
      <select
        value=""
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value)
        }}
        className={selectClassName}
        aria-label="Select payment terms from Payment Terms Master"
      >
        <option value="">Select from Payment Terms Master...</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={inputClassName}
      />
    </div>
  )
}
