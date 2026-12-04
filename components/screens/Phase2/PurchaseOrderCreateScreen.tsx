'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import {
  Calendar, Upload, Trash2, Download, FileText,
  Plus, ChevronDown, CheckCircle2, Clock,
  AlertCircle, Eye, X, Edit2, ShoppingCart, Loader2,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { formatPoFactoryDestination } from '@/lib/constants/po-factory-destination'
import {
  PO_ATTACHMENT_ACCEPT,
  PO_ATTACHMENT_BUCKET,
  PO_ATTACHMENT_LIMITS_TEXT,
  PO_ATTACHMENT_MAX_COUNT,
  formatFileSize,
  validateAttachmentFile,
  type PoAttachment,
} from '@/lib/po-attachments'
import { downloadPurchaseOrderPdf } from '@/lib/po-pdf'
import { PurchaseOrderItemPicker, type EligiblePoItem } from './PurchaseOrderItemPicker'
import {
  PurchaseOrderSupplierAddressPicker,
  formatSupplierAddress,
  type SupplierAddress,
} from './PurchaseOrderSupplierAddressPicker'

const fetcher = (url: string) => fetch(url).then(r => r.json())

const FREIGHT_TERMS = ['To Pay', 'Prepaid']
const PAYMENT_TERMS = ['Advance', '7 Days', '15 Days', '30 Days', '45 Days', '60 Days', '90 Days']
const PAYMENT_MODES = ['Bank Transfer', 'Cheque', 'DD', 'Cash', 'Online', 'LC', 'Credit Card']
const SUPPLIER_TYPES = ['Regular', 'Preferred', 'Occasional', 'Blacklisted']
const FACTORY_DESTINATION_TEXT = formatPoFactoryDestination()

const DIRECT_SOURCE = 'Direct/Manual Purchase'
const SOURCE_TYPES = [DIRECT_SOURCE, 'Customer Shortage', 'Stock Replenishment']
const AMENDABLE_STATUSES = ['Released', 'Partially Received']
const GRN_RECEIVABLE_STATUSES = ['Released', 'Partially Received']
const PO_HAS_GRN_MESSAGE = 'This PO has a created GRN and cannot be amended.'

interface CustomerShortageNeed {
  id: string; order_id: string; confirmation_id: string; bom_line_no: string;
  oc_line_index: number; item_code: string; item_name: string; uom: string; qty_to_order: number;
}

interface LineItem {
  id: string
  item_code: string
  item_description: string
  item_category?: string
  hsn_code?: string
  uom: string
  current_stock?: number
  po_qty: number
  rate: number
  tax_pct: number
  amount: number
  delivery_date: string
  shortage_need_id?: string
  stock_need_id?: string
}

interface ExtraCharge {
  id: string
  name: string
  amount: number
  gst_pct: number
}

const inr = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const chargeGst = (c: ExtraCharge) => (c.amount * c.gst_pct) / 100

const SUPPLY_TYPES = ['Within State', 'Interstate'] as const
type SupplyType = (typeof SUPPLY_TYPES)[number]
const fmtPct = (n: number) => String(Number(n.toFixed(2)))

// One combined GST % per row: Within State halves it into CGST + SGST, Interstate keeps it whole as IGST.
function gstSplitLabel(pct: number, supply: SupplyType | ''): string {
  if (!supply) return ''
  if (supply === 'Interstate') return `IGST ${fmtPct(pct)}%`
  return `CGST ${fmtPct(pct / 2)}% + SGST ${fmtPct(pct / 2)}%`
}

// Saved charge rows; older POs that only have fixed Freight / Other Charges amounts are shown as 0% GST rows.
function readExtraCharges(c: any): ExtraCharge[] {
  if (Array.isArray(c.extra_charges)) {
    return c.extra_charges.map((r: any) => ({
      id: typeof r?.id === 'string' && r.id ? r.id : crypto.randomUUID(),
      name: String(r?.name ?? ''),
      amount: Number(r?.amount) || 0,
      gst_pct: Number(r?.gst_pct) || 0,
    }))
  }
  const legacy: ExtraCharge[] = []
  if (Number(c.freight) > 0) legacy.push({ id: crypto.randomUUID(), name: 'Freight', amount: Number(c.freight), gst_pct: 0 })
  if (Number(c.other_charges) > 0) legacy.push({ id: crypto.randomUUID(), name: 'Other Charges', amount: Number(c.other_charges), gst_pct: 0 })
  return legacy
}

function SummaryRow({ label, value, strong, large }: { label: string; value: number; strong?: boolean; large?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${strong ? 'rounded-md bg-gray-50 px-2.5 py-1.5' : 'px-2.5'}`}>
      <span className={`text-xs ${strong ? 'font-semibold text-gray-700' : 'text-gray-500'}`}>{label}</span>
      <span
        className={`tabular-nums ${large ? 'text-lg font-bold text-blue-600' : strong ? 'text-sm font-bold text-gray-800' : 'text-sm font-medium text-gray-700'}`}
        aria-readonly="true"
      >
        {inr(value)}
      </span>
    </div>
  )
}

const ELIGIBLE_GROUPS = ['Raw Material', 'Bought-Out Component', 'Consumable', 'Packing Material']
const DUPLICATE_ITEM_MESSAGE = 'Item already added. Update the existing row.'

function snapshotAddress(a: SupplierAddress): SupplierAddress {
  return {
    id: a.id,
    label: a.label,
    address_line1: a.address_line1,
    address_line2: a.address_line2,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    country: a.country,
    is_default: a.is_default,
  }
}

interface HistoryRow {
  id: string
  event_at: string
  user_name: string | null
  action: string
  remarks: string | null
  amendment_no: number | null
}

function formatHistoryTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
}

export function PurchaseOrderCreateScreen() {
  // ── Section 1: PO Information ────────────────────────────────────────────
  const [poDate, setPoDate] = useState(new Date().toISOString().split('T')[0])
  const [priority, setPriority] = useState('Medium')
  const [poNumber, setPoNumber] = useState('')
  const [poNoMode, setPoNoMode] = useState<'auto' | 'manual'>('auto')
  const [manualPoNo, setManualPoNo] = useState('')
  const [manualPoNoChecked, setManualPoNoChecked] = useState('')

  // ── Section 2: Source Information ───────────────────────────────────────
  const [sourceType, setSourceType] = useState(DIRECT_SOURCE)
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [customerOrderNo, setCustomerOrderNo] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [bomLineNo, setBomLineNo] = useState('')
  const [selectedShortageNeedIds, setSelectedShortageNeedIds] = useState<string[]>([])
  const [selectedStockNeedId, setSelectedStockNeedId] = useState('')
  const [referenceNo, setReferenceNo] = useState('')
  const [purchaseReason, setPurchaseReason] = useState('')

  // ── Section 3: Component / Item Information ──────────────────────────────
  const [componentCode, setComponentCode] = useState('')
  const [componentName, setComponentName] = useState('')
  const [itemCategory, setItemCategory] = useState('')
  const [uom, setUom] = useState('')
  const [requiredQty, setRequiredQty] = useState<number>(0)
  const [availableQty, setAvailableQty] = useState<number>(0)
  const [shortageQty, setShortageQty] = useState<number>(0)
  const [poQty, setPoQty] = useState<number>(0)

  // ── Section 4: Supplier Information ─────────────────────────────────────
  const [selectedSupplierId, setSelectedSupplierId] = useState('')
  const [supplierCode, setSupplierCode] = useState('')
  const [supplierName, setSupplierName] = useState('')
  const [supplierType, setSupplierType] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [gstNo, setGstNo] = useState('')
  const [supplierAddressId, setSupplierAddressId] = useState('')
  const [supplierAddress, setSupplierAddress] = useState<SupplierAddress | null>(null)
  const [addressOptions, setAddressOptions] = useState<SupplierAddress[]>([])
  const [addressesLoading, setAddressesLoading] = useState(false)
  const [addressPickerOpen, setAddressPickerOpen] = useState(false)
  const supplierPickToken = useRef(0)

  // ── Section 5: Line Items ────────────────────────────────────────────────
  const [lineItems, setLineItems] = useState<LineItem[]>([])
  const [itemPickerRow, setItemPickerRow] = useState<string | null>(null)

  // ── Section 6: Price & Tax ───────────────────────────────────────────────
  const [extraCharges, setExtraCharges] = useState<ExtraCharge[]>([])
  // No default: a Draft may be saved without it, but release requires a choice.
  const [supplyType, setSupplyType] = useState<SupplyType | ''>('')

  // ── Section 7: Delivery & Payment ────────────────────────────────────────
  const [deliveryLocation, setDeliveryLocation] = useState('')
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('')
  const [freightTerms, setFreightTerms] = useState('To Pay')
  const [paymentTerms, setPaymentTerms] = useState('30 Days')
  const [paymentMode, setPaymentMode] = useState('Bank Transfer')
  const [advancePct, setAdvancePct] = useState<number>(0)
  const [remark, setRemark] = useState('')

  // ── Section 8: Attachments ───────────────────────────────────────────────
  const [attachments, setAttachments] = useState<PoAttachment[]>([])
  const [uploads, setUploads] = useState<{ key: string; name: string }[]>([])
  const [attachErr, setAttachErr] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ── Section 9: Terms & Conditions ───────────────────────────────────────
  const [terms, setTerms] = useState('')

  // ── Saving state ─────────────────────────────────────────────────────────
  const [saving, setSaving] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [savedPo, setSavedPo] = useState<string | null>(null)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const hydratedKey = useRef<string | null>(null)

  // ── Saved record (resume draft / view / amend) ───────────────────────────
  const router = useRouter()
  const searchParams = useSearchParams()
  const idParam = searchParams.get('id')
  const modeParam = searchParams.get('mode')
  const versionParam = searchParams.get('version')
  const poId = idParam ?? createdId
  const { data: detail, mutate: mutateDetail, error: detailError } = useSWR(
    poId ? `/api/purchase-orders/${poId}${versionParam ? `?version=${encodeURIComponent(versionParam)}` : ''}` : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  const isArchivedView = !!detail?.archivedVersion
  const recordStatus: string | null = !poId
    ? 'Draft'
    : (detail?.purchaseOrder?.status ?? (createdId === poId ? 'Draft' : null))
  const poStatus = recordStatus ?? 'Draft'
  const savedAmendmentNo = Number(detail?.purchaseOrder?.amendment_no ?? 0)
  const historyRows: HistoryRow[] = poId && Array.isArray(detail?.history) ? detail.history : []
  const isAmending =
    modeParam === 'amend' && !!detail?.amendmentDraft && AMENDABLE_STATUSES.includes(recordStatus ?? '')
  const canEdit = !isArchivedView && (recordStatus === 'Draft' || isAmending)
  const canRelease = !isArchivedView && (canEdit || recordStatus === 'Planned')
  const canAmend = !!poId && !isArchivedView && !isAmending && AMENDABLE_STATUSES.includes(recordStatus ?? '')

  // Delivery tracking (calculated by the API from created GRNs only)
  const delivery = !isArchivedView && poId ? detail?.delivery ?? null : null
  const amendBlockedByGrn = !!delivery?.has_created_grn
  const showCreateGrn = !!poId && !isArchivedView && !isAmending && GRN_RECEIVABLE_STATUSES.includes(recordStatus ?? '')
  const createGrnEnabled = showCreateGrn && !!delivery?.can_create_grn
  const showViewGrns = !!poId && !isArchivedView && !!(delivery?.has_created_grn || delivery?.has_grn_draft)
  const showDeliveryColumns = !!delivery && recordStatus !== 'Draft'
  const deliveryByItem = new Map<string, { previously_received: number; remaining: number }>(
    (delivery?.items ?? []).map((i: any) => [String(i.item_code ?? '').trim().toUpperCase(), i]),
  )
  const grnListHref = `/dashboard/grn?po_id=${poId ?? ''}&po_ref=${encodeURIComponent(String(detail?.purchaseOrder?.po_number ?? ''))}`

  // ── Data fetching ─────────────────────────────────────────────────────────
  const { data: ordersData } = useSWR('/api/orders', fetcher)
  const { data: shortageNeedsData, error: shortageNeedsError } = useSWR(
    sourceType === 'Customer Shortage' && selectedOrderId
      ? `/api/purchase-orders/customer-shortage-needs?order_id=${encodeURIComponent(selectedOrderId)}`
      : null, fetcher,
  )
  const shortageNeeds = ((shortageNeedsData?.needs ?? []) as CustomerShortageNeed[])
  const selectedNeeds = shortageNeeds.filter(n => selectedShortageNeedIds.includes(n.id))
  const {data:stockNeedData,error:stockNeedError}=useSWR(sourceType==='Stock Replenishment'?'/api/purchase-orders/stock-needs':null,fetcher)
  const stockNeeds=(stockNeedData?.needs||[]) as any[]
  const selectedStockNeed=stockNeeds.find((n:any)=>n.id===selectedStockNeedId)
  // The exact source link lives on each row; never infer linkage from Item Code.
  React.useEffect(()=>{
    if(!canEdit || sourceType!== 'Customer Shortage' || !shortageNeedsData)return
    setLineItems(prev=>{
      const bySource=new Map(prev.filter((r:any)=>r.shortage_need_id).map((r:any)=>[r.shortage_need_id,r]))
      return selectedShortageNeedIds.flatMap((selectedId)=>{
        const n:any=selectedNeeds.find(x=>x.id===selectedId)
        const old:any=bySource.get(selectedId)
        if(!n)return old?[old]:[] // Keep stale Draft row for explicit release-time rejection.
        return [old||{id:crypto.randomUUID(),shortage_need_id:n.id,item_code:n.item_code,item_description:n.item_name,
        item_category:n.item_category||'',hsn_code:n.hsn_code||'',uom:n.uom,current_stock:n.current_stock||0,
        po_qty:Number(n.qty_to_order),rate:0,tax_pct:n.gst_pct||0,amount:0,delivery_date:''}]
      })
    })
  // IDs determine selection, not changes to editable commercial fields.
  },[sourceType,selectedShortageNeedIds.join(','),shortageNeedsData,canEdit])
  React.useEffect(()=>{
    if(!canEdit || sourceType!=='Stock Replenishment' || !stockNeedData)return
    setLineItems(prev=>{
     if(!selectedStockNeedId)return []
     const n:any=selectedStockNeed
     if(!n)return prev
     const old:any=prev.find((r:any)=>r.stock_need_id===n.id)
     return [old||{id:crypto.randomUUID(),stock_need_id:n.id,item_code:n.item_code,item_description:n.item_name,
      item_category:n.item_category||'',hsn_code:n.hsn_code||'',uom:n.uom,current_stock:n.current_stock||0,
      po_qty:Number(n.qty_to_order),rate:0,tax_pct:n.gst_pct||0,amount:0,delivery_date:''}]
    })
  },[sourceType,selectedStockNeedId,stockNeedData,canEdit])
  const { data: partiesData } = useSWR('/api/admin/supplier-vendors', fetcher)
  const { data: eligibleData, isLoading: eligibleLoading } = useSWR(
    canEdit ? '/api/purchase-orders/eligible-items' : null,
    fetcher,
    { revalidateOnFocus: false },
  )

  const { data: poNoCheck } = useSWR(
    !poId && canEdit && poNoMode === 'manual' && manualPoNoChecked
      ? `/api/purchase-orders/check-number?po_number=${encodeURIComponent(manualPoNoChecked)}`
      : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  const manualPoNoDuplicate =
    poNoMode === 'manual' && !!poNoCheck?.exists && manualPoNoChecked === manualPoNo.trim()

  const orders = (ordersData?.orders ?? []) as any[]
  const eligibleItems = (eligibleData?.items ?? []) as EligiblePoItem[]
  const eligibleGroups = (eligibleData?.groups ?? ELIGIBLE_GROUPS) as string[]
  const suppliers = ((partiesData?.parties ?? []) as any[]).filter(
    p => p.party_type === 'supplier' && p.status === 'active' && p.approval_status === 'approved',
  )

  async function fetchSupplierAddresses(supplierId: string): Promise<SupplierAddress[]> {
    const res = await fetch(`/api/admin/supplier-vendors/${supplierId}/addresses`)
    const json = await res.json().catch(() => ({}))
    return res.ok && Array.isArray(json.addresses) ? (json.addresses as SupplierAddress[]) : []
  }

  // Selecting a supplier replaces every previous supplier detail, then loads its default address.
  async function handleSupplierSelect(id: string) {
    const token = ++supplierPickToken.current
    const s = id ? suppliers.find(p => p.id === id) : undefined
    setSelectedSupplierId(s ? id : '')
    setSupplierCode(s?.code ?? '')
    setSupplierName(s?.name ?? '')
    setSupplierType(s?.supplier_type ?? '')
    setGstNo(s?.gstin ?? '')
    setContactPerson(s?.contact_person ?? '')
    setPhone(s?.phone ?? '')
    setEmail(s?.email ?? '')
    setSupplierAddressId('')
    setSupplierAddress(null)
    setAddressOptions([])
    setAddressPickerOpen(false)
    if (!s) return

    setAddressesLoading(true)
    try {
      const list = await fetchSupplierAddresses(id)
      if (token !== supplierPickToken.current) return
      setAddressOptions(list)
      const def = list.find(a => a.is_default) ?? list[0]
      if (def) {
        setSupplierAddressId(def.id ?? '')
        setSupplierAddress(snapshotAddress(def))
      } else if (typeof s.address === 'string' && s.address.trim()) {
        // Address typed on the Supplier Master form (free text) when no saved locations exist.
        setSupplierAddress({
          label: null,
          address_line1: s.address.trim(),
          address_line2: null,
          city: null,
          state: null,
          pincode: null,
          country: null,
        })
      }
    } finally {
      if (token === supplierPickToken.current) setAddressesLoading(false)
    }
  }

  async function openAddressPicker() {
    if (!selectedSupplierId) return
    const token = supplierPickToken.current
    setAddressPickerOpen(true)
    setAddressesLoading(true)
    try {
      const list = await fetchSupplierAddresses(selectedSupplierId)
      if (token === supplierPickToken.current) setAddressOptions(list)
    } finally {
      if (token === supplierPickToken.current) setAddressesLoading(false)
    }
  }

  function handleAddressSelect(a: SupplierAddress) {
    setSupplierAddressId(a.id ?? '')
    setSupplierAddress(snapshotAddress(a))
    setAddressPickerOpen(false)
  }

  // Customer Shortage: selecting an OC autofills its order number and customer name
  function handleOrderSelect(id: string) {
    setSelectedOrderId(id)
    setSelectedShortageNeedIds([])
    setSelectedStockNeedId('')
    setLineItems([])
    const ord = orders.find((o: any) => o.id === id)
    setCustomerOrderNo(ord?.order_number ?? '')
    setCustomerName(ord?.customer_name ?? '')
  }

  // Changing the source type clears the previous reference and dependent values
  function handleSourceTypeChange(value: string) {
    setSourceType(value)
    setSelectedOrderId('')
    setSelectedShortageNeedIds([])
    setSelectedStockNeedId('')
    setLineItems([])
    setCustomerOrderNo('')
    setCustomerName('')
    setBomLineNo('')
    setReferenceNo('')
  }

  function applyContent(c: any) {
    setPoDate(String(c.po_date ?? '').slice(0, 10) || new Date().toISOString().split('T')[0])
    setPriority(c.priority || 'Medium')
    setSourceType(
      c.source_type === 'Customer Shortage' || c.source_type === 'Stock Replenishment' ? c.source_type : DIRECT_SOURCE,
    )
    setSelectedOrderId(c.order_id ?? '')
    setCustomerOrderNo(c.customer_order_no ?? '')
    setCustomerName(c.customer_name ?? '')
    setBomLineNo(c.bom_line_no ?? '')
    setSelectedShortageNeedIds(Array.isArray(c.selected_shortage_need_ids) ? c.selected_shortage_need_ids : [])
    setSelectedStockNeedId(c.stock_need_id ?? '')
    setReferenceNo(c.reference_no ?? '')
    setPurchaseReason(c.purchase_reason ?? '')
    setComponentCode(c.component_code ?? '')
    setComponentName(c.component_name ?? '')
    setItemCategory(c.item_category ?? '')
    setUom(c.uom ?? '')
    setRequiredQty(Number(c.required_qty) || 0)
    setAvailableQty(Number(c.available_qty) || 0)
    setShortageQty(Number(c.shortage_qty) || 0)
    setPoQty(Number(c.po_qty) || 0)
    supplierPickToken.current++
    setSelectedSupplierId(c.supplier_id ?? '')
    setSupplierCode(c.supplier_code ?? '')
    setSupplierName(c.supplier_name ?? '')
    setSupplierType(c.supplier_type ?? '')
    setContactPerson(c.contact_person ?? '')
    setPhone(c.phone ?? '')
    setEmail(c.email ?? '')
    setGstNo(c.gst_no ?? '')
    setSupplierAddressId(c.supplier_address_id ?? '')
    setSupplierAddress(c.supplier_address && typeof c.supplier_address === 'object' ? c.supplier_address : null)
    setAddressOptions([])
    setAddressPickerOpen(false)
    setLineItems(Array.isArray(c.line_items) ? c.line_items : [])
    setItemPickerRow(null)
    setExtraCharges(readExtraCharges(c))
    setSupplyType(c.supply_type === 'Within State' || c.supply_type === 'Interstate' ? c.supply_type : '')
    setDeliveryLocation(c.delivery_location ?? '')
    setExpectedDeliveryDate(String(c.expected_delivery_date ?? '').slice(0, 10))
    setFreightTerms(FREIGHT_TERMS.includes(c.freight_terms) ? c.freight_terms : 'To Pay')
    setPaymentTerms(c.payment_terms || '30 Days')
    setPaymentMode(c.payment_mode || 'Bank Transfer')
    setAdvancePct(Number(c.advance_payment_pct) || 0)
    setRemark(c.remark ?? '')
    setTerms(c.terms_conditions ?? '')
    setAttachments(
      Array.isArray(c.attachments)
        ? c.attachments.filter((a: any) => a && typeof a.path === 'string' && typeof a.id === 'string')
        : [],
    )
    setAttachErr(null)
  }

  // Load a saved PO (or its open amendment draft) into the form once per version
  useEffect(() => {
    const po = detail?.purchaseOrder
    if (!po) return
    const draft = detail?.amendmentDraft
    const amending = modeParam === 'amend' && !!draft && AMENDABLE_STATUSES.includes(po.status)
    const key = `${po.id}:${detail?.archivedVersion ? `v${po.amendment_no}` : amending ? `a${draft.id ?? ''}` : 'p'}`
    setPoNumber(po.po_number ?? '')
    if (hydratedKey.current === key) return
    hydratedKey.current = key
    applyContent(amending ? { ...po, ...(draft.content ?? {}) } : po)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, modeParam])

  // Computed price totals
  const basicAmount = lineItems.reduce((s, l) => s + l.amount, 0)
  const taxAmount = lineItems.reduce((s, l) => s + (l.amount * l.tax_pct / 100), 0)
  const itemTotalAfterTax = basicAmount + taxAmount
  const chargeSubtotal = extraCharges.reduce((s, c) => s + c.amount, 0)
  const chargeTaxAmount = extraCharges.reduce((s, c) => s + chargeGst(c), 0)
  const chargeTotalAfterTax = chargeSubtotal + chargeTaxAmount
  const totalPoAmount = itemTotalAfterTax + chargeTotalAfterTax
  // Display-only split of the same GST; the Grand Total never depends on Supply Type.
  const totalGst = taxAmount + chargeTaxAmount
  const advanceInvalid = !Number.isFinite(advancePct) || advancePct < 0 || advancePct > 100
  const advanceAmount = advanceInvalid ? 0 : (totalPoAmount * advancePct) / 100

  // ── Extra charge helpers ──────────────────────────────────────────────────
  function addExtraCharge() {
    setExtraCharges(prev => [...prev, { id: crypto.randomUUID(), name: '', amount: 0, gst_pct: 0 }])
  }

  function updateExtraCharge(id: string, patch: Partial<ExtraCharge>) {
    setExtraCharges(prev => prev.map(c => (c.id === id ? { ...c, ...patch } : c)))
  }

  function removeExtraCharge(id: string) {
    setExtraCharges(prev => prev.filter(c => c.id !== id))
  }

  // ── Line item helpers ─────────────────────────────────────────────────────
  // Always a blank row: nothing is copied from another row or from the header.
  function addLineItem() {
    const newItem: LineItem = {
      id: crypto.randomUUID(),
      item_code: '',
      item_description: '',
      item_category: '',
      hsn_code: '',
      uom: '',
      current_stock: 0,
      po_qty: 0,
      rate: 0,
      tax_pct: 0,
      amount: 0,
      delivery_date: '',
    }
    setLineItems(prev => [...prev, newItem])
  }

  // Returns an error message to keep the picker open, or null once the row is filled.
  function handlePickItem(item: EligiblePoItem): string | null {
    const rowId = itemPickerRow
    if (!rowId) return null
    const code = item.item_code.trim().toLowerCase()
    if (lineItems.some(l => l.id !== rowId && l.item_code.trim().toLowerCase() === code)) {
      return DUPLICATE_ITEM_MESSAGE
    }
    setLineItems(prev => prev.map(l => l.id !== rowId ? l : {
      ...l,
      item_code: item.item_code,
      item_description: item.item_name,
      item_category: item.item_category,
      hsn_code: item.hsn_code,
      uom: item.uom,
      current_stock: item.current_stock,
      tax_pct: item.gst_pct,
    }))
    setItemPickerRow(null)
    return null
  }

  function updateLineItem(id: string, field: keyof LineItem, value: any) {
    setLineItems(prev => prev.map(l => {
      if (l.id !== id) return l
      const updated = { ...l, [field]: value }
      if (field === 'po_qty' || field === 'rate') {
        updated.amount = updated.po_qty * updated.rate
      }
      return updated
    }))
  }

  function removeLineItem(id: string) {
    setLineItems(prev => prev.filter(l => l.id !== id))
  }

  // ── Attachments ───────────────────────────────────────────────────────────
  async function uploadOne(id: string, file: File): Promise<PoAttachment[]> {
    const prepRes = await fetch(`/api/purchase-orders/${id}/attachments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'prepare', name: file.name, size: file.size }),
    })
    const prep = await prepRes.json().catch(() => ({}))
    if (!prepRes.ok) throw new Error(prep.error ?? `"${file.name}" could not be uploaded.`)

    const { error: upErr } = await createClient()
      .storage.from(PO_ATTACHMENT_BUCKET)
      .uploadToSignedUrl(prep.path, prep.token, file)
    if (upErr) throw new Error(`"${file.name}" failed to upload: ${upErr.message}`)

    const confRes = await fetch(`/api/purchase-orders/${id}/attachments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm', fileId: prep.fileId, name: file.name }),
    })
    const conf = await confRes.json().catch(() => ({}))
    if (!confRes.ok) throw new Error(conf.error ?? `"${file.name}" could not be saved.`)
    return conf.attachments as PoAttachment[]
  }

  async function handleFiles(incoming: FileList | File[]) {
    const files = Array.from(incoming)
    if (!files.length || !canEdit) return
    setAttachErr(null)

    const problems: string[] = []
    const accepted: File[] = []
    let slots = PO_ATTACHMENT_MAX_COUNT - attachments.length - uploads.length
    for (const f of files) {
      const invalid = validateAttachmentFile(f.name, f.size)
      if (invalid) { problems.push(invalid); continue }
      if (slots <= 0) {
        problems.push(`"${f.name}" was not added. A purchase order can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.`)
        continue
      }
      slots--
      accepted.push(f)
    }
    if (!accepted.length) { setAttachErr(problems.join(' ')); return }

    let id: string
    try {
      id = poId ?? await persist()
    } catch (e: any) {
      setAttachErr(`Save the draft before attaching files: ${e.message}`)
      return
    }

    const batch = accepted.map(file => ({ key: crypto.randomUUID(), file }))
    setUploads(prev => [...prev, ...batch.map(b => ({ key: b.key, name: b.file.name }))])
    for (const { key, file } of batch) {
      try {
        setAttachments(await uploadOne(id, file))
      } catch (e: any) {
        problems.push(e.message ?? `"${file.name}" failed to upload.`)
      } finally {
        setUploads(prev => prev.filter(u => u.key !== key))
      }
    }
    if (problems.length) setAttachErr(problems.join(' '))
  }

  async function handleRemoveAttachment(a: PoAttachment) {
    if (!poId) return
    setAttachErr(null)
    const res = await fetch(`/api/purchase-orders/${poId}/attachments?fileId=${encodeURIComponent(a.id)}`, { method: 'DELETE' })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) { setAttachErr(json.error ?? 'Could not remove the attachment.'); return }
    setAttachments(json.attachments as PoAttachment[])
  }

  function attachmentDownloadUrl(a: PoAttachment) {
    return `/api/purchase-orders/${poId}/attachments?path=${encodeURIComponent(a.path)}&name=${encodeURIComponent(a.name)}`
  }

  // ── Save ──────────────────────────────────────────────────────────────────
  function buildBody() {
    const isShortage = sourceType === 'Customer Shortage'
    const isDirect = sourceType === DIRECT_SOURCE
    return {
        po_date: poDate, priority,
        source_type: sourceType,
        order_id: isShortage ? (selectedOrderId || undefined) : undefined,
        customer_order_no: isShortage ? customerOrderNo : '',
        customer_name: customerName,
        bom_line_no: isDirect ? '' : bomLineNo,
        selected_shortage_need_ids: isShortage ? selectedShortageNeedIds : [],
        stock_need_id: sourceType === 'Stock Replenishment' ? selectedStockNeedId : null,
        reference_no: isDirect ? referenceNo : '',
        purchase_reason: isDirect ? purchaseReason : '',
        component_code: componentCode, component_name: componentName,
        item_category: itemCategory, uom,
        required_qty: requiredQty, available_qty: availableQty,
        shortage_qty: shortageQty, po_qty: poQty,
        supplier_id: selectedSupplierId || undefined,
        supplier_address_id: supplierAddressId || undefined,
        supplier_address: supplierAddress ?? undefined,
        supplier_code: supplierCode, supplier_name: supplierName,
        supplier_type: supplierType, contact_person: contactPerson,
        phone, email, gst_no: gstNo,
        line_items: lineItems,
        currency: 'INR', exchange_rate: 1,
        basic_amount: basicAmount, tax_amount: taxAmount,
        extra_charges: extraCharges.map(c => ({
          id: c.id, name: c.name, amount: c.amount, gst_pct: c.gst_pct,
          gst_amount: chargeGst(c), total: c.amount + chargeGst(c),
        })),
        supply_type: supplyType || undefined,
        freight: 0, other_charges: 0, total_po_amount: totalPoAmount,
        expected_delivery_date: expectedDeliveryDate || null,
        delivery_location: FACTORY_DESTINATION_TEXT, freight_terms: freightTerms,
        payment_terms: paymentTerms, payment_mode: paymentMode,
        advance_payment_pct: advancePct, advance_amount: advanceAmount,
        remark, terms_conditions: terms,
        attachments,
    }
  }

  // Saves the Draft (or the open amendment draft) and returns the PO id
  // skipHistory: the save is only a step of a release, so "Saved Draft" is not logged separately
  async function persist(skipHistory = false): Promise<string> {
    if (!poDate) throw new Error('PO Date is required.')
    if (advanceInvalid) throw new Error('Advance Payment % must be between 0 and 100.')
    const body = buildBody()
    const historyQuery = skipHistory ? '?history=skip' : ''
    let res: Response
    if (poId && isAmending) {
      res = await fetch(`/api/purchase-orders/${poId}/amendment${historyQuery}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
    } else if (poId) {
      res = await fetch(`/api/purchase-orders${historyQuery}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: poId, ...body }),
      })
    } else {
      if (poNoMode === 'manual' && !manualPoNo.trim()) throw new Error('Enter a PO No. or switch back to Automatic.')
    if (manualPoNoDuplicate) throw new Error('This PO No. already belongs to another PO. Use a different number.')
      res = await fetch('/api/purchase-orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(poNoMode === 'manual' ? { ...body, po_number: manualPoNo.trim() } : body),
      })
    }
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error ?? 'Save failed.')

    if (poId) {
      if (json.po_number) { setPoNumber(json.po_number); setSavedPo(json.po_number) }
      else if (poNumber) setSavedPo(poNumber)
      return poId
    }
    const newId: string | undefined = json.purchaseOrder?.id ?? json.id
    if (!newId) throw new Error('Saved, but the PO id was not returned.')
    setPoNumber(json.po_number ?? '')
    setSavedPo(json.po_number ?? null)
    hydratedKey.current = `${newId}:p`
    setCreatedId(newId)
    router.replace(`/dashboard/purchase-order/create?id=${newId}`)
    return newId
  }

  async function handleSave() {
    setSaving(true)
    setSaveErr(null)
    setNotice(null)
    try {
      await persist()
      await mutateDetail()
    } catch (e: any) {
      setSaveErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleRelease() {
    setSaving(true)
    setSaveErr(null)
    setNotice(null)
    try {
      if (canEdit) {
        if (!poDate) throw new Error('PO Date is required.')
        if (!selectedSupplierId) {
          throw new Error('Select a supplier from Supplier Master before releasing the PO.')
        }
        if (sourceType === DIRECT_SOURCE && !purchaseReason.trim()) {
          throw new Error('Purchase Reason is required before releasing a Direct/Manual Purchase PO.')
        }
        if (!supplyType) {
          throw new Error('Select a Supply Type (Within State or Interstate) before releasing the PO.')
        }
      }
      const id = canEdit ? await persist(true) : (poId as string)
      const url = isAmending ? `/api/purchase-orders/${id}/amendment/release` : `/api/purchase-orders/${id}/release`
      const res = await fetch(url, { method: 'POST' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'Release failed.')
      setNotice(
        isAmending
          ? `Amendment ${json.purchaseOrder?.amendment_no ?? ''} released.`.replace('  ', ' ')
          : 'Purchase order released.',
      )
      await mutateDetail()
      if (isAmending) router.replace(`/dashboard/purchase-order/create?id=${id}`)
    } catch (e: any) {
      setSaveErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleStartAmendment() {
    if (!poId) return
    setSaving(true)
    setSaveErr(null)
    setNotice(null)
    try {
      const res = await fetch(`/api/purchase-orders/${poId}/amendment`, { method: 'POST' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'Could not start amendment.')
      await mutateDetail()
      router.replace(`/dashboard/purchase-order/create?id=${poId}&mode=amend`)
    } catch (e: any) {
      setSaveErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  // Downloads a PDF of the SAVED version (the open amendment draft while amending, or the archived
  // version being viewed), never unsaved form edits. No browser print dialog is used.
  async function handlePrint() {
    setSaveErr(null)
    setNotice(null)
    const po = detail?.purchaseOrder
    if (!poId || !po) {
      setSaveErr('Save the PO as a Draft before downloading.')
      return
    }
    const content: any = isAmending ? { ...po, ...(detail?.amendmentDraft?.content ?? {}) } : po
    const isDraftOutput = !isArchivedView && (isAmending || po.status === 'Draft')
    const amendmentNo = isAmending ? savedAmendmentNo + 1 : Number(po.amendment_no ?? 0)

    setDownloadingPdf(true)
    try {
      await downloadPurchaseOrderPdf({
        content,
        poNumber: String(po.po_number ?? ''),
        amendmentNo,
        isDraft: isDraftOutput,
      })
      if (canEdit) setNotice('Downloaded the last saved version. Unsaved edits are not included.')
    } catch (e: any) {
      setSaveErr(e?.message ? `Could not generate the PDF: ${e.message}` : 'Could not generate the PDF.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  const inputCls = 'w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white'
  const labelCls = 'block text-[11px] font-medium text-gray-500 mb-1'
  const sectionTitle = (n: string, t: string) => (
    <div className="col-span-full">
      <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide">{n}. {t}</h3>
    </div>
  )

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* ── Top bar ───────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between sticky top-0 z-20">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-gray-900">Purchase Order</h1>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded ${poStatus === 'Planned' ? 'bg-blue-100 text-blue-700' :
                poStatus === 'Draft' ? 'bg-gray-100 text-gray-600' :
                  'bg-green-100 text-green-700'
              }`}>{poStatus.toUpperCase()}</span>
            {poId && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                {isAmending ? `Amendment ${savedAmendmentNo + 1} (Draft)` : `Amendment ${savedAmendmentNo}`}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-0.5">Create a purchase order to buy components or items from supplier.</p>
        </div>
        <div className="flex items-center gap-2">
          {canRelease && (
            <button
              onClick={handleRelease}
              disabled={saving}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors"
            >
              <ShoppingCart size={13} /> Release PO
            </button>
          )}
          {showViewGrns && (
            <button
              onClick={() => router.push(grnListHref)}
              className="flex items-center gap-1.5 border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors"
            >
              <Eye size={13} /> View GRNs
            </button>
          )}
          {showCreateGrn && (
            <button
              onClick={() => router.push(`/dashboard/grn?new_for_po=${poId}`)}
              disabled={!createGrnEnabled || saving}
              title={createGrnEnabled ? undefined : 'All Item quantities have been received.'}
              className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors"
            >
              <FileText size={13} /> Create GRN
            </button>
          )}
          {canAmend && (
            <button
              onClick={() => (amendBlockedByGrn ? setSaveErr(PO_HAS_GRN_MESSAGE) : handleStartAmendment())}
              disabled={saving}
              aria-disabled={amendBlockedByGrn}
              title={amendBlockedByGrn ? PO_HAS_GRN_MESSAGE : undefined}
              className={`flex items-center gap-1.5 text-white text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors disabled:opacity-60 ${amendBlockedByGrn ? 'bg-blue-300 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
            >
              <Edit2 size={13} /> Amend PO
            </button>
          )}
        </div>
      </div>

      {savedPo && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-4 py-2">
          <CheckCircle2 size={14} /> Purchase Order <strong>{savedPo}</strong> saved successfully.
          <button onClick={() => setSavedPo(null)} className="ml-auto"><X size={12} /></button>
        </div>
      )}
      {saveErr && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2">
          <AlertCircle size={14} /> {saveErr}
          <button onClick={() => setSaveErr(null)} className="ml-auto"><X size={12} /></button>
        </div>
      )}

      {notice && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-4 py-2">
          <CheckCircle2 size={14} /> {notice}
          <button onClick={() => setNotice(null)} className="ml-auto"><X size={12} /></button>
        </div>
      )}
      {(detailError || detail?.error) && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2">
          <AlertCircle size={14} /> {detail?.error ?? 'Could not load this purchase order.'}
        </div>
      )}
      {delivery && !isAmending && amendBlockedByGrn && AMENDABLE_STATUSES.includes(recordStatus ?? '') && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2">
          <AlertCircle size={14} /> {PO_HAS_GRN_MESSAGE}
        </div>
      )}
      {isAmending && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2">
          <AlertCircle size={14} /> Editing an amendment draft. The last released version stays active for receipts until this amendment is released.
        </div>
      )}
      {isArchivedView && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-4 py-2">
          <Eye size={14} /> Amendment {savedAmendmentNo} (superseded) — view only. The PO number is unchanged; open the latest version from the list to continue.
        </div>
      )}
      {!canEdit && !isArchivedView && recordStatus && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-4 py-2">
          <Eye size={14} /> This purchase order is {recordStatus} and read-only.
        </div>
      )}

      {/* ── Form body ────────────────────────���────────────────────────────── */}
      <fieldset disabled={!canEdit} className="flex-1 p-6 space-y-4 min-w-0 border-0 m-0">

        {/* Row 1: Section 1 + 2 */}
        <div className="grid grid-cols-2 gap-4">
          {/* 1. PO Information */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">1. Purchase Order Information</h3>
            <div className="grid grid-cols-4 gap-x-4 gap-y-3">
              <div>
                <div className="flex items-center justify-between">
                  <label className={labelCls}>PO No.</label>
                  {!poId && canEdit && (
                    <div role="group" aria-label="PO number mode" className="inline-flex rounded border border-gray-300 overflow-hidden mb-1">
                      {(['auto', 'manual'] as const).map(m => (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={poNoMode === m}
                          onClick={() => setPoNoMode(m)}
                          className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${poNoMode === m ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                        >
                          {m === 'auto' ? 'Auto' : 'Manual'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {!poId && canEdit && poNoMode === 'manual' ? (
                  <>
                    <input
                      value={manualPoNo}
                      onChange={e => setManualPoNo(e.target.value)}
                      onBlur={() => setManualPoNoChecked(manualPoNo.trim())}
                      maxLength={40}
                      placeholder="Enter PO No."
                      className={`${inputCls} ${manualPoNoDuplicate ? 'border-red-400 focus:border-red-500' : ''}`}
                      aria-invalid={manualPoNoDuplicate}
                    />
                    {manualPoNoDuplicate && (
                      <p className="text-[10px] text-red-600 mt-0.5">This PO No. already belongs to another PO. Use a different number.</p>
                    )}
                  </>
                ) : (
                  <input readOnly value={poNumber || savedPo || 'Auto-generated'} className={`${inputCls} bg-gray-50 text-gray-400`} />
                )}
              </div>
              <div>
                <label className={labelCls}>PO Date</label>
                <div className="relative">
                  <input type="date" value={poDate} onChange={e => setPoDate(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Status</label>
                <input readOnly value={poStatus} className={`${inputCls} bg-gray-50`} />
              </div>
              <div>
                <label className={labelCls}>Priority</label>
                <select value={priority} onChange={e => setPriority(e.target.value)} className={inputCls}>
                  {['Low', 'Medium', 'High', 'Critical'].map(p => <option key={p}>{p}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* 2. Source Information */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">2. Source Information</h3>
            <div className="grid grid-cols-4 gap-x-4 gap-y-3">
              <div>
                <label className={labelCls}>Source Type</label>
                <select value={sourceType} onChange={e => handleSourceTypeChange(e.target.value)} className={`${inputCls} w-full min-w-0 truncate`}>
                  {SOURCE_TYPES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>
                  {sourceType === 'Customer Shortage' ? 'Customer Order No.' : sourceType === 'Stock Replenishment' ? 'Replenishment Reference' : 'Reference No.'}
                </label>
                {sourceType === 'Customer Shortage' ? (
                  <select value={selectedOrderId} onChange={e => handleOrderSelect(e.target.value)} className={inputCls}>
                    <option value="">Select Order</option>
                    {orders.map((o: any) => <option key={o.id} value={o.id}>{`${o.order_number ?? ''} ${o.customer_name ?? ''}`.trim()}</option>)}
                  </select>
                ) : sourceType === 'Stock Replenishment' ? (
                  <select value={selectedStockNeedId} disabled={!canEdit} onChange={e=>{setSelectedStockNeedId(e.target.value);setLineItems([])}} className={inputCls}>
                    <option value="">Select confirmed Stock Need No.</option>
                    {stockNeeds.map((n:any)=><option key={n.id} value={n.id}>{n.stock_need_no} · {n.item_code} — {n.item_name} · {n.qty_to_order} {n.uom}</option>)}
                    {selectedStockNeedId && !stockNeeds.some((n:any)=>n.id===selectedStockNeedId)&&<option value={selectedStockNeedId}>Saved Stock Need (may no longer be eligible)</option>}
                  </select>
                ) : (
                  <input value={referenceNo} onChange={e => setReferenceNo(e.target.value)} className={inputCls} placeholder="Optional" />
                )}
              </div>
              <div>
                <label className={labelCls}>Customer Name</label>
                <input readOnly={sourceType === 'Customer Shortage'} value={customerName} onChange={e => setCustomerName(e.target.value)} className={`${inputCls} ${sourceType === 'Customer Shortage' ? 'bg-gray-50' : ''}`} placeholder={sourceType === 'Customer Shortage' ? 'Auto-filled' : 'Optional'} />
              </div>
              {sourceType === 'Stock Replenishment' && <div className="col-span-4 text-sm text-gray-600">{stockNeedError?'Stock Needs could not be loaded.':!selectedStockNeedId?'Select a confirmed Purchase-method Stock Need. No Item is selected automatically.':`Selected Stock Need ${selectedStockNeed?.stock_need_no||''}; its Item and full quantity are read-only.`}</div>}
              {sourceType === DIRECT_SOURCE && <div>
                <label className={labelCls}>BOM Line No.</label>
                {sourceType === DIRECT_SOURCE ? (
                  <input disabled value="" className={`${inputCls} bg-gray-50`} />
                ) : (
                  <input value={bomLineNo} onChange={e => setBomLineNo(e.target.value)} className={inputCls} placeholder="BOM-0015" />
                )}
              </div>}
              {sourceType === 'Customer Shortage' && <div className="col-span-4 rounded-lg border border-blue-200 p-3">
                <div className="font-semibold text-sm text-gray-800 mb-2">Planning-confirmed component shortages — select explicitly</div>
                {!selectedOrderId ? <p className="text-sm text-gray-500">Select a Customer Order first.</p> :
                  shortageNeedsError || shortageNeedsData?.error ? <p role="alert" className="text-sm text-red-600">{shortageNeedsData?.error || 'Could not load confirmed shortages.'}</p> :
                  shortageNeeds.length === 0 ? <p className="text-sm text-amber-700">No eligible saved Planning-confirmed Purchase shortages for this OC. No components will be selected automatically.</p> :
                  <div className="space-y-2">{shortageNeeds.map(need =>
                    <label key={need.id} className="flex items-center gap-3 rounded border px-3 py-2 text-sm">
                      <input type="checkbox" disabled={!canEdit} checked={selectedShortageNeedIds.includes(need.id)}
                        onChange={e => setSelectedShortageNeedIds(old => e.target.checked ? [...old, need.id] : old.filter(x => x !== need.id))} />
                      <span>OC Line {need.oc_line_index + 1} · BOM Line {need.bom_line_no} · {need.item_code} — {need.item_name} · Qty to order {need.qty_to_order} {need.uom}</span>
                    </label>
                  )}</div>}
                {selectedShortageNeedIds.length > 0 && <p className="mt-2 text-xs text-blue-800">{selectedShortageNeedIds.length} need(s) selected. The release action will recheck all saved source links and quantities.</p>}
              </div>}
              {sourceType === DIRECT_SOURCE && (
                <div className="col-span-4">
                  <label className={labelCls}>Purchase Reason <span className="text-gray-400">(required to release)</span></label>
                  <textarea
                    value={purchaseReason}
                    onChange={e => setPurchaseReason(e.target.value)}
                    rows={2}
                    className={`${inputCls} resize-none`}
                    placeholder="Why is this purchase being made?"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Supplier */}
        <div className="grid grid-cols-1 gap-4">
          {/* 4. Supplier Information */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">3. Supplier Information</h3>
            <div className="grid grid-cols-4 gap-x-4 gap-y-3">
              <div className="col-span-2">
                <label className={labelCls}>Select Supplier <span className="text-gray-400">(required to release)</span></label>
                <select value={selectedSupplierId} onChange={e => handleSupplierSelect(e.target.value)} className={inputCls}>
                  <option value="">— Select a supplier —</option>
                  {selectedSupplierId && !suppliers.some(s => s.id === selectedSupplierId) && (
                    <option value={selectedSupplierId}>{supplierCode} — {supplierName}</option>
                  )}
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Supplier Code</label>
                <input readOnly value={supplierCode} className={`${inputCls} bg-gray-50 text-gray-600`} placeholder="Auto-filled" />
              </div>
              <div>
                <label className={labelCls}>Supplier Name</label>
                <input readOnly value={supplierName} className={`${inputCls} bg-gray-50 text-gray-600`} placeholder="Auto-filled" />
              </div>
              <div>
                <label className={labelCls}>Supplier Type</label>
                <input readOnly value={supplierType} className={`${inputCls} bg-gray-50 text-gray-600`} placeholder="Auto-filled" />
              </div>
              <div>
                <label className={labelCls}>GST No.</label>
                <input readOnly value={gstNo} className={`${inputCls} bg-gray-50 text-gray-600`} placeholder="Auto-filled" />
              </div>
              <div>
                <label className={labelCls}>Contact Person</label>
                <input value={contactPerson} onChange={e => setContactPerson(e.target.value)} className={inputCls} placeholder="Contact name" />
              </div>
              <div>
                <label className={labelCls}>Phone</label>
                <input value={phone} onChange={e => setPhone(e.target.value)} className={inputCls} placeholder="98765 12345" />
              </div>
              <div>
                <label className={labelCls}>Email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} className={inputCls} placeholder="vendor@example.com" />
              </div>
              <div className="col-span-3">
                <div className="flex items-center justify-between">
                  <label className={labelCls}>Supplier Address{supplierAddress?.label ? ` — ${supplierAddress.label}` : ''}</label>
                  <button
                    type="button"
                    onClick={openAddressPicker}
                    disabled={!selectedSupplierId}
                    className="mb-1 text-[11px] font-medium text-blue-600 hover:underline disabled:text-gray-300 disabled:no-underline"
                  >
                    Change Location
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={3}
                  value={formatSupplierAddress(supplierAddress)}
                  placeholder={selectedSupplierId ? (addressesLoading ? 'Loading address…' : 'No saved address. Add one in Supplier Master.') : 'Select a supplier to load its default address'}
                  className={`${inputCls} resize-none bg-gray-50 text-gray-600`}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: Section 5 + 6 */}
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2 space-y-4 min-w-0">
          {/* 5. Items / Components */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">4. Items / Components</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 font-semibold uppercase tracking-wide">
                    <th className="text-left px-3 py-2 whitespace-nowrap">S.No.</th>
                    <th className="text-left px-3 py-2 whitespace-nowrap">Item Code</th>
                    <th className="text-left px-3 py-2 whitespace-nowrap">Item Name</th>
                    <th className="text-left px-3 py-2 whitespace-nowrap">Item Category</th>
                    <th className="text-left px-3 py-2 whitespace-nowrap">HSN Code</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">PO Qty</th>
                    <th className="text-left px-3 py-2 whitespace-nowrap">UOM</th>
                    {showDeliveryColumns && <th className="text-right px-3 py-2 whitespace-nowrap">Total Received</th>}
                    {showDeliveryColumns && <th className="text-right px-3 py-2 whitespace-nowrap">Remaining to Receive</th>}
                    <th className="text-right px-3 py-2 whitespace-nowrap">Current Stock</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">Rate (₹)</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">GST %</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">Total Before Tax (₹)</th>
                    <th className="text-left px-3 py-2 whitespace-nowrap">Delivery Date</th>
                    <th className="text-center px-3 py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {lineItems.length === 0 ? (
                    <tr>
                      <td colSpan={showDeliveryColumns ? 15 : 13} className="text-center py-6 text-gray-400 text-xs">{sourceType===DIRECT_SOURCE?'No items added. Click + Add Item below.':'Select a saved source need in Section 2 to add its read-only Item row.'}</td>
                    </tr>
                  ) : lineItems.map((l, idx) => (
                    <tr key={l.id} className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-gray-500">{idx + 1}</td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => {if(sourceType===DIRECT_SOURCE && canEdit)setItemPickerRow(l.id)}}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-gray-300 bg-white px-2 py-1 font-medium text-blue-600 hover:bg-blue-50 disabled:border-transparent disabled:bg-transparent disabled:text-gray-700"
                        >
                          {l.item_code || 'Select Item'}
                          {canEdit && <ChevronDown size={11} />}
                        </button>
                      </td>
                      <td className="px-3 py-2 text-gray-700">{l.item_description || '—'}</td>
                      <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{l.item_category || '—'}</td>
                      <td className="px-3 py-2 text-gray-600">{l.hsn_code || '—'}</td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" min={0} readOnly={sourceType!==DIRECT_SOURCE} value={l.po_qty || ''} onChange={e => updateLineItem(l.id, 'po_qty', Number(e.target.value))} className="w-20 text-right border border-gray-300 rounded px-1.5 py-1 text-xs bg-white disabled:bg-transparent disabled:border-transparent disabled:text-gray-700" />
                      </td>
                      <td className="px-3 py-2 text-gray-600">{l.uom || '—'}</td>
                      {showDeliveryColumns && (() => {
                        const d = deliveryByItem.get(String(l.item_code ?? '').trim().toUpperCase())
                        return (
                          <>
                            <td className="px-3 py-2 text-right text-gray-700 bg-gray-50">{d ? d.previously_received : '—'}</td>
                            <td className={`px-3 py-2 text-right font-medium bg-gray-50 ${d && d.remaining > 0 ? 'text-amber-700' : 'text-gray-700'}`}>{d ? d.remaining : '—'}</td>
                          </>
                        )
                      })()}
                      <td className="px-3 py-2 text-right text-gray-600">{l.item_code ? (l.current_stock ?? 0) : '—'}</td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" min={0} disabled={!canEdit} value={l.rate || ''} onChange={e => updateLineItem(l.id, 'rate', Number(e.target.value))} className="w-24 text-right border border-gray-300 rounded px-1.5 py-1 text-xs bg-white disabled:bg-transparent disabled:border-transparent disabled:text-gray-700" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" min={0} disabled={!canEdit} value={l.tax_pct} onChange={e => updateLineItem(l.id, 'tax_pct', Number(e.target.value))} className="w-16 text-right border border-gray-300 rounded px-1.5 py-1 text-xs bg-white disabled:bg-transparent disabled:border-transparent disabled:text-gray-700" />
                        {supplyType && (
                          <div className="mt-0.5 whitespace-nowrap text-[10px] text-gray-500">{gstSplitLabel(l.tax_pct, supplyType)}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-medium">{l.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                      <td className="px-3 py-2">
                        <input type="date" disabled={!canEdit} value={l.delivery_date} onChange={e => updateLineItem(l.id, 'delivery_date', e.target.value)} className="border border-gray-300 rounded px-1.5 py-1 text-xs bg-white disabled:bg-transparent disabled:border-transparent disabled:text-gray-700" />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center">
                          <button type="button" onClick={() => removeLineItem(l.id)} disabled={sourceType!==DIRECT_SOURCE||!canEdit} aria-label="Remove row" className="text-red-400 hover:text-red-600 disabled:opacity-30"><Trash2 size={12} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sourceType===DIRECT_SOURCE && <button onClick={addLineItem} className="mt-3 flex items-center gap-1.5 text-xs text-blue-600 font-medium border border-blue-300 rounded-lg px-3 py-1.5 hover:bg-blue-50 transition-colors">
              <Plus size={13} /> Add Item
            </button>}
          </div>

          {/* Extra Charges (supplier charges such as Freight or Packing) */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">Extra Charges</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 font-semibold uppercase tracking-wide">
                    <th className="text-left px-3 py-2 whitespace-nowrap">Charge Name</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">Amount Before Tax (₹)</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">GST %</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">Total Including Tax (₹)</th>
                    <th className="text-center px-3 py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {extraCharges.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-6 text-gray-400 text-xs">No extra charges. Click &ldquo;+ Add Charge&rdquo; below if any apply.</td>
                    </tr>
                  ) : extraCharges.map(c => (
                    <tr key={c.id} className="hover:bg-gray-50">
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={c.name}
                          onChange={e => updateExtraCharge(c.id, { name: e.target.value })}
                          placeholder="e.g. Freight, Packing"
                          aria-label="Charge name"
                          className="w-full min-w-[9rem] border border-gray-300 rounded px-1.5 py-1 text-xs bg-white disabled:bg-transparent disabled:border-transparent disabled:text-gray-700"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={c.amount || ''}
                          onChange={e => updateExtraCharge(c.id, { amount: Math.max(0, Number(e.target.value) || 0) })}
                          aria-label="Amount before tax"
                          className="w-28 text-right border border-gray-300 rounded px-1.5 py-1 text-xs bg-white disabled:bg-transparent disabled:border-transparent disabled:text-gray-700"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={c.gst_pct}
                          onChange={e => updateExtraCharge(c.id, { gst_pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                          aria-label="GST percent"
                          className="w-16 text-right border border-gray-300 rounded px-1.5 py-1 text-xs bg-white disabled:bg-transparent disabled:border-transparent disabled:text-gray-700"
                        />
                        {supplyType && (
                          <div className="mt-0.5 whitespace-nowrap text-[10px] text-gray-500">{gstSplitLabel(c.gst_pct, supplyType)}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">{inr(c.amount + chargeGst(c))}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center">
                          <button type="button" onClick={() => removeExtraCharge(c.id)} aria-label="Remove charge" className="text-red-400 hover:text-red-600 disabled:opacity-30"><Trash2 size={12} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" onClick={addExtraCharge} className="mt-3 flex items-center gap-1.5 text-xs text-blue-600 font-medium border border-blue-300 rounded-lg px-3 py-1.5 hover:bg-blue-50 transition-colors disabled:opacity-40 disabled:hover:bg-transparent">
              <Plus size={13} /> Add Charge
            </button>
          </div>
          </div>

          {/* 6. Price & Tax Details */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">5. Price & Tax Details</h3>
            <div className="mb-4" role="radiogroup" aria-label="Supply Type">
              <p className={labelCls}>Supply Type <span className="text-gray-400">(required to release)</span></p>
              <div className="inline-flex overflow-hidden rounded-lg border border-gray-300">
                {SUPPLY_TYPES.map(t => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={supplyType === t}
                    onClick={() => setSupplyType(t)}
                    className={`px-4 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                      supplyType === t ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50 disabled:hover:bg-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {!supplyType && canEdit && (
                <p className="mt-1 text-[10px] text-gray-500">Not selected. You can save a draft, but selection is needed to release.</p>
              )}
            </div>
            <div className="space-y-2">
              <SummaryRow label="Item Subtotal Before Tax (₹)" value={basicAmount} />
              <SummaryRow label="Total Item GST (₹)" value={taxAmount} />
              <SummaryRow label="Item Total After Tax (₹)" value={itemTotalAfterTax} strong />
              <div className="border-t border-gray-200 !mt-4 pt-4 space-y-2">
                <SummaryRow label="Extra Charges Before Tax (���)" value={chargeSubtotal} />
                <SummaryRow label="Total Extra Charges GST (₹)" value={chargeTaxAmount} />
                <SummaryRow label="Extra Charges Total After Tax (₹)" value={chargeTotalAfterTax} strong />
              </div>
              {supplyType && (
                <div className="border-t border-gray-200 !mt-4 pt-4 space-y-2">
                  <SummaryRow label="Total GST (₹)" value={totalGst} strong />
                  {supplyType === 'Within State' ? (
                    <>
                      <SummaryRow label="CGST (₹)" value={totalGst / 2} />
                      <SummaryRow label="SGST (₹)" value={totalGst / 2} />
                    </>
                  ) : (
                    <SummaryRow label="IGST (₹)" value={totalGst} />
                  )}
                </div>
              )}
              <div className="border-t border-gray-200 !mt-4 pt-4">
                <SummaryRow label="Grand Total (₹)" value={totalPoAmount} strong large />
              </div>
            </div>
          </div>
        </div>

        {/* Row 4: Section 7 + 8 */}
        <div className="grid grid-cols-2 gap-4">
          {/* 7. Delivery & Payment Details */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">6. Delivery & Payment Details</h3>
            <div className="grid grid-cols-4 gap-x-4 gap-y-3">
              <div className="col-span-2">
                <label className={labelCls}>Delivery Location</label>
                <div className={`${inputCls} bg-gray-50 text-gray-700 whitespace-pre-line min-h-[2.25rem]`}>
                  {(canEdit ? FACTORY_DESTINATION_TEXT : (deliveryLocation || FACTORY_DESTINATION_TEXT)) || (
                    <span className="text-gray-400">Factory destination details not yet provided</span>
                  )}
                </div>
              </div>
              <div>
                <label className={labelCls}>Freight Terms</label>
                <select value={freightTerms} onChange={e => setFreightTerms(e.target.value)} className={inputCls}>
                  {FREIGHT_TERMS.map(f => <option key={f}>{f}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Payment Terms</label>
                <select value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} className={inputCls}>
                  {PAYMENT_TERMS.map(p => <option key={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Payment Mode</label>
                <select value={paymentMode} onChange={e => setPaymentMode(e.target.value)} className={inputCls}>
                  {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Advance Payment %</label>
                <input
                  type="number"
                  value={advancePct}
                  onChange={e => setAdvancePct(e.target.value === '' ? 0 : Number(e.target.value))}
                  className={`${inputCls} ${advanceInvalid ? 'border-red-400 focus:border-red-500' : ''}`}
                  min={0}
                  max={100}
                  step="any"
                  aria-invalid={advanceInvalid}
                />
                {advanceInvalid && (
                  <p className="text-[10px] text-red-600 mt-0.5">Enter a value between 0 and 100.</p>
                )}
              </div>
              <div>
                <label className={labelCls}>Advance Amount (₹)</label>
                <input readOnly value={advanceAmount.toFixed(2)} className={`${inputCls} bg-gray-50 font-medium`} />
              </div>
              <div className="col-span-2">
                <label className={labelCls}>Expected Delivery Date</label>
                <input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={e => setExpectedDeliveryDate(e.target.value)}
                  disabled={!canEdit}
                  className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-700`}
                />
              </div>
            </div>
          </div>

          {/* 8. Attachments */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">7. Attachments</h3>
            <div className={canEdit ? 'grid grid-cols-2 gap-4' : ''}>
              {canEdit && (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={PO_ATTACHMENT_ACCEPT}
                    className="hidden"
                    onChange={e => { if (e.target.files) void handleFiles(e.target.files); e.target.value = '' }}
                  />
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click() } }}
                    onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={e => { e.preventDefault(); setDragOver(false); void handleFiles(e.dataTransfer.files) }}
                    className={`border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${dragOver ? 'border-blue-400 bg-blue-50' : 'border-gray-300 hover:bg-gray-50'}`}
                  >
                    <Upload size={24} className="text-blue-400 mb-2" />
                    <p className="text-xs text-gray-600 font-medium">Drag & drop files here</p>
                    <p className="text-xs text-gray-400">or browse to upload</p>
                    <p className="text-[10px] text-gray-400 mt-2">{PO_ATTACHMENT_LIMITS_TEXT}</p>
                  </div>
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-gray-600 mb-2">Attached Files ({attachments.length} / {PO_ATTACHMENT_MAX_COUNT})</p>
                {attachErr && (
                  <div className="mb-2 flex items-start gap-1.5 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-600">
                    <AlertCircle size={13} className="mt-0.5 shrink-0" />
                    <span className="flex-1">{attachErr}</span>
                    <button type="button" onClick={() => setAttachErr(null)} aria-label="Dismiss"><X size={12} /></button>
                  </div>
                )}
                <div className="space-y-2">
                  {uploads.map(u => (
                    <div key={u.key} className="bg-gray-50 rounded-lg px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Loader2 size={14} className="text-blue-500 shrink-0 animate-spin" />
                        <p className="flex-1 min-w-0 text-xs text-gray-700 truncate font-medium">{u.name}</p>
                        <span className="text-[10px] text-gray-400">Uploading…</span>
                      </div>
                      <div className="mt-1.5 h-1 rounded bg-gray-200 overflow-hidden">
                        <div className="h-full w-1/2 bg-blue-500 rounded animate-pulse" />
                      </div>
                    </div>
                  ))}
                  {attachments.length === 0 && uploads.length === 0 && (
                    <p className="text-xs text-gray-400 italic">No attachments added</p>
                  )}
                  {attachments.map(f => (
                    <div key={f.id} className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2">
                      <FileText size={14} className="text-blue-500 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-gray-700 truncate font-medium">{f.name}</p>
                        <p className="text-[10px] text-gray-400">{formatFileSize(f.size)}</p>
                      </div>
                      {poId && (
                        <a href={attachmentDownloadUrl(f)} className="text-blue-400 hover:text-blue-600" title="Download" aria-label={`Download ${f.name}`}>
                          <Download size={12} />
                        </a>
                      )}
                      {canEdit && (
                        <button type="button" onClick={() => void handleRemoveAttachment(f)} className="text-red-400 hover:text-red-600" title="Remove" aria-label={`Remove ${f.name}`}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {!canEdit && (
                  <p className="text-[10px] text-gray-400 mt-2">Attachments are download-only. Use Amend to change them on a released PO.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Row 5: Section 9 + 10 + 11 */}
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-4">
            {/* 8. Terms & Conditions */}
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">8. Terms & Conditions</h3>
              <textarea
                value={terms}
                onChange={e => setTerms(e.target.value)}
                rows={5}
                maxLength={550}
                className={`${inputCls} resize-none`}
                placeholder="Enter terms and conditions..."
              />
              <p className="text-[10px] text-gray-400 text-right mt-1">{terms.length} / 550</p>
            </div>

            {/* 9. Comments */}
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">9. Comments</h3>
              <textarea
                value={remark}
                onChange={e => setRemark(e.target.value)}
                rows={3}
                maxLength={250}
                className={`${inputCls} resize-none`}
                placeholder="Optional comments for the supplier..."
                aria-label="Comments"
              />
              <p className="text-[10px] text-gray-400 text-right mt-1">{remark.length} / 250</p>
            </div>
          </div>

          {/* 10. History */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">10. History</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-400 font-semibold border-b border-gray-100">
                  <th className="text-left pb-2">Date & Time</th>
                  <th className="text-left pb-2">User</th>
                  <th className="text-left pb-2">Action</th>
                  <th className="text-left pb-2">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {historyRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-gray-400">No history available</td>
                  </tr>
                ) : (
                  historyRows.map(h => (
                    <tr key={h.id}>
                      <td className="py-2 text-gray-500 whitespace-nowrap pr-2">{formatHistoryTime(h.event_at)}</td>
                      <td className="py-2 text-gray-700 font-medium pr-2">{h.user_name || '—'}</td>
                      <td className="py-2 text-gray-700 pr-2">{h.action}</td>
                      <td className="py-2 text-gray-500">{h.remarks || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* 11. PO Summary */}
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-4">11. PO Summary</h3>
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: 'Total Items', value: lineItems.filter(l => l.item_code.trim() !== '').length.toString() },
                { label: 'Grand Total', value: `₹ ${inr(totalPoAmount)}` },
                { label: 'Status', value: poStatus, badge: true },
              ].map(s => (
                <div key={s.label}>
                  <p className="text-[10px] text-gray-500 mb-1">{s.label}</p>
                  {s.badge ? (
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded ${poStatus === 'Planned' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>{s.value}</span>
                  ) : (
                    <p className="text-sm font-bold text-gray-800">{s.value}</p>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-3 gap-4">
              {[
                { label: 'Attachments', value: attachments.length.toString() },
                {
                  label: 'Expected Delivery',
                  value: expectedDeliveryDate
                    ? new Date(`${expectedDeliveryDate}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                    : '—',
                },
              ].map(s => (
                <div key={s.label}>
                  <p className="text-[10px] text-gray-500 mb-1">{s.label}</p>
                  <p className="text-sm font-bold text-gray-800">{s.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </fieldset>

      <PurchaseOrderItemPicker
        open={canEdit && itemPickerRow !== null}
        items={eligibleItems}
        groups={eligibleGroups}
        loading={eligibleLoading}
        onSelect={handlePickItem}
        onClose={() => setItemPickerRow(null)}
      />
      <PurchaseOrderSupplierAddressPicker
        open={canEdit && addressPickerOpen}
        supplierName={supplierName}
        addresses={addressOptions}
        loading={addressesLoading}
        selectedId={supplierAddressId}
        onSelect={handleAddressSelect}
        onClose={() => setAddressPickerOpen(false)}
      />

      {/* ── Bottom action bar ──────────────────────────────────���──────────── */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-3 flex items-center gap-2 flex-wrap z-20">
        {canEdit && (
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5 border border-gray-300 rounded-lg px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60 transition-colors font-medium">
            {saving ? 'Saving...' : isAmending ? 'Save Amendment Draft' : 'Save Draft'}
          </button>
        )}
        {canRelease && (
          <button onClick={handleRelease} disabled={saving} className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2 rounded-lg transition-colors">
            Release PO
          </button>
        )}
        {showCreateGrn && (
          <button
            onClick={() => router.push(`/dashboard/grn?new_for_po=${poId}`)}
            disabled={!createGrnEnabled || saving}
            title={createGrnEnabled ? undefined : 'All Item quantities have been received.'}
            className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold px-5 py-2 rounded-lg transition-colors"
          >
            Create GRN
          </button>
        )}
        {showViewGrns && (
          <button onClick={() => router.push(grnListHref)} className="flex items-center gap-1.5 border border-gray-300 rounded-lg px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors font-medium">
            View GRNs
          </button>
        )}
        {canAmend && (
          <button
            onClick={() => (amendBlockedByGrn ? setSaveErr(PO_HAS_GRN_MESSAGE) : handleStartAmendment())}
            disabled={saving}
            aria-disabled={amendBlockedByGrn}
            title={amendBlockedByGrn ? PO_HAS_GRN_MESSAGE : undefined}
            className={`flex items-center gap-1.5 text-white text-sm font-semibold px-5 py-2 rounded-lg transition-colors disabled:opacity-60 ${amendBlockedByGrn ? 'bg-green-300 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700'}`}
          >
            Amend PO
          </button>
        )}
        <button onClick={handlePrint} disabled={saving || downloadingPdf} className="flex items-center gap-1.5 border border-gray-300 rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-60 transition-colors ml-auto">
          {downloadingPdf ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
          {downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}
        </button>
      </div>
    </div>
  )
}
