'use client'

import { useCallback, useMemo, useState } from 'react'
import useSWR from 'swr'
import { VITHRAM_COMPANY } from '@/lib/constants/vithram-company'
import type { SalesQuotationData } from './SalesQuotationSheet'
import type { CustomerOption, SalesQuotationExtras, SupplierOption } from './SalesQuotationPartyControls'

const fetcher = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load'))))

/** Approved Vithram supplier values, applied to a quotation. */
export function withApprovedSupplier<T extends SalesQuotationData>(data: T): T {
  return {
    ...data,
    supplier_name: VITHRAM_COMPANY.name,
    supplier_address: VITHRAM_COMPANY.address,
    supplier_gstin: VITHRAM_COMPANY.gstin,
  }
}

/**
 * Wires the Customer Master and Payment Terms Master into the quotation form.
 * Selecting a customer copies its details into the Buyer and Delivery blocks
 * (the user can still edit the copied values afterwards).
 */
export function useSalesQuotationExtras(
  setForm: React.Dispatch<React.SetStateAction<SalesQuotationData>>,
  initialCustomerId = '',
  options: { supplierMaster?: boolean } = {},
): SalesQuotationExtras {
  const supplierMaster = !!options.supplierMaster
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId)
  const [selectedSupplierId, setSelectedSupplierId] = useState('')
  const { data: customerData } = useSWR<{ customers: CustomerOption[] }>('/api/admin/customers', fetcher)
  const { data: termsData } = useSWR<{ paymentTerms: { name: string; status: string }[] }>('/api/payment-terms', fetcher)
  // Only fetched on screens that opt in, so other screens make no extra request.
  const {
    data: supplierData,
    error: supplierError,
    isLoading: suppliersLoading,
  } = useSWR<{ parties: SupplierOption[] }>(supplierMaster ? '/api/admin/supplier-vendors' : null, fetcher, {
    revalidateOnFocus: false,
  })

  const suppliers = useMemo(
    () => (supplierData?.parties ?? []).filter((s) => (s.status ?? 'active') !== 'inactive'),
    [supplierData],
  )

  const customers = useMemo(
    () => (customerData?.customers ?? []).filter((c) => (c.status ?? 'active') !== 'inactive'),
    [customerData],
  )
  const paymentTermOptions = useMemo(
    () => (termsData?.paymentTerms ?? []).filter((t) => t.status === 'active').map((t) => t.name),
    [termsData],
  )

  const onCustomerSelect = useCallback(
    (customerId: string) => {
      setSelectedCustomerId(customerId)
      const customer = customers.find((c) => c.id === customerId)
      if (!customer) return
      setForm((prev) => ({
        ...prev,
        buyer_name: customer.customer_name ?? '',
        buyer_address: customer.billing_address ?? '',
        buyer_contact_person: customer.contact_name ?? '',
        buyer_contact_no: customer.contact_mobile ?? '',
        buyer_email: customer.contact_email ?? '',
        buyer_gstin: customer.gstin ?? '',
        delivery_name: customer.customer_name ?? '',
        delivery_address: customer.shipping_address ?? '',
        delivery_gstin: customer.gstin ?? '',
      }))
    },
    [customers, setForm],
  )

  // Picking a master party copies the fields the master holds (it has no
  // address, so that is cleared for the user to type). Choosing the empty
  // option restores the approved Vithram supplier details.
  const onSupplierSelect = useCallback(
    (supplierId: string) => {
      setSelectedSupplierId(supplierId)
      const supplier = suppliers.find((s) => s.id === supplierId)
      if (!supplier) {
        setForm((prev) =>
          withApprovedSupplier({
            ...prev,
            supplier_contact_person: '',
            supplier_contact_no: '',
            supplier_email: '',
          }),
        )
        return
      }
      setForm((prev) => ({
        ...prev,
        supplier_name: supplier.name ?? '',
        supplier_address: '',
        supplier_gstin: supplier.gstin ?? '',
        supplier_contact_person: supplier.contact_person ?? '',
        supplier_contact_no: supplier.phone ?? '',
        supplier_email: supplier.email ?? '',
      }))
    },
    [suppliers, setForm],
  )

  const base = { customers, selectedCustomerId, onCustomerSelect, paymentTermOptions }
  if (!supplierMaster) return { ...base, lockSupplier: true }
  return {
    ...base,
    // Default Vithram details stay locked; a master supplier can be tweaked.
    lockSupplier: selectedSupplierId === '',
    suppliers,
    selectedSupplierId,
    onSupplierSelect,
    suppliersLoading,
    suppliersError: !!supplierError,
  }
}
