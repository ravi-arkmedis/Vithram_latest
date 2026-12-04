'use client'

import React, { useEffect, useState, useCallback } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Plus, Trash2, X, AlertCircle, Loader2, RefreshCw,
  Pencil, Package, Settings2, Contact2, BadgeCheck,
  ShieldAlert, Ban, Power, Truck, Handshake,
} from 'lucide-react'
import { PaymentTermsMasterCard } from '@/components/screens/PaymentTermsMasterCard'
import { SupplierAddressManager } from '@/components/screens/SupplierAddressManager'

// ─── Types ────────────────────────────────────────────────────────────────────

interface ProductMaster {
  id: string
  product_code: string
  product_name: string
  bom_saved: boolean
  product_family: string | null
  revision: string | null
  uom: string
  status: string
  product_description?: string | null
  hsn_code?: string | null
  cgst_rate?: number | string | null
  sgst_rate?: number | string | null
  igst_rate?: number | string | null
}

interface CustomizedProductMaster {
  id: string
  customized_item_id: string
  description: string | null
  source_product_code: string | null
  source_product_name: string | null
  bom_saved: boolean
}

interface CustomerMaster {
  id: string
  customer_code: string
  customer_name: string
  gstin: string | null
  gstin_verified: boolean
  billing_address: string | null
  shipping_address: string | null
  contact_name: string | null
  contact_email: string | null
  contact_mobile: string | null
  payment_terms: string | null
  status: string
}

interface SupplierVendorMaster {
  id: string
  party_type: 'supplier' | 'vendor'
  code: string
  name: string
  gstin: string | null
  contact_person: string | null
  phone: string | null
  email: string | null
  payment_terms: string | null
  approval_status: string
  raw_material_name: string | null
  product_name: string | null
  supplier_type?: string | null
  address?: string | null
  status: string
}

interface LogisticsProviderMaster {
  id: string
  code: string
  name: string
  mode_of_operation: string | null
  contact_person: string | null
  phone: string | null
  email: string | null
  payment_type: string | null
  status: string
}

interface OperationMaster {
  id: string
  operation_code: string
  operation_name: string
  category: string | null
  description: string | null
  std_time_hrs: number | null
  status: string
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function LoadingRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-6 text-center text-sm text-slate-500">
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading...
        </span>
      </td>
    </tr>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function MasterDataScreen() {
  // ── Product Master state
  const [products, setProducts] = useState<ProductMaster[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [productsError, setProductsError] = useState<string | null>(null)
  const [showAddProductModal, setShowAddProductModal] = useState(false)
  const [editingProduct, setEditingProduct] = useState<ProductMaster | null>(null)
  const emptyProductForm = { product_code: '', product_name: '', product_family: '', revision: '', uom: 'Nos', status: 'active', product_description: '', hsn_code: '', cgst_rate: '', sgst_rate: '', igst_rate: '' }
  const [productForm, setProductForm] = useState(emptyProductForm)
  const [productActionLoading, setProductActionLoading] = useState(false)
  const [productActionError, setProductActionError] = useState<string | null>(null)

  // ── Read-only Customized Product Master state (created by saved OCs)
  const [customizedProducts, setCustomizedProducts] = useState<CustomizedProductMaster[]>([])
  const [customizedLoading, setCustomizedLoading] = useState(true)
  const [customizedError, setCustomizedError] = useState<string | null>(null)
  const [customizedQuery, setCustomizedQuery] = useState('')

  const fetchCustomizedProducts = useCallback(async () => {
    setCustomizedLoading(true)
    setCustomizedError(null)
    try {
      const res = await fetch('/api/orders/customized-master', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) {
        setCustomizedError(json.error || 'Could not load customized products.')
        return
      }
      setCustomizedProducts(json.products ?? [])
    } catch {
      setCustomizedError('Could not load customized products.')
    } finally {
      setCustomizedLoading(false)
    }
  }, [])

  // ── Customer Master state
  const [customers, setCustomers] = useState<CustomerMaster[]>([])
  const [customersLoading, setCustomersLoading] = useState(true)
  const [customersError, setCustomersError] = useState<string | null>(null)
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<CustomerMaster | null>(null)
  const emptyCustomerForm = {
    customer_code: '', customer_name: '', gstin: '',
    billing_address: '', shipping_address: '',
    contact_name: '', contact_email: '', contact_mobile: '',
    payment_terms: '', status: 'active',
  }
  const [customerForm, setCustomerForm] = useState(emptyCustomerForm)
  const [customerActionLoading, setCustomerActionLoading] = useState(false)
  const [customerActionError, setCustomerActionError] = useState<string | null>(null)
  const [sameAsBilling, setSameAsBilling] = useState(false)

  // ── GST verification state
  const [gstinVerifying, setGstinVerifying] = useState(false)
  const [gstinVerified, setGstinVerified] = useState(false)
  const [gstinMessage, setGstinMessage] = useState<string | null>(null)

  // ── Supplier / Vendor Master state
  const [parties, setParties] = useState<SupplierVendorMaster[]>([])
  const [partiesLoading, setPartiesLoading] = useState(true)
  const [partiesError, setPartiesError] = useState<string | null>(null)
  const [showAddPartyModal, setShowAddPartyModal] = useState(false)
  const [editingParty, setEditingParty] = useState<SupplierVendorMaster | null>(null)
  const emptyPartyForm = {
    party_type: 'supplier' as 'supplier' | 'vendor',
    code: '', name: '', gstin: '',
    contact_person: '', phone: '', email: '',
    payment_terms: '', approval_status: 'pending',
    raw_material_name: '', product_name: '',
    supplier_type: '',
    address: '',
    status: 'active',
  }
  const [partyForm, setPartyForm] = useState(emptyPartyForm)
  const [partyActionLoading, setPartyActionLoading] = useState(false)
  const [partyActionError, setPartyActionError] = useState<string | null>(null)

  // ── Logistics Provider Master state
  const [logisticsProviders, setLogisticsProviders] = useState<LogisticsProviderMaster[]>([])
  const [logisticsLoading, setLogisticsLoading] = useState(true)
  const [logisticsError, setLogisticsError] = useState<string | null>(null)
  const [showAddLogisticsModal, setShowAddLogisticsModal] = useState(false)
  const [editingLogistics, setEditingLogistics] = useState<LogisticsProviderMaster | null>(null)
  const emptyLogisticsForm = {
    code: '', name: '', mode_of_operation: '',
    contact_person: '', phone: '', email: '',
    payment_type: '', status: 'active',
  }
  const [logisticsForm, setLogisticsForm] = useState(emptyLogisticsForm)
  const [logisticsActionLoading, setLogisticsActionLoading] = useState(false)
  const [logisticsActionError, setLogisticsActionError] = useState<string | null>(null)

  // ── Operations Master state
  const [operations, setOperations] = useState<OperationMaster[]>([])
  const [operationsLoading, setOperationsLoading] = useState(true)
  const [operationsError, setOperationsError] = useState<string | null>(null)
  const [showAddOperationModal, setShowAddOperationModal] = useState(false)
  const [editingOperation, setEditingOperation] = useState<OperationMaster | null>(null)
  const emptyOpForm = { operation_code: '', operation_name: '', category: '', description: '', status: 'active' }
  const [opForm, setOpForm] = useState(emptyOpForm)
  const [opActionLoading, setOpActionLoading] = useState(false)
  const [opActionError, setOpActionError] = useState<string | null>(null)

  // ─── Fetch helpers ─────────────────────────────────────────────────────────

  const fetchOperations = useCallback(async () => {
    setOperationsLoading(true)
    setOperationsError(null)
    try {
      const res = await fetch('/api/admin/operations')
      const json = await res.json()
      if (!res.ok) { setOperationsError(json.error); return }
      setOperations(json.operations)
    } catch {
      setOperationsError('Failed to load operations.')
    } finally {
      setOperationsLoading(false)
    }
  }, [])

  const fetchProducts = useCallback(async () => {
    setProductsLoading(true)
    setProductsError(null)
    try {
      const res = await fetch('/api/admin/products')
      const json = await res.json()
      if (!res.ok) { setProductsError(json.error); return }
      setProducts(json.products)
    } catch {
      setProductsError('Failed to load products.')
    } finally {
      setProductsLoading(false)
    }
  }, [])

  const fetchCustomers = useCallback(async () => {
    setCustomersLoading(true)
    setCustomersError(null)
    try {
      const res = await fetch('/api/admin/customers')
      const json = await res.json()
      if (!res.ok) { setCustomersError(json.error); return }
      setCustomers(json.customers)
    } catch {
      setCustomersError('Failed to load customers.')
    } finally {
      setCustomersLoading(false)
    }
  }, [])

  const fetchParties = useCallback(async () => {
    setPartiesLoading(true)
    setPartiesError(null)
    try {
      const res = await fetch('/api/admin/supplier-vendors')
      const json = await res.json()
      if (!res.ok) { setPartiesError(json.error); return }
      setParties(json.parties)
    } catch {
      setPartiesError('Failed to load suppliers/vendors.')
    } finally {
      setPartiesLoading(false)
    }
  }, [])

  const fetchLogisticsProviders = useCallback(async () => {
    setLogisticsLoading(true)
    setLogisticsError(null)
    try {
      const res = await fetch('/api/admin/logistics-providers')
      const json = await res.json()
      if (!res.ok) { setLogisticsError(json.error); return }
      setLogisticsProviders(json.providers)
    } catch {
      setLogisticsError('Failed to load logistics providers.')
    } finally {
      setLogisticsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchProducts()
    fetchOperations()
    fetchCustomers()
    fetchParties()
    fetchLogisticsProviders()
  }, [
    fetchProducts, fetchOperations, fetchCustomers, fetchParties, fetchLogisticsProviders,
  ])

  // ─── Operations Master actions ─────────────────────────────────────────────

  const handleOpenAddOperation = () => {
    setOpForm(emptyOpForm)
    setOpActionError(null)
    setEditingOperation(null)
    setShowAddOperationModal(true)
  }

  const handleOpenEditOperation = (op: OperationMaster) => {
    setOpForm({
      operation_code: op.operation_code,
      operation_name: op.operation_name,
      category: op.category ?? '',
      description: op.description ?? '',
      status: op.status,
    })
    setOpActionError(null)
    setEditingOperation(op)
    setShowAddOperationModal(true)
  }

  const handleSaveOperation = async () => {
    setOpActionError(null)
    if (!opForm.operation_code.trim() || !opForm.operation_name.trim()) {
      setOpActionError('Operation Code and Operation Name are required.')
      return
    }
    setOpActionLoading(true)
    try {
      const method = editingOperation ? 'PATCH' : 'POST'
      const body = editingOperation ? { id: editingOperation.id, ...opForm } : opForm
      const res = await fetch('/api/admin/operations', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) { setOpActionError(json.error); return }
      setShowAddOperationModal(false)
      setEditingOperation(null)
      setOpForm(emptyOpForm)
      await fetchOperations()
    } catch {
      setOpActionError('Failed to save operation.')
    } finally {
      setOpActionLoading(false)
    }
  }

  const handleDeleteOperation = async (id: string) => {
    if (!confirm('Delete this operation? It will no longer be offered for new selections. Existing saved routes and Work Orders keep their recorded operation.')) return
    const res = await fetch(`/api/admin/operations?id=${id}`, { method: 'DELETE' })
    if (res.ok) await fetchOperations()
    else {
      const json = await res.json()
      alert(json.error ?? 'Failed to delete operation.')
    }
  }

  // ─── Product Master actions ────────────────────────────────────────────────

  const handleOpenAddProduct = () => {
    setProductForm(emptyProductForm)
    setProductActionError(null)
    setEditingProduct(null)
    setShowAddProductModal(true)
  }

  const handleOpenEditProduct = (product: ProductMaster) => {
    setProductForm({
      product_code: product.product_code,
      product_name: product.product_name,
      product_family: product.product_family ?? '',
      revision: product.revision ?? '',
      uom: product.uom,
      status: product.status,
      product_description: product.product_description ?? '',
      hsn_code: product.hsn_code ?? '',
      cgst_rate: product.cgst_rate != null ? String(product.cgst_rate) : '',
      sgst_rate: product.sgst_rate != null ? String(product.sgst_rate) : '',
      igst_rate: product.igst_rate != null ? String(product.igst_rate) : '',
    })
    setProductActionError(null)
    setEditingProduct(product)
    setShowAddProductModal(true)
  }

  const handleSaveProduct = async () => {
    setProductActionError(null)
    if (!productForm.product_code.trim() || !productForm.product_name.trim()) {
      setProductActionError('Product Code and Product Name are required.')
      return
    }
    setProductActionLoading(true)
    try {
      const method = editingProduct ? 'PATCH' : 'POST'
      const body = editingProduct
        ? { id: editingProduct.id, ...productForm }
        : productForm
      const res = await fetch('/api/admin/products', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) { setProductActionError(json.error); return }
      setShowAddProductModal(false)
      setEditingProduct(null)
      setProductForm(emptyProductForm)
      await fetchProducts()
    } catch {
      setProductActionError('Failed to save product.')
    } finally {
      setProductActionLoading(false)
    }
  }

  const handleDeleteProduct = async (id: string) => {
    if (!confirm('Delete this product? This cannot be undone.')) return
    const res = await fetch(`/api/admin/products?id=${id}`, { method: 'DELETE' })
    if (res.ok) await fetchProducts()
    else {
      const json = await res.json()
      alert(json.error ?? 'Failed to delete product.')
    }
  }

  // ─── Customer Master actions ────────────────────────────────────────────────

  const resetGstinState = (initialGstin?: string | null, alreadyVerified?: boolean) => {
    setGstinMessage(null)
    setGstinVerifying(false)
    setGstinVerified(Boolean(initialGstin?.trim()) && Boolean(alreadyVerified))
  }

  const handleOpenAddCustomer = () => {
    setCustomerForm(emptyCustomerForm)
    setCustomerActionError(null)
    setEditingCustomer(null)
    setSameAsBilling(false)
    resetGstinState()
    setShowAddCustomerModal(true)
  }

  const handleOpenEditCustomer = (customer: CustomerMaster) => {
    setCustomerForm({
      customer_code: customer.customer_code,
      customer_name: customer.customer_name,
      gstin: customer.gstin ?? '',
      billing_address: customer.billing_address ?? '',
      shipping_address: customer.shipping_address ?? '',
      contact_name: customer.contact_name ?? '',
      contact_email: customer.contact_email ?? '',
      contact_mobile: customer.contact_mobile ?? '',
      payment_terms: customer.payment_terms ?? '',
      status: customer.status,
    })
    setCustomerActionError(null)
    setEditingCustomer(customer)
    setSameAsBilling(false)
    resetGstinState(customer.gstin, customer.gstin_verified)
    setShowAddCustomerModal(true)
  }

  // Any edit to the GSTIN field invalidates a previous verification —
  // it must be re-verified before the record can be saved with it.
  const handleGstinChange = (value: string) => {
    setCustomerForm(p => ({ ...p, gstin: value }))
    setGstinVerified(false)
    setGstinMessage(null)
  }

  const handleVerifyGstin = async () => {
    setGstinMessage(null)
    if (!customerForm.gstin.trim()) {
      setGstinMessage('Enter a GSTIN to verify.')
      return
    }
    setGstinVerifying(true)
    try {
      const res = await fetch('/api/admin/verify-gstin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gstin: customerForm.gstin }),
      })
      const json = await res.json()
      setGstinVerified(Boolean(json.valid))
      setGstinMessage(json.message ?? (json.valid ? 'GSTIN is valid.' : 'GSTIN is invalid.'))
    } catch {
      setGstinVerified(false)
      setGstinMessage('Failed to verify GSTIN. Please try again.')
    } finally {
      setGstinVerifying(false)
    }
  }

  const handleToggleSameAsBilling = (checked: boolean) => {
    setSameAsBilling(checked)
    if (checked) {
      setCustomerForm(p => ({ ...p, shipping_address: p.billing_address }))
    }
  }

  const handleSaveCustomer = async () => {
    setCustomerActionError(null)
    if (!customerForm.customer_code.trim() || !customerForm.customer_name.trim() || !customerForm.gstin.trim()) {
      setCustomerActionError('Customer Code, GST and Customer Name are required.')
      return
    }
    // GSTIN is optional — but if entered, it must be verified first.
    if (customerForm.gstin.trim() && !gstinVerified) {
      setCustomerActionError('Please verify the GSTIN before saving, or clear it.')
      return
    }
    setCustomerActionLoading(true)
    try {
      const method = editingCustomer ? 'PATCH' : 'POST'
      const body = editingCustomer ? { id: editingCustomer.id, ...customerForm } : customerForm
      const res = await fetch('/api/admin/customers', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) { setCustomerActionError(json.error); return }
      setShowAddCustomerModal(false)
      setEditingCustomer(null)
      setCustomerForm(emptyCustomerForm)
      await fetchCustomers()
    } catch {
      setCustomerActionError('Failed to save customer.')
    } finally {
      setCustomerActionLoading(false)
    }
  }

  const handleToggleCustomerStatus = async (customer: CustomerMaster) => {
    const nextStatus = customer.status === 'active' ? 'inactive' : 'active'
    const verb = nextStatus === 'inactive' ? 'deactivate' : 'reactivate'
    if (!confirm(`${verb === 'deactivate' ? 'Deactivate' : 'Reactivate'} customer "${customer.customer_name}"?`)) return
    setCustomers(prev => prev.map(c => c.id === customer.id ? { ...c, status: nextStatus } : c))
    try {
      const res = await fetch('/api/admin/customers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: customer.id, statusOnly: true, status: nextStatus }),
      })
      if (!res.ok) {
        // Revert optimistic update on failure
        setCustomers(prev => prev.map(c => c.id === customer.id ? { ...c, status: customer.status } : c))
        const json = await res.json()
        alert(json.error ?? `Failed to ${verb} customer.`)
      }
    } catch {
      setCustomers(prev => prev.map(c => c.id === customer.id ? { ...c, status: customer.status } : c))
      alert(`Failed to ${verb} customer.`)
    }
  }

  // ─── Supplier / Vendor Master actions ───────────────────────────────────────

  const handleOpenAddParty = () => {
    setPartyForm(emptyPartyForm)
    setPartyActionError(null)
    setEditingParty(null)
    setShowAddPartyModal(true)
  }

  const handleOpenEditParty = (party: SupplierVendorMaster) => {
    setPartyForm({
      party_type: party.party_type,
      code: party.code,
      name: party.name,
      gstin: party.gstin ?? '',
      contact_person: party.contact_person ?? '',
      phone: party.phone ?? '',
      email: party.email ?? '',
      payment_terms: party.payment_terms ?? '',
      approval_status: party.approval_status,
      raw_material_name: party.raw_material_name ?? '',
      product_name: party.product_name ?? '',
      supplier_type: party.supplier_type ?? '',
      address: party.address ?? '',
      status: party.status,
    })
    setPartyActionError(null)
    setEditingParty(party)
    setShowAddPartyModal(true)
  }

  const handleSaveParty = async () => {
    setPartyActionError(null)
    if (!partyForm.code.trim() || !partyForm.name.trim()) {
      setPartyActionError('Code and Name are required.')
      return
    }
    setPartyActionLoading(true)
    try {
      const method = editingParty ? 'PATCH' : 'POST'
      const body = editingParty ? { id: editingParty.id, ...partyForm } : partyForm
      const res = await fetch('/api/admin/supplier-vendors', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) { setPartyActionError(json.error); return }
      setShowAddPartyModal(false)
      setEditingParty(null)
      setPartyForm(emptyPartyForm)
      await fetchParties()
    } catch {
      setPartyActionError('Failed to save record.')
    } finally {
      setPartyActionLoading(false)
    }
  }

  const handleTogglePartyStatus = async (party: SupplierVendorMaster) => {
    const nextStatus = party.status === 'active' ? 'inactive' : 'active'
    const verb = nextStatus === 'inactive' ? 'Deactivate' : 'Reactivate'
    if (!confirm(`${verb} "${party.name}"?`)) return
    setParties(prev => prev.map(p => p.id === party.id ? { ...p, status: nextStatus } : p))
    try {
      const res = await fetch('/api/admin/supplier-vendors', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: party.id, statusOnly: true, status: nextStatus }),
      })
      if (!res.ok) {
        setParties(prev => prev.map(p => p.id === party.id ? { ...p, status: party.status } : p))
        const json = await res.json()
        alert(json.error ?? `Failed to ${verb.toLowerCase()}.`)
      }
    } catch {
      setParties(prev => prev.map(p => p.id === party.id ? { ...p, status: party.status } : p))
      alert(`Failed to ${verb.toLowerCase()}.`)
    }
  }

  // ─── Logistics Provider Master actions ──────────────────────────────────────

  const handleOpenAddLogistics = () => {
    setLogisticsForm(emptyLogisticsForm)
    setLogisticsActionError(null)
    setEditingLogistics(null)
    setShowAddLogisticsModal(true)
  }

  const handleOpenEditLogistics = (provider: LogisticsProviderMaster) => {
    setLogisticsForm({
      code: provider.code,
      name: provider.name,
      mode_of_operation: provider.mode_of_operation ?? '',
      contact_person: provider.contact_person ?? '',
      phone: provider.phone ?? '',
      email: provider.email ?? '',
      payment_type: provider.payment_type ?? '',
      status: provider.status,
    })
    setLogisticsActionError(null)
    setEditingLogistics(provider)
    setShowAddLogisticsModal(true)
  }

  const handleSaveLogistics = async () => {
    setLogisticsActionError(null)
    if (!logisticsForm.code.trim() || !logisticsForm.name.trim()) {
      setLogisticsActionError('Code and Name are required.')
      return
    }
    setLogisticsActionLoading(true)
    try {
      const method = editingLogistics ? 'PATCH' : 'POST'
      const body = editingLogistics ? { id: editingLogistics.id, ...logisticsForm } : logisticsForm
      const res = await fetch('/api/admin/logistics-providers', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) { setLogisticsActionError(json.error); return }
      setShowAddLogisticsModal(false)
      setEditingLogistics(null)
      setLogisticsForm(emptyLogisticsForm)
      await fetchLogisticsProviders()
    } catch {
      setLogisticsActionError('Failed to save record.')
    } finally {
      setLogisticsActionLoading(false)
    }
  }

  const handleToggleLogisticsStatus = async (provider: LogisticsProviderMaster) => {
    const nextStatus = provider.status === 'active' ? 'inactive' : 'active'
    const verb = nextStatus === 'inactive' ? 'Deactivate' : 'Reactivate'
    if (!confirm(`${verb} "${provider.name}"?`)) return
    setLogisticsProviders(prev => prev.map(p => p.id === provider.id ? { ...p, status: nextStatus } : p))
    try {
      const res = await fetch('/api/admin/logistics-providers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: provider.id, statusOnly: true, status: nextStatus }),
      })
      if (!res.ok) {
        setLogisticsProviders(prev => prev.map(p => p.id === provider.id ? { ...p, status: provider.status } : p))
        const json = await res.json()
        alert(json.error ?? `Failed to ${verb.toLowerCase()}.`)
      }
    } catch {
      setLogisticsProviders(prev => prev.map(p => p.id === provider.id ? { ...p, status: provider.status } : p))
      alert(`Failed to ${verb.toLowerCase()}.`)
    }
  }

  useEffect(() => { fetchCustomizedProducts() }, [fetchCustomizedProducts])

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-slate-900 mb-2">Master Data</h1>
          <p className="text-slate-600">Manage products, customers, payment terms, suppliers and vendors, logistics providers, and operations</p>
        </div>

        {/* ── Product Master ── */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <Package className="w-6 h-6 text-orange-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Product Master</h2>
                <p className="text-sm text-slate-600 mt-0.5">Manage the product catalogue used across orders.</p>
              </div>
              <span className="bg-orange-100 text-orange-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{products.length}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={fetchProducts} className="p-2 text-slate-400 hover:text-slate-600" title="Refresh">
                <RefreshCw className="w-4 h-4" />
              </button>
              <Button onClick={handleOpenAddProduct} className="bg-orange-600 hover:bg-orange-700 gap-2">
                <Plus className="w-4 h-4" /> Add Product
              </Button>
            </div>
          </div>

          {productsError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" /> {productsError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-slate-700 w-10">SL</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Product Code</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Product Name</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Product Family</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Revision</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">BOM</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">UOM</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">HSN Code</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {productsLoading ? (
                  <LoadingRow cols={10} />
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500 italic">
                      No products added yet. Click &quot;Add Product&quot; to get started.
                    </td>
                  </tr>
                ) : (
                  products.map((product, index) => (
                    <tr key={product.id} className="border-b hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-500 text-xs font-medium">{index + 1}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 text-xs">{product.product_code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{product.product_name}</td>
                      <td className="px-4 py-3 text-slate-600">{product.product_family ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{product.revision ?? '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ${product.bom_saved ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                          {product.bom_saved ? 'BOM saved' : 'BOM not yet created'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{product.uom}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{product.hsn_code ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-1 rounded ${product.status === 'active'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-slate-100 text-slate-500'
                          }`}>
                          {product.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleOpenEditProduct(product)}
                            className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50 transition-colors"
                            title="Edit product"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(product.id)}
                            className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"
                            title="Delete product"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── Customized Product Master (read-only, OC-created reusable identities) ── */}
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <Package className="w-6 h-6 text-indigo-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Customized Product Master</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Reusable configurations created from Customer Orders. BOM status is shown automatically.
                </p>
              </div>
              <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2.5 py-0.5 rounded-full">
                {customizedProducts.length}
              </span>
            </div>
            <button onClick={fetchCustomizedProducts} disabled={customizedLoading}
              className="p-2 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              title="Refresh customized products and BOM status" aria-label="Refresh customized products">
              <RefreshCw className={`w-4 h-4 ${customizedLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {customizedError && (
            <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
              {customizedError}
            </div>
          )}
          <div className="mb-4">
            <input type="search" value={customizedQuery} onChange={e => setCustomizedQuery(e.target.value)}
              aria-label="Search customized products"
              placeholder="Search Customized Item ID, description or source product"
              className="w-full sm:max-w-lg rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Customized Item ID</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Reusable Description</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Source Standard Product</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">BOM</th>
                </tr>
              </thead>
              <tbody>
                {customizedLoading ? <LoadingRow cols={4} /> :
                  customizedProducts.filter(p =>
                    [p.customized_item_id, p.description, p.source_product_code, p.source_product_name]
                      .some(x => (x ?? '').toLowerCase().includes(customizedQuery.trim().toLowerCase()))
                  ).length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      {customizedProducts.length === 0
                        ? 'No customized products yet. Save a customized Product line in a Customer Order to create one.'
                        : 'No customized products match the search.'}
                    </td></tr>
                  ) : customizedProducts.filter(p =>
                    [p.customized_item_id, p.description, p.source_product_code, p.source_product_name]
                      .some(x => (x ?? '').toLowerCase().includes(customizedQuery.trim().toLowerCase()))
                  ).map(p => (
                    <tr key={p.id} className="border-b hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900">{p.customized_item_id}</td>
                      <td className="px-4 py-3 text-slate-700 max-w-sm break-words">{p.description || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {p.source_product_name || p.source_product_code || '—'}
                        {p.source_product_name && p.source_product_code && (
                          <span className="block text-xs text-slate-500 font-mono">{p.source_product_code}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block rounded px-2 py-1 text-xs font-semibold ${p.bom_saved
                          ? 'bg-green-100 text-green-700' : 'bg-amber-50 text-amber-800'}`}>
                          {p.bom_saved ? 'BOM saved' : 'BOM not yet created'}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500 mt-3">
            Create/select configurations in Customer Orders; create customized BOMs from the source standard BOM in BOM Master.
            This list does not change orders or BOMs.
          </p>
        </Card>

        {/* ── Customer Master ── */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <Contact2 className="w-6 h-6 text-teal-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Customer Master</h2>
                <p className="text-sm text-slate-600 mt-0.5">Manage customer accounts, GSTIN, addresses, contacts, and payment terms.</p>
              </div>
              <span className="bg-teal-100 text-teal-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{customers.length}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={fetchCustomers} className="p-2 text-slate-400 hover:text-slate-600" title="Refresh">
                <RefreshCw className="w-4 h-4" />
              </button>
              <Button onClick={handleOpenAddCustomer} className="bg-teal-600 hover:bg-teal-700 gap-2">
                <Plus className="w-4 h-4" /> Add Customer
              </Button>
            </div>
          </div>

          {customersError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" /> {customersError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-slate-700 w-10">SL</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Customer Code</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Customer Name</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">GSTIN</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Contact</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Payment Terms</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customersLoading ? (
                  <LoadingRow cols={8} />
                ) : customers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500 italic">
                      No customers added yet. Click &quot;Add Customer&quot; to get started.
                    </td>
                  </tr>
                ) : (
                  customers.map((customer, index) => (
                    <tr key={customer.id} className="border-b hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-500 text-xs font-medium">{index + 1}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 text-xs">{customer.customer_code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{customer.customer_name}</td>
                      <td className="px-4 py-3">
                        {customer.gstin ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs text-slate-600">{customer.gstin}</span>
                            {customer.gstin_verified ? (
                              <span title="GSTIN verified" className="inline-flex">
                                <BadgeCheck className="w-4 h-4 text-green-600" />
                              </span>
                            ) : (
                              <span title="GSTIN not verified" className="inline-flex">
                                <ShieldAlert className="w-4 h-4 text-amber-500" />
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Not provided</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {customer.contact_name || customer.contact_mobile ? (
                          <div>
                            <div className="text-slate-900 text-xs font-medium">{customer.contact_name ?? '—'}</div>
                            <div className="text-slate-500 text-xs">{customer.contact_mobile ?? customer.contact_email ?? ''}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{customer.payment_terms ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-1 rounded ${customer.status === 'active'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-slate-100 text-slate-500'
                          }`}>
                          {customer.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleOpenEditCustomer(customer)}
                            className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50 transition-colors"
                            title="Edit customer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleCustomerStatus(customer)}
                            className={`p-1 rounded transition-colors ${customer.status === 'active'
                              ? 'text-red-500 hover:text-red-700 hover:bg-red-50'
                              : 'text-green-600 hover:text-green-700 hover:bg-green-50'
                              }`}
                            title={customer.status === 'active' ? 'Deactivate customer' : 'Reactivate customer'}
                          >
                            {customer.status === 'active' ? <Ban className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── Payment Terms Master ── */}
        <PaymentTermsMasterCard />

        {/* ── Supplier / Vendor Master ── */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <Handshake className="w-6 h-6 text-amber-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Supplier / Vendor Master</h2>
                <p className="text-sm text-slate-600 mt-0.5">Manage suppliers (raw materials) and vendors (products), contacts, and approval status.</p>
              </div>
              <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{parties.length}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={fetchParties} className="p-2 text-slate-400 hover:text-slate-600" title="Refresh">
                <RefreshCw className="w-4 h-4" />
              </button>
              <Button onClick={handleOpenAddParty} className="bg-amber-600 hover:bg-amber-700 gap-2">
                <Plus className="w-4 h-4" /> Add Supplier / Vendor
              </Button>
            </div>
          </div>

          {partiesError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" /> {partiesError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-slate-700 w-10">SL</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Type</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Code</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Name</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">GST</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Contact</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Item Supplied / Made</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Approval</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {partiesLoading ? (
                  <LoadingRow cols={10} />
                ) : parties.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500 italic">
                      No suppliers or vendors added yet. Click &quot;Add Supplier / Vendor&quot; to get started.
                    </td>
                  </tr>
                ) : (
                  parties.map((party, index) => (
                    <tr key={party.id} className="border-b hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-500 text-xs font-medium">{index + 1}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-1 rounded capitalize ${party.party_type === 'supplier' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                          }`}>
                          {party.party_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 text-xs">{party.code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{party.name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{party.gstin ?? '—'}</td>
                      <td className="px-4 py-3">
                        {party.contact_person || party.phone ? (
                          <div>
                            <div className="text-slate-900 text-xs font-medium">{party.contact_person ?? '—'}</div>
                            <div className="text-slate-500 text-xs">{party.phone ?? party.email ?? ''}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {party.party_type === 'supplier' ? (party.raw_material_name ?? '—') : (party.product_name ?? '—')}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-1 rounded capitalize ${party.approval_status === 'approved'
                          ? 'bg-green-100 text-green-700'
                          : party.approval_status === 'rejected'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-yellow-100 text-yellow-700'
                          }`}>
                          {party.approval_status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-1 rounded ${party.status === 'active'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-slate-100 text-slate-500'
                          }`}>
                          {party.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleOpenEditParty(party)}
                            className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50 transition-colors"
                            title="Edit"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleTogglePartyStatus(party)}
                            className={`p-1 rounded transition-colors ${party.status === 'active'
                              ? 'text-red-500 hover:text-red-700 hover:bg-red-50'
                              : 'text-green-600 hover:text-green-700 hover:bg-green-50'
                              }`}
                            title={party.status === 'active' ? 'Deactivate' : 'Reactivate'}
                          >
                            {party.status === 'active' ? <Ban className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── Logistics Provider Master ── */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <Truck className="w-6 h-6 text-cyan-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Logistics Provider Master</h2>
                <p className="text-sm text-slate-600 mt-0.5">Manage transporters and logistics partners, mode of operation, and payment type.</p>
              </div>
              <span className="bg-cyan-100 text-cyan-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{logisticsProviders.length}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={fetchLogisticsProviders} className="p-2 text-slate-400 hover:text-slate-600" title="Refresh">
                <RefreshCw className="w-4 h-4" />
              </button>
              <Button onClick={handleOpenAddLogistics} className="bg-cyan-600 hover:bg-cyan-700 gap-2">
                <Plus className="w-4 h-4" /> Add Logistics Provider
              </Button>
            </div>
          </div>

          {logisticsError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" /> {logisticsError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-slate-700 w-10">SL</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Code</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Name</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Mode of Operation</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Contact</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Payment Type</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {logisticsLoading ? (
                  <LoadingRow cols={8} />
                ) : logisticsProviders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500 italic">
                      No logistics providers added yet. Click &quot;Add Logistics Provider&quot; to get started.
                    </td>
                  </tr>
                ) : (
                  logisticsProviders.map((provider, index) => (
                    <tr key={provider.id} className="border-b hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-500 text-xs font-medium">{index + 1}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 text-xs">{provider.code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{provider.name}</td>
                      <td className="px-4 py-3 text-slate-600">{provider.mode_of_operation ?? '—'}</td>
                      <td className="px-4 py-3">
                        {provider.contact_person || provider.phone ? (
                          <div>
                            <div className="text-slate-900 text-xs font-medium">{provider.contact_person ?? '—'}</div>
                            <div className="text-slate-500 text-xs">{provider.phone ?? provider.email ?? ''}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{provider.payment_type ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-1 rounded ${provider.status === 'active'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-slate-100 text-slate-500'
                          }`}>
                          {provider.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleOpenEditLogistics(provider)}
                            className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50 transition-colors"
                            title="Edit"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleLogisticsStatus(provider)}
                            className={`p-1 rounded transition-colors ${provider.status === 'active'
                              ? 'text-red-500 hover:text-red-700 hover:bg-red-50'
                              : 'text-green-600 hover:text-green-700 hover:bg-green-50'
                              }`}
                            title={provider.status === 'active' ? 'Deactivate' : 'Reactivate'}
                          >
                            {provider.status === 'active' ? <Ban className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── Operations Master ── */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <Settings2 className="w-6 h-6 text-violet-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Operations Master</h2>
                <p className="text-sm text-slate-600 mt-0.5">Manage manufacturing operations used in Work Centre mapping.</p>
              </div>
              <span className="bg-violet-100 text-violet-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{operations.length}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={fetchOperations} className="p-2 text-slate-400 hover:text-slate-600" title="Refresh">
                <RefreshCw className="w-4 h-4" />
              </button>
              <Button onClick={handleOpenAddOperation} className="bg-violet-600 hover:bg-violet-700 gap-2">
                <Plus className="w-4 h-4" /> Add Operation
              </Button>
            </div>
          </div>

          {operationsError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" /> {operationsError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-slate-700 w-10">SL</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Op. Code</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Operation Name</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Category</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {operationsLoading ? (
                  <LoadingRow cols={6} />
                ) : operations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500 italic">
                      No operations added yet. Click &quot;Add Operation&quot; to get started.
                    </td>
                  </tr>
                ) : (
                  operations.map((op, index) => (
                    <tr key={op.id} className="border-b hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-500 text-xs font-medium">{index + 1}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 text-xs">{op.operation_code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{op.operation_name}</td>
                      <td className="px-4 py-3 text-slate-600">{op.category ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-1 rounded ${op.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                          {op.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => handleOpenEditOperation(op)} className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50 transition-colors" title="Edit">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDeleteOperation(op.id)} className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors" title="Delete">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* ── Add / Edit Operation Modal ── */}
      {showAddOperationModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-lg">
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-slate-900">
                  {editingOperation ? 'Edit Operation' : 'Add New Operation'}
                </h2>
                <button onClick={() => { setShowAddOperationModal(false); setEditingOperation(null); setOpActionError(null) }} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Operation Code *</label>
                  <input
                    type="text"
                    value={opForm.operation_code}
                    onChange={e => setOpForm(p => ({ ...p, operation_code: e.target.value }))}
                    placeholder="e.g. OP-001"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Operation Name *</label>
                  <input
                    type="text"
                    value={opForm.operation_name}
                    onChange={e => setOpForm(p => ({ ...p, operation_name: e.target.value }))}
                    placeholder="Enter operation name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                  <input
                    type="text"
                    value={opForm.category}
                    onChange={e => setOpForm(p => ({ ...p, category: e.target.value }))}
                    placeholder="e.g. Machining, Welding, Assembly"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                  <textarea
                    value={opForm.description}
                    onChange={e => setOpForm(p => ({ ...p, description: e.target.value }))}
                    placeholder="Optional description"
                    rows={2}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm resize-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={opForm.status}
                    onChange={e => setOpForm(p => ({ ...p, status: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                {opActionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{opActionError}</div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button onClick={handleSaveOperation} className="flex-1 bg-violet-600 hover:bg-violet-700" disabled={opActionLoading}>
                    {opActionLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : editingOperation ? 'Save Changes' : 'Add Operation'}
                  </Button>
                  <Button onClick={() => { setShowAddOperationModal(false); setEditingOperation(null); setOpActionError(null) }} variant="outline" className="flex-1">Cancel</Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Add / Edit Product Modal ── */}
      {showAddProductModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-lg">
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-slate-900">
                  {editingProduct ? 'Edit Product' : 'Add New Product'}
                </h2>
                <button
                  onClick={() => { setShowAddProductModal(false); setEditingProduct(null); setProductActionError(null) }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Product Code *</label>
                    <input
                      type="text"
                      value={productForm.product_code}
                      onChange={e => setProductForm(p => ({ ...p, product_code: e.target.value }))}
                      placeholder="e.g. PRD-001"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">UOM *</label>
                    <input
                      type="text"
                      value={productForm.uom}
                      onChange={e => setProductForm(p => ({ ...p, uom: e.target.value }))}
                      placeholder="e.g. Nos, Kg, Ltr"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Product Name *</label>
                  <input
                    type="text"
                    value={productForm.product_name}
                    onChange={e => setProductForm(p => ({ ...p, product_name: e.target.value }))}
                    placeholder="Enter product name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Product Family</label>
                    <input
                      type="text"
                      value={productForm.product_family}
                      onChange={e => setProductForm(p => ({ ...p, product_family: e.target.value }))}
                      placeholder="e.g. Pumps, Valves"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Revision</label>
                    <input
                      type="text"
                      value={productForm.revision}
                      onChange={e => setProductForm(p => ({ ...p, revision: e.target.value }))}
                      placeholder="e.g. Rev-A"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">HSN Code</label>
                    <input
                      type="text"
                      value={productForm.hsn_code}
                      onChange={e => setProductForm(p => ({ ...p, hsn_code: e.target.value }))}
                      placeholder="e.g. 8481"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                    <select
                      value={productForm.status}
                      onChange={e => setProductForm(p => ({ ...p, status: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Default CGST (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={productForm.cgst_rate}
                      onChange={e => setProductForm(p => ({ ...p, cgst_rate: e.target.value }))}
                      placeholder="e.g. 9"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Default SGST (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={productForm.sgst_rate}
                      onChange={e => setProductForm(p => ({ ...p, sgst_rate: e.target.value }))}
                      placeholder="e.g. 9"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Default IGST (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={productForm.igst_rate}
                      onChange={e => setProductForm(p => ({ ...p, igst_rate: e.target.value }))}
                      placeholder="e.g. 18"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Product Description</label>
                  <textarea
                    value={productForm.product_description}
                    onChange={e => setProductForm(p => ({ ...p, product_description: e.target.value }))}
                    placeholder="Optional description of the product"
                    rows={2}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent text-sm resize-none"
                  />
                </div>
                {productActionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
                    {productActionError}
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={handleSaveProduct}
                    className="flex-1 bg-orange-600 hover:bg-orange-700"
                    disabled={productActionLoading}
                  >
                    {productActionLoading
                      ? <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      : editingProduct ? 'Save Changes' : 'Add Product'
                    }
                  </Button>
                  <Button
                    onClick={() => { setShowAddProductModal(false); setEditingProduct(null); setProductActionError(null) }}
                    variant="outline"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Add / Edit Customer Modal ── */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <Card className="w-full max-w-2xl my-8">
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-slate-900">
                  {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
                </h2>
                <button
                  onClick={() => { setShowAddCustomerModal(false); setEditingCustomer(null); setCustomerActionError(null) }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Customer Code *</label>
                    <input
                      type="text"
                      value={customerForm.customer_code}
                      onChange={e => setCustomerForm(p => ({ ...p, customer_code: e.target.value }))}
                      placeholder="e.g. CUST-001"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                    <select
                      value={customerForm.status}
                      onChange={e => setCustomerForm(p => ({ ...p, status: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    value={customerForm.customer_name}
                    onChange={e => setCustomerForm(p => ({ ...p, customer_name: e.target.value }))}
                    placeholder="Enter customer / company name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>

                {/* GSTIN + Verify */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">GSTIN</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customerForm.gstin}
                      required
                      onChange={e => handleGstinChange(e.target.value.toUpperCase())}
                      placeholder="e.g. 29ABCDE1234F1Z5"
                      maxLength={15}
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm font-mono uppercase"
                    />
                    <Button
                      type="button"
                      onClick={handleVerifyGstin}
                      disabled={gstinVerifying || !customerForm.gstin.trim()}
                      className="bg-teal-600 hover:bg-teal-700 whitespace-nowrap"
                    >
                      {gstinVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify GSTIN'}
                    </Button>
                  </div>
                  {gstinMessage && (
                    <p className={`text-xs mt-1.5 flex items-center gap-1 ${gstinVerified ? 'text-green-600' : 'text-red-600'}`}>
                      {gstinVerified ? <BadgeCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                      {gstinMessage}
                    </p>
                  )}
                  {/* <p className="text-xs text-slate-500 mt-1">
                    GSTIN can be left blank. If entered, it must pass verification (format &amp; checksum) before saving.
                  </p> */}
                </div>

                {/* Addresses */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Billing Address</label>
                    <textarea
                      value={customerForm.billing_address}
                      onChange={e => {
                        const value = e.target.value
                        setCustomerForm(p => ({
                          ...p,
                          billing_address: value,
                          shipping_address: sameAsBilling ? value : p.shipping_address,
                        }))
                      }}
                      placeholder="Billing address"
                      rows={3}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm resize-none"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-sm font-medium text-slate-700">Shipping Address</label>
                      <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sameAsBilling}
                          onChange={e => handleToggleSameAsBilling(e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-slate-300"
                        />
                        Same as billing
                      </label>
                    </div>
                    <textarea
                      value={customerForm.shipping_address}
                      onChange={e => setCustomerForm(p => ({ ...p, shipping_address: e.target.value }))}
                      placeholder="Shipping address"
                      rows={3}
                      disabled={sameAsBilling}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm resize-none disabled:bg-slate-50 disabled:text-slate-400"
                    />
                  </div>
                </div>

                {/* Contact */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Contact Person</label>
                  <div className="grid grid-cols-3 gap-4">
                    <input
                      type="text"
                      value={customerForm.contact_name}
                      onChange={e => setCustomerForm(p => ({ ...p, contact_name: e.target.value }))}
                      placeholder="Contact name"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                    />
                    <input
                      type="email"
                      value={customerForm.contact_email}
                      onChange={e => setCustomerForm(p => ({ ...p, contact_email: e.target.value }))}
                      placeholder="Email"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                    />
                    <input
                      type="tel"
                      value={customerForm.contact_mobile}
                      onChange={e => setCustomerForm(p => ({ ...p, contact_mobile: e.target.value }))}
                      placeholder="Mobile number"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Payment Terms</label>
                  <input
                    type="text"
                    value={customerForm.payment_terms}
                    onChange={e => setCustomerForm(p => ({ ...p, payment_terms: e.target.value }))}
                    placeholder="e.g. Net 30, 50% Advance"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>

                {customerActionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
                    {customerActionError}
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={handleSaveCustomer}
                    className="flex-1 bg-teal-600 hover:bg-teal-700"
                    disabled={customerActionLoading}
                  >
                    {customerActionLoading
                      ? <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      : editingCustomer ? 'Save Changes' : 'Add Customer'
                    }
                  </Button>
                  <Button
                    onClick={() => { setShowAddCustomerModal(false); setEditingCustomer(null); setCustomerActionError(null) }}
                    variant="outline"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Add / Edit Supplier / Vendor Modal ── */}
      {showAddPartyModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <Card className="w-full max-w-xl my-8">
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-slate-900">
                  {editingParty ? 'Edit Supplier / Vendor' : 'Add New Supplier / Vendor'}
                </h2>
                <button
                  onClick={() => { setShowAddPartyModal(false); setEditingParty(null); setPartyActionError(null) }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Type *</label>
                    <select
                      value={partyForm.party_type}
                      onChange={e => setPartyForm(p => ({ ...p, party_type: e.target.value as 'supplier' | 'vendor' }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                    >
                      <option value="supplier">Supplier</option>
                      <option value="vendor">Vendor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Code *</label>
                    <input
                      type="text"
                      value={partyForm.code}
                      onChange={e => setPartyForm(p => ({ ...p, code: e.target.value }))}
                      placeholder="e.g. SUP-001"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Name *</label>
                  <input
                    type="text"
                    value={partyForm.name}
                    onChange={e => setPartyForm(p => ({ ...p, name: e.target.value }))}
                    placeholder="Enter supplier / vendor name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                  />
                </div>

                {partyForm.party_type === 'supplier' ? (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Raw Material Name</label>
                    <input
                      type="text"
                      value={partyForm.raw_material_name}
                      onChange={e => setPartyForm(p => ({ ...p, raw_material_name: e.target.value }))}
                      placeholder="e.g. Steel Sheet, PVC Resin"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Product Name</label>
                    <input
                      type="text"
                      value={partyForm.product_name}
                      onChange={e => setPartyForm(p => ({ ...p, product_name: e.target.value }))}
                      placeholder="e.g. Injection Molded Casing"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Supplier Type</label>
                  <input
                    type="text"
                    value={partyForm.supplier_type}
                    onChange={e => setPartyForm(p => ({ ...p, supplier_type: e.target.value }))}
                    placeholder="e.g. Raw Material, Packaging, Service"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                  />
                  <p className="text-xs text-slate-500 mt-1">Autofilled on Purchase Orders when this supplier is selected.</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">GST Number</label>
                  <input
                    type="text"
                    value={partyForm.gstin}
                    onChange={e => setPartyForm(p => ({ ...p, gstin: e.target.value.toUpperCase() }))}
                    placeholder="e.g. 29ABCDE1234F1Z5"
                    maxLength={15}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Supplier Address</label>
                  <textarea
                    value={partyForm.address}
                    onChange={e => setPartyForm(p => ({ ...p, address: e.target.value }))}
                    placeholder="Enter supplier address"
                    rows={3}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <input
                    type="text"
                    value={partyForm.contact_person}
                    onChange={e => setPartyForm(p => ({ ...p, contact_person: e.target.value }))}
                    placeholder="Contact person"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                  />
                  <input
                    type="tel"
                    value={partyForm.phone}
                    onChange={e => setPartyForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="Phone number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                  />
                  <input
                    type="email"
                    value={partyForm.email}
                    onChange={e => setPartyForm(p => ({ ...p, email: e.target.value }))}
                    placeholder="Email"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Payment Terms</label>
                    <input
                      type="text"
                      value={partyForm.payment_terms}
                      onChange={e => setPartyForm(p => ({ ...p, payment_terms: e.target.value }))}
                      placeholder="e.g. Net 30, Advance"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Approval Status</label>
                    <select
                      value={partyForm.approval_status}
                      onChange={e => setPartyForm(p => ({ ...p, approval_status: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={partyForm.status}
                    onChange={e => setPartyForm(p => ({ ...p, status: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                {editingParty ? (
                  <SupplierAddressManager supplierId={editingParty.id} />
                ) : (
                  <p className="text-xs text-slate-500">
                    Save this record first, then edit it to add addresses and choose a default.
                  </p>
                )}

                {partyActionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
                    {partyActionError}
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={handleSaveParty}
                    className="flex-1 bg-amber-600 hover:bg-amber-700"
                    disabled={partyActionLoading}
                  >
                    {partyActionLoading
                      ? <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      : editingParty ? 'Save Changes' : 'Add Supplier / Vendor'
                    }
                  </Button>
                  <Button
                    onClick={() => { setShowAddPartyModal(false); setEditingParty(null); setPartyActionError(null) }}
                    variant="outline"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Add / Edit Logistics Provider Modal ── */}
      {showAddLogisticsModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <Card className="w-full max-w-xl my-8">
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-slate-900">
                  {editingLogistics ? 'Edit Logistics Provider' : 'Add New Logistics Provider'}
                </h2>
                <button
                  onClick={() => { setShowAddLogisticsModal(false); setEditingLogistics(null); setLogisticsActionError(null) }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Code *</label>
                    <input
                      type="text"
                      value={logisticsForm.code}
                      onChange={e => setLogisticsForm(p => ({ ...p, code: e.target.value }))}
                      placeholder="e.g. LOG-001"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                    <select
                      value={logisticsForm.status}
                      onChange={e => setLogisticsForm(p => ({ ...p, status: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Name *</label>
                  <input
                    type="text"
                    value={logisticsForm.name}
                    onChange={e => setLogisticsForm(p => ({ ...p, name: e.target.value }))}
                    placeholder="Enter logistics provider name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Mode of Operation</label>
                  <input
                    type="text"
                    value={logisticsForm.mode_of_operation}
                    onChange={e => setLogisticsForm(p => ({ ...p, mode_of_operation: e.target.value }))}
                    placeholder="e.g. Road, Rail, Air, Sea, Courier"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm"
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <input
                    type="text"
                    value={logisticsForm.contact_person}
                    onChange={e => setLogisticsForm(p => ({ ...p, contact_person: e.target.value }))}
                    placeholder="Contact person"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm"
                  />
                  <input
                    type="tel"
                    value={logisticsForm.phone}
                    onChange={e => setLogisticsForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="Phone number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm"
                  />
                  <input
                    type="email"
                    value={logisticsForm.email}
                    onChange={e => setLogisticsForm(p => ({ ...p, email: e.target.value }))}
                    placeholder="Email"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Payment Type</label>
                  <input
                    type="text"
                    value={logisticsForm.payment_type}
                    onChange={e => setLogisticsForm(p => ({ ...p, payment_type: e.target.value }))}
                    placeholder="e.g. Advance, Credit, COD, Net 30"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent text-sm"
                  />
                </div>

                {logisticsActionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
                    {logisticsActionError}
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={handleSaveLogistics}
                    className="flex-1 bg-cyan-600 hover:bg-cyan-700"
                    disabled={logisticsActionLoading}
                  >
                    {logisticsActionLoading
                      ? <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      : editingLogistics ? 'Save Changes' : 'Add Logistics Provider'
                    }
                  </Button>
                  <Button
                    onClick={() => { setShowAddLogisticsModal(false); setEditingLogistics(null); setLogisticsActionError(null) }}
                    variant="outline"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

    </div>
  )
}
