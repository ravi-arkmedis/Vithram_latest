'use client'

import React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  ChevronRight,
  ChevronLeft,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Upload,
  X,
  FileText,
  Loader2,
  Save,
} from 'lucide-react'
import useSWR from 'swr'
import { CustomizedItemPicker } from '@/components/screens/order-form/CustomizedItemPicker'
import { MasterItemSelect, type MasterItemOption } from '@/components/screens/order-form/MasterItemSelect'
import { quotationRowsToOcLines, toDateInputValue, type QuotationRowInput } from '@/lib/oc-quotation-lines'
import { PaymentTermsInput } from '@/components/screens/production/SalesQuotationPartyControls'
import { orderRowToFormData } from '@/lib/oc-order-to-form'
import { OC_FREIGHT_OPTIONS, normalizeFreightResponsibility } from '@/lib/oc-freight'
import {
  computeOc,
  isOcRoundOffMode,
  validateOcAmounts,
  OC_ROUND_OFF_LABELS,
  OC_TAX_TYPE_LABELS,
  type OcCalcInput,
  type OcRoundOffMode,
  type OcTaxType,
} from '@/lib/oc-calc'

// ─── Types ────────────────────────────────────────────────────────────────────

interface LineItem {
  // GST rates carried from the master and editable for this OC only
  cgstRate?: string | number
  sgstRate?: string | number
  igstRate?: string | number
  productCode: string
  productName: string
  productDescription: string
  hsnCode: string
  quantity: number
  uom: string
  rate: number
  totalValue: number
  lineType?: 'product' | 'component'
  productKind?: 'standard' | 'customized'
  sourceProductCode?: string
  sourceProductName?: string
  customConfigId?: string
  customConfigSource?: string
  idConflict?: boolean
  quotedItemId?: string
  quotationLineNo?: number
  comments?: string
}

interface QuotationOption {
  id: string
  sq_number: string
  amendment: string
  sq_date: string
  is_latest: boolean
  rows: QuotationRowInput[]
  payment_terms: string
  delivery_date: string
  round_off_mode?: string | null
  discount_type?: string | null
  discount_value?: string | number | null
  attachment_count?: number
}

const jsonFetcher = (url: string) => fetch(url).then((r) => r.json())

const lineHasContent = (li: LineItem) =>
  Boolean(li.productCode || li.productName || li.productDescription || li.rate > 0)

interface ProductMasterOption {
  id: string
  product_code: string
  product_name: string
  uom: string
  product_description?: string | null
  hsn_code?: string | null
  cgst_rate?: number | string | null
  sgst_rate?: number | string | null
  igst_rate?: number | string | null
}

const rateText = (v: unknown): string => (v === null || v === undefined ? '' : String(v))

const masterRates = (m: { cgst_rate?: unknown; sgst_rate?: unknown; igst_rate?: unknown }) => ({
  cgstRate: rateText(m.cgst_rate),
  sgstRate: rateText(m.sgst_rate),
  igstRate: rateText(m.igst_rate),
})

// Finds the master record behind an OC line and returns its default GST rates.
function findMasterRates(
  li: LineItem,
  products: ProductMasterOption[],
  inventory: MasterItemOption[],
): { cgstRate: string; sgstRate: string; igstRate: string } | null {
  if (li.lineType === 'component') {
    const o = inventory.find(x => x.item_id === li.productCode)
    return o ? masterRates(o) : null
  }
  const code = li.productKind === 'customized' ? li.sourceProductCode : li.productCode
  if (!code) return null
  const p = products.find(x => x.product_code === code)
  return p ? masterRates(p) : null
}

interface CustomerMasterOption {
  id: string
  customer_code: string
  customer_name: string
  gstin: string | null
  billing_address: string | null
  shipping_address: string | null
  contact_name: string | null
  contact_email: string | null
  contact_mobile: string | null
  payment_terms: string | null
  status: string
}

interface LogisticsProviderOption {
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

interface UploadedFile {
  docType: string
  fileName: string
  filePath: string
  fileSize: number
  mimeType: string
  uploading?: boolean
  error?: string
  // Set on copies carried over from a quotation version, so they can be swapped when the quotation changes.
  fromQuotationId?: string
}

interface OrderFormData {
  // Customer
  customerName: string
  customerCode: string
  contactPerson: string
  mobileNumber: string
  email: string
  gstNumber: string
  panNumber: string
  billingAddress: string
  shippingAddress: string
  state: string
  country: string
  pincode: string
  // Commercial
  customerPONumber: string
  poDate: string
  poValue: number
  currency: string
  quotationNumber: string
  quotationDate: string
  revisionNumber: string
  quotationId: string
  quotationAmendment: string
  // Set when this OC is being prepared from a saved quotation version (links it on Create Order)
  generatedFromQuotationId: string
  ocNumberMode: 'automatic' | 'manual'
  manualOcNumber: string
  salesPerson: string
  // Products
  lineItems: LineItem[]
  // Tax, discount, extra charges and round-off (amounts are strings so blank = 0)
  taxType: OcTaxType
  discountType: '' | 'percentage' | 'fixed'
  discountValue: string
  packingCharges: string
  packingCgstRate: string
  packingSgstRate: string
  packingIgstRate: string
  freightCharges: string
  freightCgstRate: string
  freightSgstRate: string
  freightIgstRate: string
  roundOffMode: OcRoundOffMode
  // Delivery
  requiredDeliveryDate: string
  partialDispatchAllowed: boolean
  deliveryPriority: 'normal' | 'urgent' | 'critical'
  projectName: string
  // Payment
  advancePercentage: number
  advanceAmount: number
  creditDays: string | number
  paymentTerms: string
  milestoneBasedPayment: boolean
  // Logistics
  freightScope: 'prepaid' | 'to_pay'
  insuranceScope: 'customer' | 'vithram'
  dispatchLocation: string
  transportMode: string
  logisticsProviderCode: string
  logisticsProviderName: string
  logisticsContactPerson: string
  logisticsPhone: string
  logisticsEmail: string
  logisticsPaymentType: string
  // Technical
  productType: string
  pumpType: string
  materialGrade: string
  pressureRating: string
  specialRequirements: string
  customerSpecifications: string
  productCategory: 'new' | 'repeat' | 'standard' | 'custom'
  numberOfComponents: number
  estimatedWorkCentres: number
  estimatedProductionHours: number
  estimatedMaterialCost: number
  // Internal Assignment
  salesOwner: string
  projectOwner: string
  planningOwner: string
  engineeringOwner: string
  // Risk
  newDesign: boolean
  importedMaterial: boolean
  criticalDelivery: boolean
  customerOutstanding: boolean
  advancePending: boolean
}

const DOC_TYPES = [
  'PO Copy',
  'Quotation',
  'Technical Spec',
  'Customer Drawings',
  'Tender',
  'Emails',
  'Others',
]

const TABS = [
  { label: 'Customer', step: 0 },
  { label: 'Commercial', step: 1 },
  { label: 'Products', step: 2 },
  { label: 'Delivery', step: 3 },
  { label: 'Payment', step: 4 },
  { label: 'Logistics', step: 5 },
  { label: 'Technical', step: 6 },
  { label: 'Documents', step: 7 },
  { label: 'Risk & Review', step: 8 },
]

// ─── Searchable Product Select ───────────────────────────────��─────────────
// Lightweight, dependency-free searchable dropdown used for the Product Code
// and Product Name fields on the Products tab. Filters by product code OR
// product name so either can be used to find a product.

function SearchableProductSelect({
  options,
  value,
  displayField,
  placeholder,
  className,
  onChange,
}: {
  options: ProductMasterOption[]
  value: string
  displayField: 'product_code' | 'product_name'
  placeholder: string
  className: string
  onChange: (value: string) => void
}) {
  const [search, setSearch] = React.useState('')
  const [isOpen, setIsOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      p => p.product_code.toLowerCase().includes(q) || p.product_name.toLowerCase().includes(q)
    )
  }, [options, search])

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={isOpen ? search : value}
        onFocus={() => {
          setIsOpen(true)
          setSearch('')
        }}
        onChange={e => {
          setSearch(e.target.value)
          setIsOpen(true)
        }}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
      />
      {isOpen && (
        <div className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto bg-white border border-slate-300 rounded-lg shadow-lg">
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-sm text-slate-500">No matches found</div>
          ) : (
            filtered.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onChange(p[displayField])
                  setIsOpen(false)
                  setSearch('')
                }}
                className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 border-b border-slate-100 last:border-b-0"
              >
                <span className="font-medium text-slate-900">{p.product_code}</span>
                <span className="text-slate-500"> — {p.product_name}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

function formatBytes(bytes: number) {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

// ─── Component ────────────────────────────────────────────────────────────────

interface AmendOpenData {
  order?: Record<string, any>
  ocNumber?: string
  currentAmendmentNumber?: number
  nextAmendmentNumber?: number
  blocked?: boolean
  reason?: string | null
  error?: string
}

// Without `amendOrderId` this is the normal Create Order form. With it, the same
// form opens the latest saved OC for amendment (saved as a new version).
export function NewOrderForm({ amendOrderId }: { amendOrderId?: string } = {}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const draftIdFromUrl = searchParams.get('draftId')
  const fromQuotationId = searchParams.get('fromQuotation')

  const [currentTab, setCurrentTab] = React.useState(0)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [uploadedFiles, setUploadedFiles] = React.useState<UploadedFile[]>([])
  const [productOptions, setProductOptions] = React.useState<ProductMasterOption[]>([])
  const [customerOptions, setCustomerOptions] = React.useState<CustomerMasterOption[]>([])
  const [logisticsOptions, setLogisticsOptions] = React.useState<LogisticsProviderOption[]>([])
  const [selectedCustomerCode, setSelectedCustomerCode] = React.useState('')
  const [selectedLogisticsCode, setSelectedLogisticsCode] = React.useState('')

  // ── Draft state ──────────────────────────────────────────────────────────
  // A draft never consumes an order number. It's only ever a row in
  // order_drafts; a real order + order number is created solely by the
  // "Create Order" submit flow, at which point the draft row is deleted.
  const [draftId, setDraftId] = React.useState<string | null>(null)
  const [draftLoading, setDraftLoading] = React.useState(!!draftIdFromUrl)
  const [draftSaveState, setDraftSaveState] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [isDiscardingDraft, setIsDiscardingDraft] = React.useState(false)
  const hasLoadedDraftRef = React.useRef(false)
  const hasUserEditedRef = React.useRef(false)
  const carryTokenRef = React.useRef(0)
  const [carryingAttachments, setCarryingAttachments] = React.useState(false)
  const [attachmentCarryNote, setAttachmentCarryNote] = React.useState('')

  // Fetch product, customer, and logistics provider masters on mount
  React.useEffect(() => {
    fetch('/api/admin/products')
      .then(r => r.json())
      .then(json => { if (json.products) setProductOptions(json.products) })
      .catch(() => { /* silently ignore — products list is optional */ })

    fetch('/api/admin/customers')
      .then(r => r.json())
      .then(json => {
        if (json.customers) setCustomerOptions(json.customers.filter((c: CustomerMasterOption) => c.status === 'active'))
      })
      .catch(() => { /* silently ignore — customers list is optional */ })

    fetch('/api/admin/logistics-providers')
      .then(r => r.json())
      .then(json => {
        if (json.providers) setLogisticsOptions(json.providers.filter((p: LogisticsProviderOption) => p.status === 'active'))
      })
      .catch(() => { /* silently ignore — logistics providers list is optional */ })
  }, [])

  const [formData, setFormData] = React.useState<OrderFormData>({
    customerName: '',
    customerCode: '',
    contactPerson: '',
    mobileNumber: '',
    email: '',
    gstNumber: '',
    panNumber: '',
    billingAddress: '',
    shippingAddress: '',
    state: '',
    country: '',
    pincode: '',
    customerPONumber: '',
    poDate: '',
    poValue: 0,
    currency: 'INR',
    quotationNumber: '',
    quotationDate: '',
    revisionNumber: '',
    quotationId: '',
    quotationAmendment: '',
    generatedFromQuotationId: '',
    ocNumberMode: 'automatic',
    manualOcNumber: '',
    salesPerson: '',
    lineItems: [{ productCode: '', productName: '', productDescription: '', hsnCode: '', quantity: 1, uom: 'Nos', rate: 0, totalValue: 0 }],
    taxType: 'within_state',
    discountType: '',
    discountValue: '',
    packingCharges: '',
    packingCgstRate: '',
    packingSgstRate: '',
    packingIgstRate: '',
    freightCharges: '',
    freightCgstRate: '',
    freightSgstRate: '',
    freightIgstRate: '',
    roundOffMode: 'none',
    requiredDeliveryDate: '',
    partialDispatchAllowed: false,
    deliveryPriority: 'normal',
    projectName: '',
    advancePercentage: 50,
    advanceAmount: 0,
    creditDays: '',
    paymentTerms: '',
    milestoneBasedPayment: false,
      freightScope: 'prepaid',
    insuranceScope: 'vithram',
    dispatchLocation: '',
    transportMode: '',
    logisticsProviderCode: '',
    logisticsProviderName: '',
    logisticsContactPerson: '',
    logisticsPhone: '',
    logisticsEmail: '',
    logisticsPaymentType: '',
    productType: '',
    pumpType: '',
    materialGrade: '',
    pressureRating: '',
    specialRequirements: '',
    customerSpecifications: '',
    productCategory: 'standard',
    numberOfComponents: 0,
    estimatedWorkCentres: 0,
    estimatedProductionHours: 0,
    estimatedMaterialCost: 0,
    salesOwner: '',
    projectOwner: '',
    planningOwner: '',
    engineeringOwner: '',
    newDesign: false,
    importedMaterial: false,
    criticalDelivery: false,
    customerOutstanding: false,
    advancePending: false,
  })

  // ��─ Quotation reference (optional, scoped to the selected customer) ─────

  const customerKey = formData.customerName.trim()
  const { data: quotationData } = useSWR<{ quotations?: QuotationOption[] }>(
    customerKey ? `/api/orders/quotation-options?customerName=${encodeURIComponent(customerKey)}` : null,
    jsonFetcher,
    { revalidateOnFocus: false, dedupingInterval: 5000 },
  )
  const quotationOptions = React.useMemo(() => quotationData?.quotations ?? [], [quotationData])
  const quotationNumbers = React.useMemo(
    () => Array.from(new Set(quotationOptions.map(q => q.sq_number))),
    [quotationOptions],
  )
  const quotationVersions = React.useMemo(
    () => quotationOptions
      .filter(q => q.sq_number === formData.quotationNumber)
      .sort((a, b) => (Number(a.amendment) || 0) - (Number(b.amendment) || 0)),
    [quotationOptions, formData.quotationNumber],
  )

  // Inventory Master is only fetched once a Component line is actually used.
  const [inventoryNeeded, setInventoryNeeded] = React.useState(false)
  const { data: inventoryData } = useSWR<{ items?: Array<Record<string, any>> }>(
    inventoryNeeded ? '/api/inventory/items' : null,
    jsonFetcher,
    { revalidateOnFocus: false },
  )
  const inventoryOptions: MasterItemOption[] = React.useMemo(
    () => (inventoryData?.items ?? []).map(i => ({
      id: String(i.id),
      item_id: String(i.item_code ?? ''),
      description: String(i.item_name ?? ''),
      unit: String(i.uom_abbr ?? i.uom_name ?? 'Nos'),
      hsn_code: String(i.hsn_code ?? ''),
      selling_rate: i.selling_rate ?? null,
      cgst_rate: i.cgst_rate ?? null,
      sgst_rate: i.sgst_rate ?? null,
      igst_rate: i.igst_rate ?? null,
    })),
    [inventoryData],
  )

  // Lines that have never had GST rates (quotation-prepared lines, older drafts,
  // lines picked before the masters loaded) pick up the master defaults once.
  // Lines the user has touched are never overwritten.
  React.useEffect(() => {
    if (formData.lineItems.some(li => li.lineType === 'component' && li.productCode)) setInventoryNeeded(true)
    setFormData(prev => {
      let changed = false
      const lineItems = prev.lineItems.map(li => {
        if (li.cgstRate !== undefined || li.sgstRate !== undefined || li.igstRate !== undefined) return li
        const m = findMasterRates(li, productOptions, inventoryOptions)
        if (!m) return li
        changed = true
        return { ...li, ...m }
      })
      return changed ? { ...prev, lineItems } : prev
    })
  }, [productOptions, inventoryOptions, formData.lineItems])

  // ── Payment Terms Master (shared with Sales Quotation) ───────────────────

  const { data: termsData } = useSWR<{ paymentTerms?: { name: string; status: string }[] }>(
    '/api/payment-terms',
    jsonFetcher,
    { revalidateOnFocus: false },
  )
  const paymentTermOptions = React.useMemo(
    () => (termsData?.paymentTerms ?? []).filter(t => t.status === 'active').map(t => t.name),
    [termsData],
  )

  // ── Amend OC: open the latest saved version (read-only fetch, saves nothing) ──

  const { data: amendData, error: amendFetchError } = useSWR<AmendOpenData>(
    amendOrderId ? `/api/orders/${amendOrderId}/amend` : null,
    jsonFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: false },
  )
  const amendAppliedRef = React.useRef(false)
  React.useEffect(() => {
    if (!amendOrderId || !amendData?.order || amendData.blocked || amendAppliedRef.current) return
    amendAppliedRef.current = true
    const mapped = orderRowToFormData(amendData.order)
    const defined = Object.fromEntries(Object.entries(mapped).filter(([, v]) => v !== undefined))
    setFormData(prev => ({ ...prev, ...defined }))
    setSelectedCustomerCode(String(mapped.customerCode ?? ''))
    setSelectedLogisticsCode(String(mapped.logisticsProviderCode ?? ''))
  }, [amendOrderId, amendData])

  // ── Generate OC from a saved quotation version ───────────────────────────
  // Opening this only reads the quotation and prefills the form. No OC (and no
  // OC number) exists until the user clicks Create Order.

  const { data: fromQuotationData, error: fromQuotationError } = useSWR<{
    quotation?: QuotationOption
    customerName?: string
    billingAddress?: string
    shippingAddress?: string
    existingOrder?: { id: string; order_number: string } | null
    error?: string
  }>(
    fromQuotationId && !amendOrderId && !draftIdFromUrl
      ? `/api/orders/from-quotation?id=${encodeURIComponent(fromQuotationId)}`
      : null,
    jsonFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: false },
  )
  const fromQuotationAppliedRef = React.useRef(false)
  const masterFillPendingRef = React.useRef(false)
  const [prefillNote, setPrefillNote] = React.useState('')

  React.useEffect(() => {
    if (!fromQuotationData || fromQuotationAppliedRef.current) return
    fromQuotationAppliedRef.current = true
    const q = fromQuotationData.quotation
    if (!q) {
      setSubmitError(fromQuotationData.error ?? 'Could not load the selected quotation.')
      return
    }
    if (fromQuotationData.existingOrder) {
      const no = fromQuotationData.existingOrder.order_number
      setSubmitError(`An order${no ? ` (${no})` : ''} has already been generated from this quotation.`)
      return
    }
    const lines = quotationRowsToOcLines(q.rows)
    masterFillPendingRef.current = true
    setFormData(prev => ({
      ...prev,
      customerName: fromQuotationData.customerName ?? prev.customerName,
      billingAddress: fromQuotationData.billingAddress || prev.billingAddress,
      shippingAddress: fromQuotationData.shippingAddress || prev.shippingAddress,
      quotationId: q.id,
      quotationNumber: q.sq_number,
      quotationAmendment: q.amendment,
      quotationDate: toDateInputValue(q.sq_date),
      generatedFromQuotationId: q.id,
      discountType: q.discount_type === 'fixed' || q.discount_type === 'percentage' ? q.discount_type : '',
      discountValue: q.discount_type === 'fixed' || q.discount_type === 'percentage' ? String(q.discount_value ?? '') : '',
      lineItems: lines.length > 0 ? lines : prev.lineItems,
      paymentTerms: q.payment_terms || prev.paymentTerms,
      requiredDeliveryDate: toDateInputValue(q.delivery_date) || prev.requiredDeliveryDate,
      roundOffMode: isOcRoundOffMode(q.round_off_mode) ? q.round_off_mode : prev.roundOffMode,
    }))
    setPrefillNote(`Prepared from Quotation ${q.sq_number} (Amendment ${q.amendment || '0'}). Nothing is created until you click Create Order.`)
    void carryQuotationAttachments(q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromQuotationData])

  // Once the customer master has loaded, fill the customer's contact/GST details when the name matches exactly.
  React.useEffect(() => {
    if (!masterFillPendingRef.current || customerOptions.length === 0) return
    masterFillPendingRef.current = false
    const name = formData.customerName.trim().toLowerCase()
    const match = customerOptions.find(c => c.customer_name.trim().toLowerCase() === name)
    if (!match) return
    setSelectedCustomerCode(match.customer_code)
    setFormData(prev => ({
      ...prev,
      customerCode: match.customer_code,
      contactPerson: prev.contactPerson || match.contact_name || '',
      mobileNumber: prev.mobileNumber || match.contact_mobile || '',
      email: prev.email || match.contact_email || '',
      gstNumber: prev.gstNumber || match.gstin || '',
    }))
  }, [customerOptions, formData.customerName])

  // ── Current Stock (read-only, internal to OC preparation) ────────────────

  const stockCodes = React.useMemo(
    () => Array.from(new Set(formData.lineItems.map(li => (li.productCode ?? '').trim()).filter(Boolean))).sort(),
    [formData.lineItems],
  )
  const { data: stockData, isLoading: stockLoading } = useSWR<{
    stock?: Record<string, { currentStock: number; uom: string | null }>
  }>(
    stockCodes.length > 0 ? `/api/orders/current-stock?codes=${encodeURIComponent(stockCodes.join(','))}` : null,
    jsonFetcher,
    { revalidateOnFocus: false, revalidateOnMount: true, dedupingInterval: 0 },
  )

  // ── OC Number: duplicate warning for Manual mode ─────────────────────────

  const [debouncedManualNumber, setDebouncedManualNumber] = React.useState('')
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedManualNumber(formData.manualOcNumber.trim()), 400)
    return () => clearTimeout(t)
  }, [formData.manualOcNumber])
  const { data: numberCheck } = useSWR<{ exists?: boolean }>(
    !amendOrderId && formData.ocNumberMode === 'manual' && debouncedManualNumber
      ? `/api/orders/check-number?number=${encodeURIComponent(debouncedManualNumber)}`
      : null,
    jsonFetcher,
    { revalidateOnFocus: false },
  )
  const ocNumberDuplicate =
    Boolean(numberCheck?.exists) && debouncedManualNumber === formData.manualOcNumber.trim()

  // ── Helpers ──────────────────────────────────────────────────────────────

  const update = (field: keyof OrderFormData, value: unknown) => {
    hasUserEditedRef.current = true
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  // A quotation reference only belongs to the customer it was chosen for.
  const withQuotationClearedIfCustomerChanged = (prev: OrderFormData, nextName: string): OrderFormData => {
    const changed = prev.customerName.trim().toLowerCase() !== nextName.trim().toLowerCase()
    if (!changed || !(prev.quotationId || prev.quotationNumber)) return prev
    return {
      ...prev,
      quotationId: '',
      quotationNumber: '',
      quotationAmendment: '',
      revisionNumber: '',
      quotationDate: '',
      lineItems: prev.lineItems.map(li => ({ ...li, quotedItemId: undefined, quotationLineNo: undefined })),
    }
  }

  const changeCustomerName = (value: string) => {
    hasUserEditedRef.current = true
    if (formData.quotationId && formData.customerName.trim().toLowerCase() !== value.trim().toLowerCase()) {
      carryTokenRef.current += 1
      setUploadedFiles(prev => prev.filter(f => !f.fromQuotationId))
    }
    setFormData(prev => ({ ...withQuotationClearedIfCustomerChanged(prev, value), customerName: value }))
  }

  const clearQuotation = () => {
    hasUserEditedRef.current = true
    carryTokenRef.current += 1
    setUploadedFiles(prev => prev.filter(f => !f.fromQuotationId))
    setFormData(prev => ({
      ...prev,
      quotationId: '',
      quotationNumber: '',
      quotationAmendment: '',
      revisionNumber: '',
      quotationDate: '',
      lineItems: prev.lineItems.map(li => ({ ...li, quotedItemId: undefined, quotationLineNo: undefined })),
    }))
  }

  // The OC gets its own copy of the quotation version's attachments (listed under Documents as "Quotation").
  // Copies from a previously selected quotation are swapped out; files the user added themselves are kept.
  const carryQuotationAttachments = async (q: QuotationOption) => {
    const token = ++carryTokenRef.current
    setAttachmentCarryNote('')
    setUploadedFiles(prev => prev.filter(f => !f.fromQuotationId))
    if (!q.attachment_count) return
    setCarryingAttachments(true)
    try {
      const res = await fetch('/api/orders/quotation-attachments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quotationId: q.id }),
      })
      const json = await res.json()
      if (token !== carryTokenRef.current) return
      if (!res.ok) throw new Error(json.error ?? 'Could not copy quotation attachments')
      const copied: UploadedFile[] = (json.files ?? []).map((f: UploadedFile) => ({ ...f, fromQuotationId: q.id }))
      setUploadedFiles(prev => [...prev.filter(f => !f.fromQuotationId), ...copied])
      if (Array.isArray(json.failed) && json.failed.length > 0) {
        setAttachmentCarryNote(`Could not copy: ${json.failed.join(', ')}. You can upload them manually under Documents.`)
      }
    } catch (err: unknown) {
      if (token !== carryTokenRef.current) return
      setAttachmentCarryNote(err instanceof Error ? err.message : 'Could not copy quotation attachments')
    } finally {
      if (token === carryTokenRef.current) setCarryingAttachments(false)
    }
  }

  // Selecting a saved quotation version fills reference, date and lines together.
  const applyQuotationVersion = (q: QuotationOption) => {
    if (
      formData.lineItems.some(lineHasContent) &&
      formData.quotationId !== q.id &&
      !window.confirm('Replace the current line items with the lines from the selected quotation version?')
    ) {
      return
    }
    if (formData.quotationId !== q.id) void carryQuotationAttachments(q)
    const lines = quotationRowsToOcLines(q.rows)
    hasUserEditedRef.current = true
    setFormData(prev => ({
      ...prev,
      quotationId: q.id,
      quotationNumber: q.sq_number,
      quotationAmendment: q.amendment,
      quotationDate: toDateInputValue(q.sq_date),
      discountType: q.discount_type === 'fixed' || q.discount_type === 'percentage' ? q.discount_type : '',
      discountValue: q.discount_type === 'fixed' || q.discount_type === 'percentage' ? String(q.discount_value ?? '') : '',
      lineItems: lines.length > 0 ? lines : prev.lineItems,
      paymentTerms: q.payment_terms || prev.paymentTerms,
      requiredDeliveryDate: toDateInputValue(q.delivery_date) || prev.requiredDeliveryDate,
      // Only the Round Off choice is carried; the OC recalculates its own adjustment.
      roundOffMode: isOcRoundOffMode(q.round_off_mode) ? q.round_off_mode : prev.roundOffMode,
    }))
  }

  // Switching Tax Type refills the newly applicable rates from each line's master.
  // The other type's rates stay stored but are never used in the calculation.
  const changeTaxType = (next: OcTaxType) => {
    hasUserEditedRef.current = true
    if (formData.lineItems.some(li => li.lineType === 'component')) setInventoryNeeded(true)
    setFormData(prev => ({
      ...prev,
      taxType: next,
      lineItems: prev.lineItems.map(li => {
        const m = findMasterRates(li, productOptions, inventoryOptions)
        if (!m) return li
        return next === 'interstate'
          ? { ...li, igstRate: m.igstRate }
          : { ...li, cgstRate: m.cgstRate, sgstRate: m.sgstRate }
      }),
    }))
  }

  const changeDiscountType = (next: '' | 'percentage' | 'fixed') => {
    hasUserEditedRef.current = true
    setFormData(prev => ({ ...prev, discountType: next, discountValue: '' }))
  }

  const selectQuotationNumber = (sqNumber: string) => {
    if (!sqNumber) {
      clearQuotation()
      return
    }
    const versions = quotationOptions.filter(q => q.sq_number === sqNumber)
    const target = versions.find(v => v.is_latest) ?? versions[versions.length - 1]
    if (target) applyQuotationVersion(target)
  }

  // ── Draft: load existing draft (if opened via ?draftId=) ────────────────

  React.useEffect(() => {
    if (!draftIdFromUrl || hasLoadedDraftRef.current) return
    hasLoadedDraftRef.current = true

    fetch(`/api/orders/drafts/${draftIdFromUrl}`)
      .then(r => r.json())
      .then(json => {
        if (json.draft) {
          setDraftId(json.draft.id)
          if (json.draft.form_data && Object.keys(json.draft.form_data).length > 0) {
            setFormData(prev => ({
              ...prev,
              ...json.draft.form_data,
              freightScope: normalizeFreightResponsibility(json.draft.form_data.freightScope),
            }))
            setSelectedCustomerCode(json.draft.form_data.customerCode ?? '')
            setSelectedLogisticsCode(json.draft.form_data.logisticsProviderCode ?? '')
          }
          if (Array.isArray(json.draft.uploaded_files)) setUploadedFiles(json.draft.uploaded_files)
          if (typeof json.draft.current_tab === 'number') setCurrentTab(json.draft.current_tab)
        } else {
          setSubmitError(json.error ?? 'Could not load this draft.')
        }
      })
      .catch(() => setSubmitError('Could not load this draft.'))
      .finally(() => setDraftLoading(false))
  }, [draftIdFromUrl])

  // ── Draft: autosave (debounced) ──────────────────────────────────────────
  // Saves whenever formData / uploadedFiles / currentTab change, so the
  // user can navigate away mid-way and resume later from the Drafts list.
  // A draft row is created lazily on first edit, then updated in place.

  const draftSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  // Holds the most up-to-date "save now" function so the unmount-flush
  // effect below can call it with the latest formData/uploadedFiles/tab —
  // without this, navigating away before the debounce timer fires would
  // silently cancel the save and the draft would never reach the database.
  const pendingSaveFnRef = React.useRef<(() => void) | null>(null)

  React.useEffect(() => {
    // Don't autosave while an existing draft is still loading, and don't
    // create a brand-new draft until the user has actually typed something.
    if (amendOrderId) return
    if (draftLoading) return
    if (!draftId && !hasUserEditedRef.current) return

    const runSave = () => {
      draftSaveTimerRef.current = null
      pendingSaveFnRef.current = null
      ;(async () => {
        setDraftSaveState('saving')
        try {
          const payload = { formData, uploadedFiles, currentTab }

          if (draftId) {
            const res = await fetch(`/api/orders/drafts/${draftId}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            })
            if (!res.ok) throw new Error('save failed')
          } else {
            const res = await fetch('/api/orders/drafts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            })
            const json = await res.json()
            if (!res.ok || !json.draft) throw new Error('save failed')
            setDraftId(json.draft.id)
            // Reflect the draft id in the URL so a refresh/back-nav resumes it.
            router.replace(`/dashboard/orders/new?draftId=${json.draft.id}`, { scroll: false })
          }
          setDraftSaveState('saved')
        } catch {
          setDraftSaveState('error')
        }
      })()
    }

    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current)
    pendingSaveFnRef.current = runSave
    draftSaveTimerRef.current = setTimeout(runSave, 1500)

    // Normal debounce: cancel the scheduled save when formData/etc change
    // again before it fires (a new timer is scheduled right above).
    return () => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, uploadedFiles, currentTab, draftLoading])

  // Flush a still-pending save immediately when the form actually unmounts
  // (user navigated to another screen before the debounce timer elapsed),
  // instead of losing that last edit. This effect's cleanup only runs on
  // real unmount because its dependency array is empty.
  React.useEffect(() => {
    return () => {
      if (draftSaveTimerRef.current && pendingSaveFnRef.current) {
        clearTimeout(draftSaveTimerRef.current)
        pendingSaveFnRef.current()
      }
    }
  }, [])

  // ── Draft: discard ────────────────────────────────────────────────────────

  const handleDiscardDraft = async () => {
    // Make sure no pending/in-flight autosave can recreate the draft after
    // we delete it (e.g. a save flushed by the unmount effect above).
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current)
    pendingSaveFnRef.current = null

    if (!draftId) {
      router.push('/dashboard/orders')
      return
    }
    setIsDiscardingDraft(true)
    try {
      await fetch(`/api/orders/drafts/${draftId}`, { method: 'DELETE' })
    } catch {
      // Non-blocking — even if the delete fails, still navigate away
    } finally {
      router.push('/dashboard/orders')
    }
  }

  const totalOrderValue = formData.lineItems.reduce((s, i) => s + i.totalValue, 0)

  const ocInput = React.useMemo<OcCalcInput>(() => ({
    lines: formData.lineItems.map(li => ({
      quantity: li.quantity,
      rate: li.rate,
      cgstRate: li.cgstRate,
      sgstRate: li.sgstRate,
      igstRate: li.igstRate,
    })),
    taxType: formData.taxType,
    discountType: formData.discountType,
    discountValue: formData.discountValue,
    packing: {
      amount: formData.packingCharges,
      cgstRate: formData.packingCgstRate,
      sgstRate: formData.packingSgstRate,
      igstRate: formData.packingIgstRate,
    },
    freight: {
      amount: formData.freightCharges,
      cgstRate: formData.freightCgstRate,
      sgstRate: formData.freightSgstRate,
      igstRate: formData.freightIgstRate,
    },
    roundOffMode: formData.roundOffMode,
    currency: formData.currency,
  }), [formData])
  const oc = React.useMemo(() => computeOc(ocInput), [ocInput])
  const ocAmountError = React.useMemo(() => validateOcAmounts(ocInput), [ocInput])
  // Always derived from the Products-page total, so it follows total changes too.
  const advanceAmountValue = Math.round(((Number(formData.advancePercentage) || 0) / 100 * oc.grandTotal + Number.EPSILON) * 100) / 100
  const isInr = !formData.currency || formData.currency.toUpperCase() === 'INR'
  const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const signedMoney = (n: number) => `${n < 0 ? '-' : n > 0 ? '+' : ''}${money(Math.abs(n))}`

  const riskScore = React.useMemo(() => {
    let pts = 0
    if (formData.newDesign) pts += 2
    if (formData.importedMaterial) pts += 1
    if (formData.criticalDelivery) pts += 2
    if (formData.customerOutstanding) pts += 2
    if (formData.advancePending) pts += 1
    if (formData.deliveryPriority === 'critical') pts += 2
    if (formData.productCategory === 'custom') pts += 1
    return pts >= 6 ? 'high' : pts >= 3 ? 'medium' : 'low'
  }, [formData])

  // ── File upload ───────────────────────────────────────────────────────────

  const handleFileSelect = async (docType: string, file: File) => {
    hasUserEditedRef.current = true
    // Add a placeholder showing upload in progress
    const placeholder: UploadedFile = {
      docType,
      fileName: file.name,
      filePath: '',
      fileSize: file.size,
      mimeType: file.type,
      uploading: true,
    }
    setUploadedFiles(prev => [...prev, placeholder])

    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('docType', docType)

      const res = await fetch('/api/orders/upload', { method: 'POST', body: fd })
      const json = await res.json()

      if (!res.ok) throw new Error(json.error ?? 'Upload failed')

      setUploadedFiles(prev =>
        prev.map(f =>
          f === placeholder
            ? { docType, fileName: json.fileName, filePath: json.filePath, fileSize: json.fileSize, mimeType: json.mimeType, uploading: false }
            : f
        )
      )
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Upload failed'
      setUploadedFiles(prev =>
        prev.map(f => f === placeholder ? { ...f, uploading: false, error: message } : f)
      )
    }
  }

  const removeFile = (filePath: string) => {
    setUploadedFiles(prev => prev.filter(f => f.filePath !== filePath))
  }

  // ── Submit ────────────────────────────────────────────────────────────────

  const handleCreateOrder = async () => {
    if (formData.lineItems.some(li => li.idConflict && !li.customConfigId)) {
      setSubmitError('A Customized Item ID you entered already exists. Select the existing configuration or use a different ID.')
      return
    }
    if (!amendOrderId && formData.ocNumberMode === 'manual') {
      if (!formData.manualOcNumber.trim()) {
        setCurrentTab(1)
        setSubmitError('Enter an OC Number, or switch OC Number to Automatic.')
        return
      }
      if (ocNumberDuplicate) {
        setCurrentTab(1)
        setSubmitError(`OC Number "${formData.manualOcNumber.trim()}" already belongs to another order. Enter a different number.`)
        return
      }
    }
    if (ocAmountError) {
      setSubmitError(ocAmountError)
      return
    }
    setIsSubmitting(true)
    setSubmitError(null)

    // Stop any pending autosave — the draft is about to be deleted, and we
    // don't want it silently re-created by an in-flight save request (or by
    // the unmount-flush effect once we navigate away below).
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current)
    pendingSaveFnRef.current = null

    try {
      const payload = {
        ...formData,
        advanceAmount: advanceAmountValue,
        generateFromQuotation:
          !amendOrderId && !!formData.generatedFromQuotationId && formData.generatedFromQuotationId === formData.quotationId,
        uploadedFiles: uploadedFiles.filter(f => !f.uploading && !f.error),
        ...(amendOrderId ? { expectedAmendmentNumber: amendData?.currentAmendmentNumber ?? 0 } : {}),
      }

      const res = await fetch(amendOrderId ? `/api/orders/${amendOrderId}/amend` : '/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed to create order')


      // After you have newOrderId, link all uploaded docs to the order
      if (uploadedFiles && uploadedFiles.length > 0) {
        await fetch(`/api/orders/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: json.order.id,
            documents: uploadedFiles.map((f) => ({
              doc_type: f.docType,
              file_name: f.fileName,
              file_path: f.filePath,
              file_size: f.fileSize,
              mime_type: f.mimeType,
            })),
          }),
        })
      }

      // Order created successfully — the draft (if any) has now served its
      // purpose and never consumed an order number, so it can be discarded.
      if (draftId) {
        await fetch(`/api/orders/drafts/${draftId}`, { method: 'DELETE' }).catch(() => {})
      }

      // Redirect to orders page on success
      router.push('/dashboard/orders')
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create order'
      setSubmitError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  // ── Line item helpers ─────────────────────────────────────────────────────

  const updateLineItem = (idx: number, field: keyof LineItem, value: string | number) => {
    const items = formData.lineItems.map((item, i) => {
      if (i !== idx) return item
      const updated = { ...item, [field]: value }
      if (field === 'quantity' || field === 'rate') {
        updated.totalValue = (field === 'quantity' ? Number(value) : updated.quantity) *
          (field === 'rate' ? Number(value) : updated.rate)
      }
      return updated
    })
    update('lineItems', items)
  }

  // const patchLineItem = (idx: number, patch: Record<string, unknown>) => {
  //   const items = formData.lineItems.map((item, i) => {
  //     if (i !== idx) return item
  //     const updated = { ...item, ...patch } as LineItem
  //     updated.totalValue = Number(updated.quantity) * Number(updated.rate)
  //     return updated
  //   })
  //   update('lineItems', items)
  // }
const patchLineItem = (idx: number, patch: Record<string, unknown>) => {
  hasUserEditedRef.current = true
  setFormData(prev => ({
    ...prev,
    lineItems: prev.lineItems.map((item, i) => {
      if (i !== idx) return item
      const updated = { ...item, ...patch } as LineItem
      updated.totalValue = Number(updated.quantity) * Number(updated.rate)
      return updated
    }),
  }))
}
  const setLineKind = (idx: number, lineType: 'product' | 'component', productKind: 'standard' | 'customized') => {
    if (lineType === 'component') setInventoryNeeded(true)
    patchLineItem(idx, {
      lineType,
      productKind,
      productCode: '',
      productName: '',
      productDescription: '',
      hsnCode: '',
      sourceProductCode: '',
      sourceProductName: '',
      customConfigId: undefined,
      customConfigSource: undefined,
      idConflict: false,
    })
  }

  const addLineItem = () => {
    update('lineItems', [
      ...formData.lineItems,
      { productCode: '', productName: '', productDescription: '', hsnCode: '', quantity: 1, uom: 'Nos', rate: 0, totalValue: 0 },
    ])
  }

  const removeLineItem = (idx: number) => {
    if (formData.lineItems.length === 1) return
    update('lineItems', formData.lineItems.filter((_, i) => i !== idx))
  }

  // ── Shared field classes ──────────────────────────────────────────────────

  const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-slate-900 text-sm'
  const lbl = 'block text-sm font-semibold text-slate-700 mb-1'

  // ── Render ────────────────────────────────────────────────────────────────

  if (amendOrderId && !amendData && !amendFetchError) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading the latest saved OC...
        </div>
      </div>
    )
  }

  if (amendOrderId && (amendFetchError || amendData?.error || amendData?.blocked || !amendData?.order)) {
    const message = amendData?.blocked
      ? amendData.reason
      : amendData?.error ?? 'Could not load this OC for amendment.'
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="max-w-2xl mx-auto">
          <Card className="p-6 border-2 border-amber-300 bg-amber-50">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-700 mt-0.5 flex-shrink-0" />
              <div>
                <h1 className="text-lg font-bold text-amber-900">
                  {amendData?.blocked ? 'This OC cannot be amended' : 'Could not open Amend OC'}
                </h1>
                <p className="text-sm text-amber-900 mt-1">{message}</p>
              </div>
            </div>
          </Card>
          <Button variant="outline" className="mt-4" onClick={() => router.push('/dashboard/orders')}>
            Back to Orders
          </Button>
        </div>
      </div>
    )
  }

  if (draftLoading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading your draft...
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto">

        {/* Header */}
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">{amendOrderId ? 'Amend OC' : 'Create New Order'}</h1>
            {amendOrderId ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <div>
                  <span className="block text-xs font-semibold text-slate-500 uppercase tracking-wide">OC Number</span>
                  <span className="font-bold text-slate-900">{amendData?.ocNumber}</span>
                </div>
                <div>
                  <span className="block text-xs font-semibold text-slate-500 uppercase tracking-wide">OC Amendment Number</span>
                  <span className="font-bold text-slate-900">{amendData?.nextAmendmentNumber}</span>
                  <span className="text-xs text-slate-500 ml-2">(latest saved: {amendData?.currentAmendmentNumber ?? 0})</span>
                </div>
              </div>
            ) : (
              <p className="text-slate-600 mt-1 text-sm">Everything in the factory starts from this screen. All fields are optional — fill in what you have and move forward.</p>
            )}
          </div>
          <div className="flex flex-col items-end gap-2 flex-shrink-0">
            {amendOrderId && (
              <Button
                onClick={() => router.push('/dashboard/orders')}
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
              >
                <X className="w-3.5 h-3.5" /> Cancel (nothing is saved)
              </Button>
            )}
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 h-5">
              {draftSaveState === 'saving' && (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving draft...</>
              )}
              {draftSaveState === 'saved' && (
                <><Save className="w-3.5 h-3.5 text-green-600" /> <span className="text-green-700">Draft saved</span></>
              )}
              {draftSaveState === 'error' && (
                <><AlertCircle className="w-3.5 h-3.5 text-red-600" /> <span className="text-red-700">Could not save draft</span></>
              )}
            </div>
            {!amendOrderId && (draftId || hasUserEditedRef.current) && (
              <Button
                onClick={handleDiscardDraft}
                variant="outline"
                size="sm"
                disabled={isDiscardingDraft}
                className="gap-1.5 text-xs text-slate-500 hover:text-red-600 hover:border-red-300"
              >
                {isDiscardingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                Discard draft &amp; exit
              </Button>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <Card className="p-4 bg-blue-50 border-blue-200">
            <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Total Order Value</p>
            <p className="text-2xl font-bold text-blue-900 mt-1">
              {formData.currency} {money(oc.grandTotal)}
            </p>
          </Card>
          <Card className="p-4 bg-slate-100 border-slate-300">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Line Items</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{formData.lineItems.length}</p>
          </Card>
          <Card className={`p-4 border-2 ${riskScore === 'high' ? 'bg-red-50 border-red-300' :
            riskScore === 'medium' ? 'bg-yellow-50 border-yellow-300' :
              'bg-green-50 border-green-300'
            }`}>
            <p className={`text-xs font-semibold uppercase tracking-wide ${riskScore === 'high' ? 'text-red-700' : riskScore === 'medium' ? 'text-yellow-700' : 'text-green-700'
              }`}>Risk Score</p>
            <p className={`text-2xl font-bold mt-1 ${riskScore === 'high' ? 'text-red-900' : riskScore === 'medium' ? 'text-yellow-900' : 'text-green-900'
              }`}>{riskScore.toUpperCase()}</p>
          </Card>
        </div>

        {/* Tab Navigation */}
        <div className="mb-6 overflow-x-auto">
          <div className="flex gap-2 pb-1">
            {TABS.map((tab) => (
              <button
                key={tab.step}
                onClick={() => setCurrentTab(tab.step)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${tab.step === currentTab
                  ? 'bg-blue-600 text-white shadow-md'
                  : tab.step < currentTab
                    ? 'bg-green-100 text-green-700 hover:bg-green-200'
                    : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                  }`}
              >
                {tab.step < currentTab && <CheckCircle2 className="w-3.5 h-3.5" />}
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Tab Content ── */}
        <Card className="p-8">

          {/* ─ Tab 0: Customer ─ */}
          {currentTab === 0 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Customer Information</h2>

              <div>
                <label className={lbl}>Select Existing Customer</label>
                <select
                  value={selectedCustomerCode}
                  onChange={e => {
                    const code = e.target.value
                    setSelectedCustomerCode(code)
                    const selected = customerOptions.find(c => c.customer_code === code)
                    if (!selected) return
                    setFormData(prev => ({
                      ...withQuotationClearedIfCustomerChanged(prev, selected.customer_name),
                      customerName: selected.customer_name,
                      customerCode: selected.customer_code,
                      contactPerson: selected.contact_name ?? '',
                      mobileNumber: selected.contact_mobile ?? '',
                      email: selected.contact_email ?? '',
                      gstNumber: selected.gstin ?? '',
                      billingAddress: selected.billing_address ?? '',
                      shippingAddress: selected.shipping_address ?? '',
                      paymentTerms: selected.payment_terms ?? prev.paymentTerms,
                    }))
                  }}
                  className={`${inp} border-blue-300 bg-blue-50`}
                >
                  <option value="">— Select a customer from master (optional) —</option>
                  {customerOptions.map(c => (
                    <option key={c.id} value={c.customer_code}>{c.customer_code} — {c.customer_name}</option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 mt-1">Selecting a customer auto-fills the fields below. You can still edit them.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Customer Name</label>
                  <input type="text" value={formData.customerName} onChange={e => changeCustomerName(e.target.value)} className={inp} placeholder="Enter customer name" />
                </div>
                <div>
                  <label className={lbl}>Customer Code</label>
                  <input type="text" value={formData.customerCode} onChange={e => update('customerCode', e.target.value)} className={inp} placeholder="e.g. CUST-001" />
                </div>
                <div>
                  <label className={lbl}>Contact Person</label>
                  <input type="text" value={formData.contactPerson} onChange={e => update('contactPerson', e.target.value)} className={inp} placeholder="Contact person name" />
                </div>
                <div>
                  <label className={lbl}>Mobile Number</label>
                  <input type="tel" value={formData.mobileNumber} onChange={e => update('mobileNumber', e.target.value)} className={inp} placeholder="+91 XXXXX XXXXX" />
                </div>
                <div>
                  <label className={lbl}>Email</label>
                  <input type="email" value={formData.email} onChange={e => update('email', e.target.value)} className={inp} placeholder="customer@example.com" />
                </div>
                <div>
                  <label className={lbl}>GST Number</label>
                  <input type="text" value={formData.gstNumber} onChange={e => update('gstNumber', e.target.value)} className={inp} placeholder="27ABCDE1234F1Z5" />
                </div>
                <div>
                  <label className={lbl}>PAN Number</label>
                  <input type="text" value={formData.panNumber} onChange={e => update('panNumber', e.target.value)} className={inp} placeholder="ABCDE1234F" />
                </div>
              </div>

              <h3 className="text-base font-bold text-slate-800 mt-2">Address</h3>
              <div className="space-y-4">
                <div>
                  <label className={lbl}>Billing Address</label>
                  <textarea value={formData.billingAddress} onChange={e => update('billingAddress', e.target.value)} rows={2} className={inp} placeholder="Billing address" />
                </div>
                <div>
                  <label className={lbl}>Shipping Address</label>
                  <textarea value={formData.shippingAddress} onChange={e => update('shippingAddress', e.target.value)} rows={2} className={inp} placeholder="Shipping address" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className={lbl}>State</label>
                    <input type="text" value={formData.state} onChange={e => update('state', e.target.value)} className={inp} placeholder="State" />
                  </div>
                  <div>
                    <label className={lbl}>Country</label>
                    <input type="text" value={formData.country} onChange={e => update('country', e.target.value)} className={inp} placeholder="Country" />
                  </div>
                  <div>
                    <label className={lbl}>Pincode</label>
                    <input type="text" value={formData.pincode} onChange={e => update('pincode', e.target.value)} className={inp} placeholder="Pincode" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ─ Tab 1: Commercial ─ */}
          {currentTab === 1 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Commercial Information</h2>
              {prefillNote && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-sm">{prefillNote}</div>
              )}
              {fromQuotationError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">Could not load the selected quotation.</div>
              )}

              <h3 className="text-base font-bold text-slate-800">OC Number</h3>
              {amendOrderId ? (
                <div>
                  <label className={lbl}>OC Number</label>
                  <input type="text" value={amendData?.ocNumber ?? ''} readOnly className={`${inp} bg-slate-50 cursor-not-allowed`} />
                  <p className="text-xs text-slate-500 mt-1">The OC Number stays the same on amendment.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-6">
                    <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="ocNumberMode"
                        checked={formData.ocNumberMode === 'automatic'}
                        onChange={() => update('ocNumberMode', 'automatic')}
                      />
                      Automatic
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="ocNumberMode"
                        checked={formData.ocNumberMode === 'manual'}
                        onChange={() => update('ocNumberMode', 'manual')}
                      />
                      Manual
                    </label>
                  </div>
                  {formData.ocNumberMode === 'automatic' ? (
                    <p className="text-xs text-slate-500">The next OC Number is assigned when you click Create Order.</p>
                  ) : (
                    <div className="max-w-md">
                      <label className={lbl}>Manual OC Number</label>
                      <input
                        type="text"
                        value={formData.manualOcNumber}
                        onChange={e => update('manualOcNumber', e.target.value)}
                        className={`${inp} ${ocNumberDuplicate ? 'border-red-400' : ''}`}
                        placeholder="Enter OC Number"
                      />
                      {ocNumberDuplicate && (
                        <p className="text-xs text-red-600 mt-1">This OC Number is already used by another order.</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <h3 className="text-base font-bold text-slate-800">PO Details</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Customer PO Number</label>
                  <input type="text" value={formData.customerPONumber} onChange={e => update('customerPONumber', e.target.value)} className={inp} placeholder="PO-2024-001" />
                </div>
                <div>
                  <label className={lbl}>PO Date</label>
                  <input type="date" value={formData.poDate} onChange={e => update('poDate', e.target.value)} className={inp} />
                </div>
                <div>
                  <label className={lbl}>PO Value</label>
                  <input type="number" value={formData.poValue || ''} onChange={e => update('poValue', parseFloat(e.target.value) || 0)} className={inp} placeholder="0.00" min="0" />
                </div>
                <div>
                  <label className={lbl}>Currency</label>
                  <select value={formData.currency} onChange={e => update('currency', e.target.value)} className={inp}>
                    <option>INR</option>
                    <option>USD</option>
                    <option>EUR</option>
                    <option>GBP</option>
                  </select>
                </div>
              </div>

              <h3 className="text-base font-bold text-slate-800">Quote Reference</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Quotation Number (optional)</label>
                  <select
                    value={formData.quotationNumber}
                    onChange={e => selectQuotationNumber(e.target.value)}
                    disabled={!formData.customerName.trim()}
                    className={`${inp} ${formData.quotationId ? 'border-blue-300 bg-blue-50' : ''}`}
                  >
                    <option value="">
                      {formData.customerName.trim()
                        ? quotationNumbers.length > 0
                          ? '— No quotation (prepared from customer PO) —'
                          : '— No saved quotations for this customer —'
                        : '— Select a customer first —'}
                    </option>
                    {formData.quotationNumber && !quotationNumbers.includes(formData.quotationNumber) && (
                      <option value={formData.quotationNumber}>{formData.quotationNumber}</option>
                    )}
                    {quotationNumbers.map(n => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500 mt-1">Only quotations saved for the selected customer are listed.</p>
                </div>
                <div>
                  <label className={lbl}>Quotation Amendment Number</label>
                  <select
                    value={formData.quotationId}
                    onChange={e => {
                      const q = quotationVersions.find(v => v.id === e.target.value)
                      if (q) applyQuotationVersion(q)
                    }}
                    disabled={quotationVersions.length === 0}
                    className={inp}
                  >
                    {quotationVersions.length === 0 && (
                      <option value="">{formData.quotationAmendment ? `Amendment ${formData.quotationAmendment}` : '—'}</option>
                    )}
                    {quotationVersions.map(v => (
                      <option key={v.id} value={v.id}>
                        Amendment {v.amendment}{v.is_latest ? ' (latest)' : ''}{v.sq_date ? ` · ${toDateInputValue(v.sq_date)}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={lbl}>Quotation Date</label>
                  <input
                    type="date"
                    value={formData.quotationDate}
                    readOnly
                    className={`${inp} bg-slate-50 cursor-not-allowed`}
                    title="Filled from the selected saved quotation version"
                  />
                </div>
                <div>
                  <label className={lbl}>Sales Person</label>
                  <input type="text" value={formData.salesPerson} onChange={e => update('salesPerson', e.target.value)} className={inp} placeholder="Sales person name" />
                </div>
              </div>
            </div>
          )}

          {/* ─ Tab 2: Products ─ */}
          {currentTab === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-slate-900">Line Items</h2>
                <Button onClick={addLineItem} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1">
                  <Plus className="w-4 h-4" /> Add Item
                </Button>
              </div>

              <Card className="p-4 border border-slate-200">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Tax Type</label>
                    <select value={formData.taxType} onChange={e => changeTaxType(e.target.value as OcTaxType)} className={inp}>
                      <option value="within_state">{OC_TAX_TYPE_LABELS.within_state}</option>
                      <option value="interstate">{OC_TAX_TYPE_LABELS.interstate}</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Discount Type</label>
                    <select
                      value={formData.discountType}
                      onChange={e => changeDiscountType(e.target.value as '' | 'percentage' | 'fixed')}
                      className={inp}
                    >
                      <option value="">No Discount</option>
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed Amount</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      {formData.discountType === 'percentage' ? 'Discount (%)' : formData.discountType === 'fixed' ? 'Discount Amount' : 'Discount Value'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={!formData.discountType}
                      value={formData.discountValue}
                      onChange={e => update('discountValue', e.target.value)}
                      className={`${inp} ${!formData.discountType ? 'bg-slate-50 cursor-not-allowed' : ''}`}
                      placeholder={formData.discountType ? '0' : 'Select a discount type'}
                    />
                  </div>
                </div>
                {oc.discountError && <p className="text-xs text-red-600 mt-2">{oc.discountError}</p>}
                <p className="text-xs text-slate-500 mt-2">
                  The discount applies to the Product/Component subtotal only (not Packing or Freight) and is shared across lines in proportion to their value before GST is calculated.
                </p>
              </Card>

              {formData.lineItems.map((item, idx) => (
                <Card key={idx} className="p-4 border border-slate-200">
                  {/* Row 0: Line Item Type + Standard / Customized */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Line Item Type</label>
                      <select
                        value={item.lineType === 'component' ? 'component' : 'product'}
                        onChange={e => setLineKind(idx, e.target.value as 'product' | 'component', 'standard')}
                        className={inp}
                      >
                        <option value="product">Product (Product Master)</option>
                        <option value="component">Component (Inventory Master)</option>
                      </select>
                    </div>
                    {item.lineType !== 'component' && (
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Product Kind</label>
                        <select
                          value={item.productKind === 'customized' ? 'customized' : 'standard'}
                          onChange={e => setLineKind(idx, 'product', e.target.value as 'standard' | 'customized')}
                          className={inp}
                        >
                          <option value="standard">Standard</option>
                          <option value="customized">Customized</option>
                        </select>
                      </div>
                    )}
                    {item.quotedItemId && item.quotedItemId !== item.productCode && (
                      <div className="flex items-end">
                        <p className="text-xs text-slate-500 pb-2">Quoted Item ID: <span className="font-semibold">{item.quotedItemId}</span></p>
                      </div>
                    )}
                  </div>

                  {item.lineType === 'component' ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Component Item ID</label>
                        <MasterItemSelect
                          options={inventoryOptions}
                          value={item.productCode}
                          placeholder="Search Inventory Master…"
                          className={inp}
                          onOpen={() => setInventoryNeeded(true)}
                          onSelect={o => patchLineItem(idx, {
                            productCode: o.item_id,
                            productName: o.description,
                            productDescription: o.description,
                            uom: o.unit || 'Nos',
                            hsnCode: o.hsn_code,
                            ...masterRates(o),
                            ...(o.selling_rate !== null && o.selling_rate !== undefined && Number(o.selling_rate) > 0
                              ? { rate: Number(o.selling_rate) }
                              : {}),
                          })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Component Name</label>
                        <input type="text" value={item.productName} readOnly className={`${inp} bg-slate-50`} placeholder="Auto-filled from Inventory Master" />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Description</label>
                        <input
                          type="text"
                          value={item.productDescription}
                          onChange={e => updateLineItem(idx, 'productDescription', e.target.value)}
                          className={inp}
                          placeholder="Optional description"
                        />
                      </div>
                    </div>
                  ) : item.productKind === 'customized' ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Source Standard Product</label>
                        {item.customConfigId ? (
                          <input
                            type="text"
                            readOnly
                            value={`${item.sourceProductCode || '—'}${item.sourceProductName ? ` — ${item.sourceProductName}` : ''}`}
                            className={`${inp} bg-blue-50 border-blue-300`}
                          />
                        ) : (
                          <SearchableProductSelect
                            options={productOptions}
                            value={item.sourceProductCode ?? ''}
                            displayField="product_code"
                            placeholder="Search standard product…"
                            className={inp}
                            onChange={newValue => {
                              const selected = productOptions.find(p => p.product_code === newValue)
                              patchLineItem(idx, {
                                sourceProductCode: newValue,
                                ...(selected ? masterRates(selected) : {}),
                                sourceProductName: selected ? selected.product_name : '',
                                productName: selected ? selected.product_name : item.productName,
                                uom: selected ? selected.uom : item.uom,
                                hsnCode: selected ? (selected.hsn_code ?? '') : item.hsnCode,
                                productDescription: selected && !item.productDescription ? (selected.product_description ?? '') : item.productDescription,
                              })
                            }}
                          />
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Customized Item ID</label>
                        <CustomizedItemPicker
                          value={item.productCode}
                          hasSelectedConfig={Boolean(item.customConfigId)}
                          conflict={Boolean(item.idConflict)}
                          className={inp}
                          onPatch={patch => patchLineItem(idx, patch)}
                        />
                        {item.idConflict && (
                          <p className="text-xs text-red-600 mt-1">This Customized Item ID already exists. Select the existing configuration from the list or use a different ID.</p>
                        )}
                        {item.customConfigId && item.customConfigSource && (
                          <p className="text-xs text-slate-500 mt-1">Saved configuration from {item.customConfigSource}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Description</label>
                        <input
                          type="text"
                          value={item.productDescription}
                          onChange={e => updateLineItem(idx, 'productDescription', e.target.value)}
                          className={inp}
                          placeholder="Customization description"
                        />
                      </div>
                    </div>
                  ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Product Code</label>
                      <SearchableProductSelect
                        options={productOptions}
                        value={item.productCode}
                        displayField="product_code"
                        placeholder="Search by code or name…"
                        className={inp}
                        onChange={newValue => {
                          const selected = productOptions.find(p => p.product_code === newValue)
                          const items = formData.lineItems.map((li, i) => {
                            if (i !== idx) return li
                            return {
                              ...li,
                              productCode: newValue,
                              ...(selected ? masterRates(selected) : {}),
                              productName: selected ? selected.product_name : li.productName,
                              uom: selected ? selected.uom : li.uom,
                              productDescription: selected ? (selected.product_description ?? '') : li.productDescription,
                              hsnCode: selected ? (selected.hsn_code ?? '') : li.hsnCode,
                            }
                          })
                          update('lineItems', items)
                        }}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Product Name</label>
                      <SearchableProductSelect
                        options={productOptions}
                        value={item.productName}
                        displayField="product_name"
                        placeholder="Search by name or code…"
                        className={inp}
                        onChange={newValue => {
                          const selected = productOptions.find(p => p.product_name === newValue)
                          const items = formData.lineItems.map((li, i) => {
                            if (i !== idx) return li
                            return {
                              ...li,
                              productName: newValue,
                              ...(selected ? masterRates(selected) : {}),
                              productCode: selected ? selected.product_code : li.productCode,
                              uom: selected ? selected.uom : li.uom,
                              productDescription: selected ? (selected.product_description ?? '') : li.productDescription,
                              hsnCode: selected ? (selected.hsn_code ?? '') : li.hsnCode,
                            }
                          })
                          update('lineItems', items)
                        }}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Description</label>
                      <input
                        type="text"
                        value={item.productDescription}
                        onChange={e => updateLineItem(idx, 'productDescription', e.target.value)}
                        className={`${inp} ${productOptions.find(p => p.product_code === item.productCode) ? 'bg-blue-50 border-blue-300' : ''}`}
                        placeholder="Optional description"
                        title={productOptions.find(p => p.product_code === item.productCode) ? 'Auto-filled from product master' : ''}
                      />
                    </div>
                  </div>
                  )}
                  {/* Row 2: Qty, UOM (auto-filled), Rate, HSN Code (auto-filled) */}
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Qty</label>
                      <input type="number" value={item.quantity} min="0" onChange={e => updateLineItem(idx, 'quantity', parseFloat(e.target.value) || 0)} className={inp} />
                      {(item.productCode ?? '').trim() && (() => {
                        const s = stockData?.stock?.[(item.productCode ?? '').trim()]
                        if (s) {
                          return (
                            <p className="text-xs text-slate-500 mt-1">
                              Current Stock: <span className="font-semibold text-slate-700">{s.currentStock}</span> {s.uom ?? item.uom}
                            </p>
                          )
                        }
                        return (
                          <p className="text-xs text-slate-400 mt-1">
                            {stockLoading ? 'Checking stock…' : 'Stock not available'}
                          </p>
                        )
                      })()}
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">UOM</label>
                      <input
                        type="text"
                        value={item.uom}
                        readOnly
                        className={`${inp} bg-slate-50 cursor-not-allowed`}
                        placeholder="Nos"
                        title="UOM comes from the selected master record"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">HSN Code</label>
                      <input
                        type="text"
                        value={item.hsnCode}
                        onChange={e => updateLineItem(idx, 'hsnCode', e.target.value)}
                        className={`${inp} ${productOptions.find(p => p.product_code === item.productCode) ? 'bg-blue-50 border-blue-300' : ''}`}
                        placeholder="HSN code"
                        title={productOptions.find(p => p.product_code === item.productCode) ? 'Auto-filled from product master' : ''}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Rate (₹)</label>
                      <input type="number" value={item.rate} min="0" onChange={e => updateLineItem(idx, 'rate', parseFloat(e.target.value) || 0)} className={inp} />
                    </div>
                    <div className="flex items-end">
                      <div className="flex-1">
                        <label className="text-xs font-semibold text-slate-600">Total</label>
                        <div className={`${inp} bg-slate-50 cursor-not-allowed font-semibold text-slate-900`}>
                          ₹{item.totalValue.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  </div>
                  {(() => {
                    const r = oc.lines[idx]
                    return (
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-3">
                        {formData.taxType === 'interstate' ? (
                          <div>
                            <label className="text-xs font-semibold text-slate-600">IGST %</label>
                            <input type="number" min="0" step="any" value={item.igstRate ?? ''} onChange={e => updateLineItem(idx, 'igstRate', e.target.value)} className={inp} placeholder="0" />
                          </div>
                        ) : (
                          <>
                            <div>
                              <label className="text-xs font-semibold text-slate-600">CGST %</label>
                              <input type="number" min="0" step="any" value={item.cgstRate ?? ''} onChange={e => updateLineItem(idx, 'cgstRate', e.target.value)} className={inp} placeholder="0" />
                            </div>
                            <div>
                              <label className="text-xs font-semibold text-slate-600">SGST %</label>
                              <input type="number" min="0" step="any" value={item.sgstRate ?? ''} onChange={e => updateLineItem(idx, 'sgstRate', e.target.value)} className={inp} placeholder="0" />
                            </div>
                          </>
                        )}
                        <div>
                          <label className="text-xs font-semibold text-slate-600">Taxable After Discount</label>
                          <div className={`${inp} bg-slate-50 cursor-not-allowed`}>₹{money(r?.taxableAfterDiscount ?? 0)}</div>
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-600">
                            {formData.taxType === 'interstate' ? 'IGST Amount' : 'CGST + SGST Amount'}
                          </label>
                          <div className={`${inp} bg-slate-50 cursor-not-allowed`}>
                            ₹{money(r ? r.cgstAmount + r.sgstAmount + r.igstAmount : 0)}
                          </div>
                        </div>
                      </div>
                    )
                  })()}
                  <div className="mb-3">
                    <label className="text-xs font-semibold text-slate-600">Line Comments</label>
                    <input
                      type="text"
                      value={item.comments ?? ''}
                      onChange={e => updateLineItem(idx, 'comments', e.target.value)}
                      className={inp}
                      placeholder="Comments for this line only"
                    />
                  </div>
                  <div className="flex items-center justify-end">
                    {formData.lineItems.length > 1 && (
                      <button onClick={() => removeLineItem(idx)} className="text-red-500 hover:text-red-700 flex items-center gap-1 text-xs">
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    )}
                  </div>
                </Card>
              ))}

              {/* Extra Charges — separate from lines and never discounted */}
              <Card className="p-4 border border-slate-200 space-y-3">
                <h3 className="text-base font-bold text-slate-900">Extra Charges</h3>
                {([
                  { key: 'packing', label: 'Packing Charges', result: oc.packing },
                  { key: 'freight', label: 'Freight Charges', result: oc.freight },
                ] as const).map(({ key, label, result }) => {
                  const amountKey = `${key}Charges` as 'packingCharges' | 'freightCharges'
                  const cgstKey = `${key}CgstRate` as 'packingCgstRate' | 'freightCgstRate'
                  const sgstKey = `${key}SgstRate` as 'packingSgstRate' | 'freightSgstRate'
                  const igstKey = `${key}IgstRate` as 'packingIgstRate' | 'freightIgstRate'
                  return (
                    <div key={key} className="grid grid-cols-2 md:grid-cols-5 gap-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-600">{label} (₹)</label>
                        <input type="number" min="0" step="any" value={formData[amountKey]} onChange={e => update(amountKey, e.target.value)} className={inp} placeholder="0" />
                      </div>
                      {formData.taxType === 'interstate' ? (
                        <div>
                          <label className="text-xs font-semibold text-slate-600">IGST %</label>
                          <input type="number" min="0" step="any" value={formData[igstKey]} onChange={e => update(igstKey, e.target.value)} className={inp} placeholder="0" />
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className="text-xs font-semibold text-slate-600">CGST %</label>
                            <input type="number" min="0" step="any" value={formData[cgstKey]} onChange={e => update(cgstKey, e.target.value)} className={inp} placeholder="0" />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-slate-600">SGST %</label>
                            <input type="number" min="0" step="any" value={formData[sgstKey]} onChange={e => update(sgstKey, e.target.value)} className={inp} placeholder="0" />
                          </div>
                        </>
                      )}
                      <div>
                        <label className="text-xs font-semibold text-slate-600">
                          {formData.taxType === 'interstate' ? 'IGST Amount' : 'CGST + SGST Amount'}
                        </label>
                        <div className={`${inp} bg-slate-50 cursor-not-allowed`}>
                          ₹{money(result.cgstAmount + result.sgstAmount + result.igstAmount)}
                        </div>
                      </div>
                    </div>
                  )
                })}
                <p className="text-xs text-slate-500">Blank amounts are treated as zero. Extra Charges are not included in the discount.</p>
              </Card>

              {/* Amount Summary — read-only */}
              <Card className="p-4 border border-slate-200">
                <h3 className="text-base font-bold text-slate-900 mb-3">Amount Summary</h3>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">Product/Component Subtotal</dt>
                    <dd className="font-semibold text-slate-900">₹{money(oc.subtotal)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">
                      Discount
                      {formData.discountType === 'percentage' && formData.discountValue !== '' ? ` (${formData.discountValue}%)` : ''}
                      {formData.discountType === 'fixed' && formData.discountValue !== '' ? ' (Fixed Amount)' : ''}
                    </dt>
                    <dd className="font-semibold text-slate-900">-₹{money(oc.discountAmount)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">Product/Component Taxable Amount After Discount</dt>
                    <dd className="font-semibold text-slate-900">₹{money(oc.taxableAfterDiscount)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">Packing Charges</dt>
                    <dd className="font-semibold text-slate-900">₹{money(oc.packing.amount)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">Freight Charges</dt>
                    <dd className="font-semibold text-slate-900">₹{money(oc.freight.amount)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-t border-slate-200 pt-2">
                    <dt className="text-slate-700 font-semibold">Total Taxable Amount (incl. Extra Charges)</dt>
                    <dd className="font-bold text-slate-900">₹{money(oc.totalTaxable)}</dd>
                  </div>
                  {oc.interstate ? (
                    <div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-slate-600">IGST</dt>
                        <dd className="font-semibold text-slate-900">₹{money(oc.igstTotal)}</dd>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">IGST in words: {oc.words.igst}</p>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-slate-600">CGST</dt>
                          <dd className="font-semibold text-slate-900">₹{money(oc.cgstTotal)}</dd>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">CGST in words: {oc.words.cgst}</p>
                      </div>
                      <div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-slate-600">SGST</dt>
                          <dd className="font-semibold text-slate-900">₹{money(oc.sgstTotal)}</dd>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">SGST in words: {oc.words.sgst}</p>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between gap-4 border-t border-slate-200 pt-2">
                    <dt className="text-slate-600">Grand Total Before Round Off</dt>
                    <dd className="font-semibold text-slate-900">₹{money(oc.grandTotalBeforeRoundOff)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">Round-off Adjustment</dt>
                    <dd className="font-semibold text-slate-900">{signedMoney(oc.roundOffAdjustment)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-2">
                    <dt className="flex items-center gap-3 text-slate-900 font-semibold">
                      Grand Total
                      <select
                        aria-label="Round Off"
                        value={isInr ? formData.roundOffMode : 'none'}
                        disabled={!isInr}
                        onChange={e => update('roundOffMode', e.target.value as OcRoundOffMode)}
                        className="border border-slate-300 rounded-md px-2 py-1 text-xs font-normal text-slate-700 bg-white disabled:bg-slate-50"
                        title={isInr ? 'Round Off' : 'Whole-rupee rounding applies to INR orders only'}
                      >
                        <option value="none">{OC_ROUND_OFF_LABELS.none}</option>
                        <option value="down">{OC_ROUND_OFF_LABELS.down}</option>
                        <option value="up">{OC_ROUND_OFF_LABELS.up}</option>
                      </select>
                    </dt>
                    <dd className="text-lg font-bold text-slate-900">₹{money(oc.grandTotal)}</dd>
                  </div>
                  <p className="text-xs text-slate-500">Grand Total in words: {oc.words.total}</p>
                </dl>
              </Card>
              {ocAmountError && <p className="text-sm text-red-600">{ocAmountError}</p>}
            </div>
          )}

          {/* ─ Tab 3: Delivery ─ */}
          {currentTab === 3 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Delivery Information</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Required Delivery Date</label>
                  <input type="date" value={formData.requiredDeliveryDate} onChange={e => update('requiredDeliveryDate', e.target.value)} className={inp} />
                </div>
                <div>
                  <label className={lbl}>Delivery Priority</label>
                  <select value={formData.deliveryPriority} onChange={e => update('deliveryPriority', e.target.value as OrderFormData['deliveryPriority'])} className={inp}>
                    <option value="normal">Normal</option>
                    <option value="urgent">Urgent</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className={lbl}>Project Name</label>
                  <input type="text" value={formData.projectName} onChange={e => update('projectName', e.target.value)} className={inp} placeholder="Project name (if applicable)" />
                </div>
              </div>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={formData.partialDispatchAllowed} onChange={e => update('partialDispatchAllowed', e.target.checked)} className="w-4 h-4 accent-blue-600" />
                <span className="text-sm font-semibold text-slate-700">Partial Dispatch Allowed</span>
              </label>
            </div>
          )}

          {/* ─ Tab 4: Payment ─ */}
          {currentTab === 4 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Payment Terms</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Advance Percentage (%)</label>
                  <input
                    type="number" min="0" max="100"
                    value={formData.advancePercentage || ''}
                    onChange={e => {
                      const pct = parseFloat(e.target.value) || 0
                      update('advancePercentage', pct)
                    }}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>Advance Amount</label>
                  <input type="number" value={advanceAmountValue} readOnly className={`${inp} bg-slate-100 cursor-not-allowed`} />
                  <p className="text-xs text-slate-500 mt-1">{formData.currency} {money(advanceAmountValue)} (of Products total {money(oc.grandTotal)})</p>
                </div>
                <div>
                  <label className={lbl}>Credit Days</label>
                  <input
                    type="number" min="0"
                    value={formData.creditDays}
                    onChange={e => update('creditDays', e.target.value)}
                    className={inp}
                    placeholder="Leave blank if not applicable"
                  />
                </div>
                <div>
                  <label className={lbl}>Payment Terms</label>
                  <PaymentTermsInput
                    value={formData.paymentTerms}
                    options={paymentTermOptions}
                    onChange={v => update('paymentTerms', v)}
                    selectClassName={`${inp} mb-1.5`}
                    inputClassName={inp}
                    placeholder="e.g. 50% Advance, 50% Before Dispatch"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ─ Tab 5: Logistics ─ */}
          {currentTab === 5 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Logistics Terms</h2>

              <div>
                <label className={lbl}>Select Logistics Provider</label>
                <select
                  value={selectedLogisticsCode}
                  onChange={e => {
                    const code = e.target.value
                    setSelectedLogisticsCode(code)
                    const selected = logisticsOptions.find(p => p.code === code)
                    if (!selected) return
                    setFormData(prev => ({
                      ...prev,
                      logisticsProviderCode: selected.code,
                      logisticsProviderName: selected.name,
                      transportMode: selected.mode_of_operation ?? prev.transportMode,
                      logisticsContactPerson: selected.contact_person ?? '',
                      logisticsPhone: selected.phone ?? '',
                      logisticsEmail: selected.email ?? '',
                    }))
                  }}
                  className={`${inp} border-cyan-300 bg-cyan-50`}
                >
                  <option value="">— Select a logistics provider from master (optional) —</option>
                  {logisticsOptions.map(p => (
                    <option key={p.id} value={p.code}>{p.code} — {p.name}</option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 mt-1">Selecting a provider auto-fills the fields below. You can still edit them.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Freight Responsibility</label>
                  <select value={formData.freightScope} onChange={e => update('freightScope', e.target.value as OrderFormData['freightScope'])} className={inp}>
                    {OC_FREIGHT_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={lbl}>Insurance Responsibility</label>
                  <select value={formData.insuranceScope} onChange={e => update('insuranceScope', e.target.value as OrderFormData['insuranceScope'])} className={inp}>
                    <option value="customer">Customer Scope</option>
                    <option value="vithram">Vithram Scope</option>
                  </select>
                </div>
                <div>
                  <label className={lbl}>Dispatch Location</label>
                  <input type="text" value={formData.dispatchLocation} onChange={e => update('dispatchLocation', e.target.value)} className={inp} placeholder="Dispatch location" />
                </div>
                <div>
                  <label className={lbl}>Transport Mode</label>
                  <input type="text" value={formData.transportMode} onChange={e => update('transportMode', e.target.value)} className={inp} placeholder="Road / Rail / Air / Sea" />
                </div>
              </div>

              <h3 className="text-base font-bold text-slate-800">Logistics Provider Contact</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Provider Name</label>
                  <input type="text" value={formData.logisticsProviderName} onChange={e => update('logisticsProviderName', e.target.value)} className={inp} placeholder="Logistics provider name" />
                </div>
                <div>
                  <label className={lbl}>Contact Person</label>
                  <input type="text" value={formData.logisticsContactPerson} onChange={e => update('logisticsContactPerson', e.target.value)} className={inp} placeholder="Contact person" />
                </div>
                <div>
                  <label className={lbl}>Phone</label>
                  <input type="tel" value={formData.logisticsPhone} onChange={e => update('logisticsPhone', e.target.value)} className={inp} placeholder="Phone number" />
                </div>
                <div>
                  <label className={lbl}>Email</label>
                  <input type="email" value={formData.logisticsEmail} onChange={e => update('logisticsEmail', e.target.value)} className={inp} placeholder="Email" />
                </div>
              </div>
            </div>
          )}

          {/* ─ Tab 6: Technical ─ */}
          {currentTab === 6 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Technical Information</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Product Type</label>
                  <input type="text" value={formData.productType} onChange={e => update('productType', e.target.value)} className={inp} placeholder="Pump / Motor / Assembly etc." />
                </div>
                <div>
                  <label className={lbl}>Pump Type</label>
                  <input type="text" value={formData.pumpType} onChange={e => update('pumpType', e.target.value)} className={inp} placeholder="Centrifugal / Reciprocating / Gear etc." />
                </div>
                <div>
                  <label className={lbl}>Material Grade</label>
                  <input type="text" value={formData.materialGrade} onChange={e => update('materialGrade', e.target.value)} className={inp} placeholder="SS304 / SS316 / Carbon Steel etc." />
                </div>
                <div>
                  <label className={lbl}>Pressure Rating</label>
                  <input type="text" value={formData.pressureRating} onChange={e => update('pressureRating', e.target.value)} className={inp} placeholder="Bar / PSI rating" />
                </div>
              </div>
              <div>
                <label className={lbl}>Special Requirements</label>
                <textarea value={formData.specialRequirements} onChange={e => update('specialRequirements', e.target.value)} rows={3} className={inp} placeholder="Any special requirements or modifications" />
              </div>
              <div>
                <label className={lbl}>Customer Specifications</label>
                <textarea value={formData.customerSpecifications} onChange={e => update('customerSpecifications', e.target.value)} rows={3} className={inp} placeholder="Customer specific technical specifications" />
              </div>

              <h3 className="text-base font-bold text-slate-800">Manufacturing Complexity</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Product Category</label>
                  <select value={formData.productCategory} onChange={e => update('productCategory', e.target.value as OrderFormData['productCategory'])} className={inp}>
                    <option value="new">New Product</option>
                    <option value="repeat">Repeat Product</option>
                    <option value="standard">Standard Product</option>
                    <option value="custom">Custom Product</option>
                  </select>
                </div>
                <div>
                  <label className={lbl}>Number of Components</label>
                  <input type="number" min="0" value={formData.numberOfComponents || ''} onChange={e => update('numberOfComponents', parseInt(e.target.value) || 0)} className={inp} />
                </div>
                <div>
                  <label className={lbl}>Estimated Work Centers</label>
                  <input type="number" min="0" value={formData.estimatedWorkCentres || ''} onChange={e => update('estimatedWorkCentres', parseInt(e.target.value) || 0)} className={inp} />
                </div>
                <div>
                  <label className={lbl}>Estimated Production Hours</label>
                  <input type="number" min="0" value={formData.estimatedProductionHours || ''} onChange={e => update('estimatedProductionHours', parseInt(e.target.value) || 0)} className={inp} />
                </div>
                <div>
                  <label className={lbl}>Estimated Material Cost (₹)</label>
                  <input type="number" min="0" value={formData.estimatedMaterialCost || ''} onChange={e => update('estimatedMaterialCost', parseInt(e.target.value) || 0)} className={inp} />
                </div>
              </div>

              <h3 className="text-base font-bold text-slate-800">Internal Assignment</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Sales Owner</label>
                  <input type="text" value={formData.salesOwner} onChange={e => update('salesOwner', e.target.value)} className={inp} placeholder="Sales team owner" />
                </div>
                <div>
                  <label className={lbl}>Project Owner</label>
                  <input type="text" value={formData.projectOwner} onChange={e => update('projectOwner', e.target.value)} className={inp} placeholder="Project owner" />
                </div>
                <div>
                  <label className={lbl}>Planning Owner</label>
                  <input type="text" value={formData.planningOwner} onChange={e => update('planningOwner', e.target.value)} className={inp} placeholder="Planning owner" />
                </div>
                <div>
                  <label className={lbl}>Engineering Owner</label>
                  <input type="text" value={formData.engineeringOwner} onChange={e => update('engineeringOwner', e.target.value)} className={inp} placeholder="Engineering owner" />
                </div>
              </div>
            </div>
          )}

          {/* ─ Tab 7: Documents ─ */}
          {currentTab === 7 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Document Uploads</h2>
              <p className="text-sm text-slate-500">Upload supporting documents. Files are saved immediately on selection.</p>
              {carryingAttachments && (
                <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Copying attachments from the selected quotation...
                </div>
              )}
              {attachmentCarryNote && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">{attachmentCarryNote}</div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {DOC_TYPES.map(docType => {
                  const filesForType = uploadedFiles.filter(f => f.docType === docType)
                  return (
                    <div key={docType} className="border border-slate-200 rounded-lg p-4 space-y-3">
                      <p className="text-sm font-semibold text-slate-800">{docType}</p>

                      {/* Existing uploads for this type */}
                      {filesForType.map(f => (
                        <div key={f.filePath || f.fileName} className="flex items-center gap-2 text-xs bg-slate-50 rounded p-2">
                          {f.uploading ? (
                            <Loader2 className="w-4 h-4 text-blue-500 animate-spin flex-shrink-0" />
                          ) : f.error ? (
                            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-green-600 flex-shrink-0" />
                          )}
                          <span className="flex-1 truncate text-slate-700">{f.fileName}</span>
                          {f.fromQuotationId && <span className="text-[10px] text-blue-600 whitespace-nowrap">From quotation</span>}
                          {!f.uploading && (
                            <span className="text-slate-400 whitespace-nowrap">{formatBytes(f.fileSize)}</span>
                          )}
                          {f.error && <span className="text-red-500 text-xs">{f.error}</span>}
                          {!f.uploading && !f.error && (
                            <button onClick={() => removeFile(f.filePath)} className="text-slate-400 hover:text-red-500 ml-1">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}

                      {/* Upload zone */}
                      <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-lg p-4 cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors">
                        <Upload className="w-5 h-5 text-slate-400" />
                        <span className="text-xs text-slate-500">Click to upload</span>
                        <input
                          type="file"
                          className="sr-only"
                          multiple
                          onChange={e => {
                            const files = Array.from(e.target.files ?? [])
                            files.forEach(file => handleFileSelect(docType, file))
                            e.target.value = ''
                          }}
                        />
                      </label>
                    </div>
                  )
                })}
              </div>

              {uploadedFiles.filter(f => !f.error).length > 0 && (
                <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800">
                  {uploadedFiles.filter(f => !f.error && !f.uploading).length} file(s) ready to attach to the order.
                </div>
              )}
            </div>
          )}

          {/* ─ Tab 8: Risk & Review ─ */}
          {currentTab === 8 && (
            <div className="space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Risk Assessment &amp; Order Review</h2>

              <div>
                <h3 className="text-base font-bold text-slate-800 mb-4">Risk Indicators</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {([
                    { field: 'newDesign', label: 'New Design?', desc: 'Product is being designed for the first time' },
                    { field: 'importedMaterial', label: 'Imported Material?', desc: 'Materials need to be imported' },
                    { field: 'criticalDelivery', label: 'Critical Delivery?', desc: 'Very tight delivery timeline' },
                    { field: 'customerOutstanding', label: 'Customer Outstanding?', desc: 'Customer has pending payments' },
                    { field: 'advancePending', label: 'Advance Pending?', desc: 'Advance payment not yet received' },
                  ] as const).map(({ field, label, desc }) => (
                    <label key={field} className="flex items-start gap-3 p-3 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={formData[field]}
                        onChange={e => update(field, e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-blue-600 flex-shrink-0"
                      />
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">{label}</p>
                        <p className="text-xs text-slate-500">{desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Order Summary */}
              <div className={`border-2 rounded-lg p-6 ${riskScore === 'high' ? 'bg-red-50 border-red-300' :
                riskScore === 'medium' ? 'bg-yellow-50 border-yellow-300' :
                  'bg-green-50 border-green-300'
                }`}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-slate-900">Order Summary</h3>
                  <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-bold ${riskScore === 'high' ? 'bg-red-100 text-red-700' :
                    riskScore === 'medium' ? 'bg-yellow-100 text-yellow-700' :
                      'bg-green-100 text-green-700'
                    }`}>
                    {riskScore === 'high' && <AlertTriangle className="w-4 h-4" />}
                    {riskScore === 'medium' && <AlertCircle className="w-4 h-4" />}
                    {riskScore === 'low' && <CheckCircle2 className="w-4 h-4" />}
                    {riskScore.toUpperCase()} RISK
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                  <div>
                    <p className="text-xs text-slate-500 uppercase">Order Value</p>
                    <p className="text-lg font-bold text-slate-900">₹{totalOrderValue.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 uppercase">Line Items</p>
                    <p className="text-lg font-bold text-slate-900">{formData.lineItems.length}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 uppercase">Delivery Date</p>
                    <p className="text-lg font-bold text-slate-900">
                      {formData.requiredDeliveryDate
                        ? new Date(formData.requiredDeliveryDate).toLocaleDateString('en-IN')
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 uppercase">Priority</p>
                    <Badge className={`text-xs font-bold ${formData.deliveryPriority === 'critical' ? 'bg-red-600' :
                      formData.deliveryPriority === 'urgent' ? 'bg-orange-500' :
                        'bg-green-600'
                      }`}>{formData.deliveryPriority}</Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-current border-opacity-20 text-sm">
                  <div>
                    <p className="text-slate-500 mb-0.5">Customer</p>
                    <p className="font-bold text-slate-900">{formData.customerName || '—'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 mb-0.5">PO Number</p>
                    <p className="font-bold text-slate-900">{formData.customerPONumber || '—'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 mb-0.5">Documents</p>
                    <p className="font-bold text-slate-900">{uploadedFiles.filter(f => !f.error && !f.uploading).length} file(s)</p>
                  </div>
                </div>
              </div>

              {submitError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {submitError}
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Navigation Buttons */}
        <div className="flex justify-between mt-6">
          <Button
            onClick={() => setCurrentTab(prev => Math.max(0, prev - 1))}
            variant="outline"
            disabled={currentTab === 0}
            className="gap-1 px-6"
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </Button>

          {currentTab === 8 ? (
            <Button
              onClick={handleCreateOrder}
              disabled={isSubmitting}
              className="bg-green-600 hover:bg-green-700 px-8 font-bold gap-2"
            >
              {isSubmitting ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> {amendOrderId ? 'Saving Amendment...' : 'Creating Order...'}</>
              ) : (
                amendOrderId ? 'Save Amendment' : 'Create Order'
              )}
            </Button>
          ) : (
            <Button
              onClick={() => setCurrentTab(prev => Math.min(prev + 1, 8))}
              className="bg-blue-600 hover:bg-blue-700 px-6 gap-1"
            >
              Next <ChevronRight className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
