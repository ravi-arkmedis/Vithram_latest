'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Zap,
  X,
  ChevronDown,
  Loader2,
  FileText,
  Plus,
  AlertCircle,
  CheckCircle,
  Circle,
  Download,
  FileEdit,
  Trash2,
  Printer,
  Eye,
} from 'lucide-react'
import { ProgressBar } from '@/components/shared/ProgressBar'
import { computeOc } from '@/lib/oc-calc'
import { OcPreviewInvoiceActions } from '@/components/screens/invoices/OcPreviewInvoiceActions'
import { useRouter, useSearchParams } from 'next/navigation'

const ORDER_STAGES = [
  { id: 'sales', label: 'Sales', description: 'Order entry & confirmation' },
  { id: 'finance', label: 'Finance', description: 'Payment processing' },
  { id: 'engineering', label: 'Engineering', description: 'Design & specs' },
  { id: 'planning', label: 'Planning', description: 'Schedule planning' },
  { id: 'stores', label: 'Stores', description: 'Material allocation' },
  { id: 'purchase', label: 'Purchase', description: 'Supplier orders' },
  { id: 'grn', label: 'GRN', description: 'Goods receipt' },
  { id: 'incoming_qc', label: 'Incoming QC', description: 'Quality check' },
  { id: 'work_order', label: 'Work Order', description: 'WIP creation' },
  { id: 'assembly', label: 'Assembly', description: 'Manufacturing' },
  { id: 'final_qc', label: 'Final QC', description: 'Final inspection' },
  { id: 'dispatch', label: 'Dispatch', description: 'Shipping' },
  { id: 'completed', label: 'Completed', description: 'Delivered' },
]

const STAGE_ICONS: Record<string, string> = {
  sales: '📋', finance: '💰', engineering: '🔧', planning: '📅',
  stores: '📦', purchase: '🛒', grn: '📍', incoming_qc: '✓',
  work_order: '📝', assembly: '⚙️', final_qc: '🎯', dispatch: '🚚', completed: '✅',
}

function numberToIndianWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

  function twoDigits(n: number): string {
    if (n === 0) return ''
    if (n < 20) return ones[n]
    return `${tens[Math.floor(n / 10)]}${n % 10 ? '-' + ones[n % 10] : ''}`
  }

  function threeDigits(n: number): string {
    const hundred = Math.floor(n / 100)
    const rest = n % 100
    return `${hundred ? ones[hundred] + ' Hundred' + (rest ? ' ' : '') : ''}${twoDigits(rest)}`
  }

  function wholeNumberToWords(n: number): string {
    if (n === 0) return 'Zero'
    const crore = Math.floor(n / 10000000)
    n %= 10000000
    const lakh = Math.floor(n / 100000)
    n %= 100000
    const thousand = Math.floor(n / 1000)
    n %= 1000
    const hundred = n

    const parts: string[] = []
    if (crore) parts.push(`${threeDigits(crore)} Crore`)
    if (lakh) parts.push(`${threeDigits(lakh)} Lakh`)
    if (thousand) parts.push(`${threeDigits(thousand)} Thousand`)
    if (hundred) parts.push(threeDigits(hundred))
    return parts.join(', ')
  }

  const rupees = Math.floor(amount)
  const paise = Math.round((amount - rupees) * 100)
  let result = `${wholeNumberToWords(rupees)} Rupees`
  if (paise > 0) result += ` and ${wholeNumberToWords(paise)} Paise`
  return `${result} Only`
}

interface SupabaseOrder {
  id: string
  order_number: string
  customer_name: string | null
  product_type: string | null
  status: string
  current_stage: string
  created_at: string
  required_delivery_date: string | null
  total_order_value: number
  risk_score: string
  delivery_priority: string
  line_items: Array<{
    description?: string
    productDescription?: string
    productName?: string
    hsnCode?: string
    uom?: string
    quantity: number
    rate: number
    totalValue: number
    productCode?: string
    comments?: string
    cgstRate?: number | string
    sgstRate?: number | string
    igstRate?: number | string
  }>
  tax_type?: string | null
  discount_type?: string | null
  discount_value?: number | string | null
  packing_charges?: number | string | null
  packing_cgst_rate?: number | string | null
  packing_sgst_rate?: number | string | null
  packing_igst_rate?: number | string | null
  freight_charges?: number | string | null
  freight_cgst_rate?: number | string | null
  freight_sgst_rate?: number | string | null
  freight_igst_rate?: number | string | null
  round_off_mode?: string | null
  sales_person: string | null
  project_name: string | null
  customer_po_number: string | null
  po_date?: string | null
  po_value: number
  currency: string
  advance_percentage: number
  payment_terms: string | null
  contact_person: string | null
  mobile_number: string | null
  email: string | null
  gst_number?: string | null
  billing_address?: string | null
  shipping_address?: string | null
  state?: string | null
  country?: string | null
  pincode?: string | null
  quotation_number?: string | null
  quotation_amendment?: string | null
  quotation_date?: string | null
  revision_number?: string | null
  oc_amendment_number?: number | null
  credit_days?: number | null
  special_requirements?: string | null
  customer_specifications?: string | null
}

interface OrderDraft {
  id: string
  customer_name: string | null
  customer_po_number: string | null
  current_tab: number
  created_at: string
  updated_at: string
}

interface OrderDocument {
  id: string
  doc_type: string
  file_name: string
  file_path: string
  created_at: string
}

interface OrderChecklist {
  id: string
  department: string
  item: string
  mandatory: boolean
  sequence: number
  completed: boolean
  completed_at: string | null
  completed_by?: string | null
  completed_by_name?: string | null
  execution_status?: string
  execution_id?: string | null
  }

export function ConsolidatedOrderScreen() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const requestedOrderId = searchParams.get('orderId')

  // All orders
  const [orders, setOrders] = React.useState<SupabaseOrder[]>([])
  const [ordersLoading, setOrdersLoading] = React.useState(true)
  const [ordersError, setOrdersError] = React.useState<string | null>(null)

  // Draft orders (not yet submitted — no order number assigned)
  const [drafts, setDrafts] = React.useState<OrderDraft[]>([])
  const [draftsLoading, setDraftsLoading] = React.useState(true)
  const [deletingDraftId, setDeletingDraftId] = React.useState<string | null>(null)

  // Dropdown state
  const [dropdownOpen, setDropdownOpen] = React.useState(false)
  const dropdownRef = React.useRef<HTMLDivElement>(null)

  // Selected order detail state
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(null)
  const [selectedOrderDetails, setSelectedOrderDetails] = React.useState<SupabaseOrder | null>(null)
  const [selectedDocs, setSelectedDocs] = React.useState<OrderDocument[]>([])
  const [selectedChecklists, setSelectedChecklists] = React.useState<OrderChecklist[]>([])
  const [detailLoading, setDetailLoading] = React.useState(false)

  // Active conveyor stage (checklist panel below conveyor)
  const [activeConveyorStage, setActiveConveyorStage] = React.useState<string | null>(null)

  // Per-checklist-item expand + comments/files
  const [expandedItems, setExpandedItems] = React.useState<Record<string, boolean>>({})
  const [itemComments, setItemComments] = React.useState<Record<string, Array<{ id: string; comment_text: string; created_at: string }>>>({})
  const [itemFiles, setItemFiles] = React.useState<Record<string, Array<{ id: string; document_name: string; document_url: string }>>>({})
  const [itemDetailsLoading, setItemDetailsLoading] = React.useState<Record<string, boolean>>({})

  async function fetchItemDetails(execId: string) {
    if (itemComments[execId] !== undefined || itemDetailsLoading[execId]) return
    setItemDetailsLoading(prev => ({ ...prev, [execId]: true }))
    try {
      const [cRes, fRes] = await Promise.all([
        fetch(`/api/tasks/comments?execution_id=${execId}`).then(r => r.json()),
        fetch(`/api/tasks/documents?execution_id=${execId}`).then(r => r.json()),
      ])
      setItemComments(prev => ({ ...prev, [execId]: cRes.comments ?? [] }))
      setItemFiles(prev => ({ ...prev, [execId]: fRes.documents ?? [] }))
    } catch {
      setItemComments(prev => ({ ...prev, [execId]: [] }))
      setItemFiles(prev => ({ ...prev, [execId]: [] }))
    } finally {
      setItemDetailsLoading(prev => ({ ...prev, [execId]: false }))
    }
  }

  function toggleItemExpand(execId: string) {
    const nowOpen = !expandedItems[execId]
    setExpandedItems(prev => ({ ...prev, [execId]: nowOpen }))
    if (nowOpen) fetchItemDetails(execId)
  }

  // Close dropdown on outside click
  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Fetch all orders on mount
  React.useEffect(() => {
    async function fetchOrders() {
      setOrdersLoading(true)
      try {
        const res = await fetch('/api/orders')
        const data = await res.json()
        const orderList = data.orders || []
        setOrders(orderList)
        if (orderList.length > 0 && !selectedOrderId) {
          const preselected = requestedOrderId && orderList.find((o: SupabaseOrder) => o.id === requestedOrderId)
            ? requestedOrderId
            : orderList[0].id
          setSelectedOrderId(preselected)
          await fetchOrderDetail(preselected)
        }
      } catch (err) {
        setOrdersError('Failed to load orders')
        console.error(err)
      } finally {
        setOrdersLoading(false)
      }
    }
    fetchOrders()
  }, [])

  // Fetch draft orders on mount (separate from submitted orders — drafts
  // never carry an order number since one hasn't been generated for them yet)
  React.useEffect(() => {
    async function fetchDrafts() {
      setDraftsLoading(true)
      try {
        const res = await fetch('/api/orders/drafts')
        const data = await res.json()
        setDrafts(data.drafts || [])
      } catch (err) {
        console.error('Failed to load drafts:', err)
      } finally {
        setDraftsLoading(false)
      }
    }
    fetchDrafts()
  }, [])

  async function handleDeleteDraft(draftId: string) {
    setDeletingDraftId(draftId)
    try {
      await fetch(`/api/orders/drafts/${draftId}`, { method: 'DELETE' })
      setDrafts(prev => prev.filter(d => d.id !== draftId))
    } catch (err) {
      console.error('Failed to delete draft:', err)
    } finally {
      setDeletingDraftId(null)
    }
  }

  async function fetchOrderDetail(orderId: string) {
    setDetailLoading(true)
    try {
      const res = await fetch(`/api/orders/${orderId}`)
      const data = await res.json()
      setSelectedOrderDetails(data.order)
      setSelectedDocs(data.documents || [])
      setSelectedChecklists(data.checklists || [])
      // Reset conveyor stage panel when order changes
      setActiveConveyorStage(null)
    } catch (err) {
      console.error('Failed to fetch order detail:', err)
    } finally {
      setDetailLoading(false)
    }
  }

  function handleOrderSelect(orderId: string) {
    setSelectedOrderId(orderId)
    fetchOrderDetail(orderId)
    setDropdownOpen(false)
  }

  const [downloadingDocId, setDownloadingDocId] = React.useState<string | null>(null)

  // Download/print modal for the currently selected order's summary (Order Confirmation format)
  const [showOrderDownload, setShowOrderDownload] = React.useState(false)
  const [ocGstRate, setOcGstRate] = React.useState(18)
  const [isDownloadingOc, setIsDownloadingOc] = React.useState(false)
  const ocPrintAreaRef = React.useRef<HTMLDivElement>(null)

  async function handleDownloadOcPdf(orderNumber: string) {
    const node = ocPrintAreaRef.current
    if (!node || isDownloadingOc) return
    setIsDownloadingOc(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `Order-Confirmation-${orderNumber}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate order confirmation PDF:', err)
    } finally {
      setIsDownloadingOc(false)
    }
  }

  async function handleDownloadDoc(doc: OrderDocument) {
    setDownloadingDocId(doc.id)
    try {
      const res = await fetch(`/api/orders/download?path=${encodeURIComponent(doc.file_path)}`)
      const data = await res.json()
      if (data?.url) {
        window.open(data.url, '_blank', 'noopener,noreferrer')
      }
    } catch (err) {
      console.error('Failed to download document:', err)
    } finally {
      setDownloadingDocId(null)
    }
  }

  // Conveyor belt stage click: toggle checklist panel for that stage
  function handleConveyorStageClick(stageId: string) {
    setActiveConveyorStage(prev => (prev === stageId ? null : stageId))
  }

  const selectedOrder = orders.find(o => o.id === selectedOrderId) || orders[0]
  const storedStageIndex = ORDER_STAGES.findIndex(s => s.id === selectedOrder?.current_stage) ?? -1

  // The order's current_stage column is only advanced by a few specific API routes
  // (e.g. engineering approval). Generic checklist-item completions (via
  // /api/tasks/status) mark items done in order_checklists/checklist_executions
  // but never move current_stage forward, which left the conveyor stuck showing
  // "Sales" as current even when later stages were fully checked off.
  // To keep the conveyor accurate, derive the effective stage from actual
  // checklist completion whenever checklist data is available, and only fall
  // back to the stored current_stage when there is no checklist data to go on.
  function isStageChecklistComplete(stageId: string) {
    const items = selectedChecklists.filter(c => {
      const stored = (c.department || '').toLowerCase().replace(/[\s/_]/g, '')
      const slug = stageId.toLowerCase().replace(/[\s/_]/g, '')
      return stored === slug || stored.includes(slug) || slug.includes(stored)
    })
    if (items.length === 0) return null // no data for this stage yet
    const mandatoryItems = items.filter(i => i.mandatory)
    const itemsToCheck = mandatoryItems.length > 0 ? mandatoryItems : items
    return itemsToCheck.every(i => i.completed)
  }

  let derivedStageIndex = -1
  if (selectedOrder?.status === 'completed') {
    derivedStageIndex = ORDER_STAGES.length - 1
  } else if (selectedChecklists.length > 0) {
    let lastCompletedIndex = -1
    for (let i = 0; i < ORDER_STAGES.length - 1; i++) {
      const complete = isStageChecklistComplete(ORDER_STAGES[i].id)
      if (complete === true) {
        lastCompletedIndex = i
      } else {
        break
      }
    }
    derivedStageIndex = lastCompletedIndex + 1
  }

  const currentStageIndex = derivedStageIndex >= 0 ? derivedStageIndex : storedStageIndex

  // Checklist items for the active conveyor stage.
  // order_checklists.department may be a display name ("Sales") or slug ("sales"),
  // so normalise both sides to lowercase for comparison.
  const conveyorStageChecklists = activeConveyorStage
    ? selectedChecklists.filter(c => {
      const stored = (c.department || '').toLowerCase().replace(/[\s/_]/g, '')
      const slug = activeConveyorStage.toLowerCase().replace(/[\s/_]/g, '')
      return stored === slug || stored.includes(slug) || slug.includes(stored)
    })
    : []

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Order Tracking & Execution Hub</h1>
          <p className="text-slate-600 mt-1">View all orders from intake through production and dispatch</p>
        </div>
        <Button onClick={() => router.push('/dashboard/orders/new')} className="bg-blue-600 hover:bg-blue-700 gap-2">
          <Plus className="w-4 h-4" /> Create Order
        </Button>
      </div>

      {/* Draft Orders — saved mid-way, listed separately from submitted orders.
          A draft never has an order number since none is generated until it's
          actually submitted via "Create Order". */}
      {!draftsLoading && drafts.length > 0 && (
        <Card className="p-4 bg-amber-50 border-amber-200 border-l-4 border-l-amber-500">
          <div className="flex items-center gap-2 mb-3">
            <FileEdit className="w-4 h-4 text-amber-700" />
            <h3 className="text-sm font-bold text-amber-900">
              Draft Orders <span className="font-normal text-amber-700">({drafts.length} unfinished — no order number assigned yet)</span>
            </h3>
          </div>
          <div className="space-y-2">
            {drafts.map(draft => (
              <div
                key={draft.id}
                className="flex items-center justify-between gap-3 px-3 py-2 bg-white border border-amber-200 rounded-lg"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {draft.customer_name || 'Untitled draft'}
                    {draft.customer_po_number && <span className="text-slate-500 font-normal"> &bull; PO {draft.customer_po_number}</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    Last edited {new Date(draft.updated_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Button
                    size="sm"
                    onClick={() => router.push(`/dashboard/orders/new?draftId=${draft.id}`)}
                    className="bg-amber-600 hover:bg-amber-700 h-8 text-xs gap-1"
                  >
                    Resume <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleDeleteDraft(draft.id)}
                    disabled={deletingDraftId === draft.id}
                    className="h-8 w-8 p-0 text-slate-400 hover:text-red-600 hover:border-red-300"
                    title="Discard draft"
                  >
                    {deletingDraftId === draft.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Order Selector Dropdown */}
      <div className="flex items-center gap-4">
        <span className="text-sm font-semibold text-slate-600 flex-shrink-0">Viewing order:</span>
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(prev => !prev)}
            disabled={ordersLoading || orders.length === 0}
            className="flex items-center gap-3 px-4 py-2.5 bg-white border border-slate-300 rounded-lg shadow-sm hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-w-64 disabled:opacity-50"
          >
            {ordersLoading ? (
              <span className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading orders...
              </span>
            ) : selectedOrder ? (
              <span className="flex items-center gap-2 flex-1 min-w-0">
                <span className="font-mono font-bold text-blue-700 text-sm flex-shrink-0">{selectedOrder.order_number}</span>
                <span className="text-slate-500 text-sm truncate">{selectedOrder.customer_name || 'No customer'}</span>
                {selectedOrder.risk_score === 'high' && (
                  <span className="ml-auto flex-shrink-0 text-xs font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">HIGH RISK</span>
                )}
              </span>
            ) : (
              <span className="text-sm text-slate-500">Select an order</span>
            )}
            <ChevronDown className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {dropdownOpen && (
            <div className="absolute top-full left-0 mt-1 w-96 bg-white border border-slate-200 rounded-lg shadow-xl z-30 max-h-72 overflow-y-auto">
              {orders.length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-500">No orders available</p>
              ) : (
                orders.map(order => (
                  <button
                    key={order.id}
                    onClick={() => handleOrderSelect(order.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0 text-left ${selectedOrderId === order.id ? 'bg-blue-50' : ''
                      }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-blue-700 text-sm">{order.order_number}</span>
                        {order.risk_score === 'high' && (
                          <span className="text-xs font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">HIGH RISK</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{order.customer_name || 'No customer'} &bull; {order.current_stage}</p>
                    </div>
                    {selectedOrderId === order.id && (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 flex-shrink-0" />
                    )}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
        {selectedOrder && (
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${selectedOrder.status === 'completed' ? 'bg-green-100 text-green-700'
              : selectedOrder.status === 'on_hold' ? 'bg-orange-100 text-orange-700'
                : selectedOrder.status === 'cancelled' ? 'bg-red-100 text-red-700'
                  : 'bg-blue-100 text-blue-700'
            }`}>
            {selectedOrder.status?.replace('_', ' ').toUpperCase()}
          </span>
        )}
        {selectedOrder && (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 flex-shrink-0"
            onClick={() => router.push(`/dashboard/orders/${selectedOrder.id}/amend`)}
          >
            Amend OC
          </Button>
        )}
        {selectedOrder && (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 flex-shrink-0"
            onClick={() => router.push(`/dashboard/orders/${selectedOrder.id}/history`)}
          >
            Amendment History
          </Button>
        )}
        {selectedOrder && (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 flex-shrink-0"
            onClick={() => setShowOrderDownload(true)}
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </Button>
        )}
      </div>

      {/* Order detail area — full width */}
      <div>
        {ordersLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        ) : !selectedOrder ? (
          <div className="text-center py-12">
            <AlertTriangle className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="text-slate-500">No orders available</p>
          </div>
        ) : detailLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Order Summary Card */}
            <Card className={`p-5 text-white rounded-lg border-l-4 shadow-md ${selectedOrder.status === 'completed'
                ? 'bg-gradient-to-r from-green-600 to-green-700 border-l-green-400'
                : selectedOrder.status === 'on_hold'
                  ? 'bg-gradient-to-r from-orange-600 to-orange-700 border-l-orange-400'
                  : selectedOrder.status === 'cancelled'
                    ? 'bg-gradient-to-r from-red-600 to-red-700 border-l-red-400'
                    : 'bg-gradient-to-r from-blue-600 to-blue-700 border-l-blue-400'
              }`}>
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-xs font-semibold opacity-90">ORDER</p>
                  <p className="text-2xl font-black">{selectedOrder.order_number}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold opacity-90">CUSTOMER</p>
                  <p className="text-lg font-bold">{selectedOrder.customer_name || 'N/A'}</p>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-4">
                <div>
                  <p className="text-xs font-semibold opacity-90">PRODUCT</p>
                  <p className="text-sm font-bold">{selectedOrder.product_type || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold opacity-90">VALUE</p>
                  <p className="text-sm font-bold">{selectedOrder.currency} {selectedOrder.total_order_value?.toLocaleString() || '0'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold opacity-90">DELIVERY DATE</p>
                  <p className="text-sm font-bold">{selectedOrder.required_delivery_date ? new Date(selectedOrder.required_delivery_date).toLocaleDateString() : 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold opacity-90">RISK</p>
                  <p className="text-sm font-bold uppercase">{selectedOrder.risk_score || 'Low'}</p>
                </div>
              </div>
            </Card>

            {/* Conveyor Belt */}
            <Card className="p-8 bg-slate-50 border-2 border-slate-200 border-l-4 border-l-slate-900 shadow-md hover:shadow-lg transition-shadow">
              <div className="mb-6">
                <h3 className="text-xl font-bold text-slate-900 mb-2">Production Conveyor Belt</h3>
                <p className="text-sm text-slate-600 mb-4">13-Stage Manufacturing Pipeline &mdash; click a stage to view its checklist items</p>
                <ProgressBar
                  percent={Math.round(((currentStageIndex + 1) / ORDER_STAGES.length) * 100)}
                  label="Order Progress"
                  color={selectedOrder.risk_score === 'high' ? 'red' : selectedOrder.risk_score === 'medium' ? 'orange' : 'blue'}
                />
              </div>

              {/* Stage nodes */}
              <div className="flex items-center justify-between overflow-x-auto py-4 px-2 gap-2">
                {ORDER_STAGES.map((stage, idx) => {
                  const isCompleted = idx < currentStageIndex
                  const isCurrent = idx === currentStageIndex
                  const isActive = activeConveyorStage === stage.id

                  return (
                    <div key={stage.id} className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => handleConveyorStageClick(stage.id)}
                        className={`w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold transition-all transform hover:scale-110 ${isActive ? 'ring-4 ring-offset-2 ring-blue-400 scale-110' : ''
                          } ${isCompleted
                            ? 'bg-green-500 text-white shadow-md'
                            : isCurrent
                              ? 'bg-blue-600 text-white shadow-lg ring-2 ring-blue-300 animate-pulse'
                              : 'bg-slate-300 text-slate-500'
                          }`}
                        title={`${stage.label} — click to view checklist`}
                      >
                        {STAGE_ICONS[stage.id]}
                      </button>
                      {idx < ORDER_STAGES.length - 1 && (
                        <div className={`w-4 h-1 ${isCompleted ? 'bg-green-500' : isCurrent ? 'bg-blue-300' : 'bg-slate-300'}`} />
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Stage labels */}
              <div className="flex items-start justify-between overflow-x-auto py-2 px-2 gap-1 text-xs">
                {ORDER_STAGES.map((stage) => (
                  <div key={stage.id} className="flex-shrink-0 w-12 text-center">
                    <p className={`font-semibold break-words whitespace-nowrap! ${activeConveyorStage === stage.id ? 'text-blue-600' : 'text-slate-700'}`}>{stage.label}</p>
                  </div>
                ))}
              </div>

              {/* Checklist panel for active conveyor stage */}
              {activeConveyorStage && (
                <div className="mt-6 border-t border-slate-200 pt-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h4 className="font-bold text-slate-900">
                        Checklist: {ORDER_STAGES.find(s => s.id === activeConveyorStage)?.label}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {conveyorStageChecklists.length === 0
                          ? 'No checklist items defined for this stage'
                          : `${conveyorStageChecklists.filter(c => c.completed).length} / ${conveyorStageChecklists.length} completed`}
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveConveyorStage(null)}
                      className="text-slate-400 hover:text-slate-600 p-1"
                      title="Close checklist panel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {conveyorStageChecklists.length === 0 ? (
                    <div className="flex items-center gap-3 p-4 bg-slate-100 rounded-lg text-sm text-slate-500 italic">
                      <Circle className="w-4 h-4 flex-shrink-0" />
                      No checklist items have been configured for the{' '}
                      <strong className="not-italic text-slate-700">
                        {ORDER_STAGES.find(s => s.id === activeConveyorStage)?.label}
                      </strong>{' '}
                      stage.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {conveyorStageChecklists
                        .slice()
                        .sort((a, b) => a.sequence - b.sequence)
                        .map(cl => {
                          const execId = cl.execution_id ?? null
                          const isExpanded = execId ? (expandedItems[execId] ?? false) : false
                          const comments = execId ? (itemComments[execId] ?? []) : []
                          const files = execId ? (itemFiles[execId] ?? []) : []
                          const loading = execId ? (itemDetailsLoading[execId] ?? false) : false
                          const s = cl.execution_status || (cl.completed ? 'approved' : 'pending')
                          const statusStyles: Record<string, string> = {
                            approved: 'bg-green-100 text-green-700',
                            in_progress: 'bg-blue-100 text-blue-700',
                            awaiting_information: 'bg-yellow-100 text-yellow-700',
                            pending: 'bg-orange-100 text-orange-700',
                          }
                          const statusLabels: Record<string, string> = {
                            approved: 'Approved',
                            in_progress: 'In Progress',
                            awaiting_information: 'Awaiting Info',
                            pending: 'Pending',
                          }
                          return (
                            <div
                              key={cl.id}
                              className={`rounded-lg border transition-colors ${cl.completed
                                  ? 'bg-green-50 border-green-200'
                                  : cl.mandatory
                                    ? 'bg-red-50 border-red-200'
                                    : 'bg-white border-slate-200'
                                }`}
                            >
                              {/* Main row */}
                              <div className="flex items-start gap-3 p-3">
                                <div className="flex-shrink-0 mt-0.5">
                                  {cl.completed ? (
                                    <CheckCircle className="w-4 h-4 text-green-600" />
                                  ) : (
                                    <Circle className="w-4 h-4 text-slate-400" />
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className={`text-sm font-medium ${cl.completed ? 'text-green-800 line-through' : 'text-slate-800'}`}>
                                    {cl.item}
                                  </p>
                                  <div className="flex items-center gap-2 mt-1">
                                    {cl.mandatory && (
                                      <span className="text-xs font-semibold text-red-600 bg-red-100 px-1.5 py-0.5 rounded">Required</span>
                                    )}
                  {cl.completed && cl.completed_at && (
                    <span className="text-xs text-green-600">
                      Completed{cl.completed_by_name ? ` by ${cl.completed_by_name}` : ''} on{' '}
                      {new Date(cl.completed_at).toLocaleString('en-IN', {
                        day: '2-digit', month: 'short', year: 'numeric',
                        hour: '2-digit', minute: '2-digit', hour12: true,
                      })}
                    </span>
                  )}
                                    {!cl.completed && (
                                      <span className="text-xs text-slate-500">Pending</span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className={`text-xs font-bold px-2 py-1 rounded ${statusStyles[s] || 'bg-slate-100 text-slate-700'}`}>
                                    {statusLabels[s] || s}
                                  </span>
                                  {execId && (
                                    <button
                                      onClick={() => toggleItemExpand(execId)}
                                      className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 px-2 py-1 rounded hover:bg-slate-100 transition-colors"
                                      title={isExpanded ? 'Hide details' : 'Show comments & files'}
                                    >
                                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                      {isExpanded ? 'Hide' : 'Details'}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Expanded: comments + files */}
                              {execId && isExpanded && (
                                <div className="border-t border-inherit px-3 pb-3 pt-2">
                                  {loading ? (
                                    <div className="flex items-center gap-2 text-xs text-slate-400 py-1">
                                      <Loader2 className="w-3 h-3 animate-spin" /> Loading comments &amp; attachments...
                                    </div>
                                  ) : comments.length === 0 && files.length === 0 ? (
                                    <p className="text-xs text-slate-400 py-1">No comments or attachments for this item.</p>
                                  ) : (
                                    <div className="space-y-3">
                                      {comments.length > 0 && (
                                        <div>
                                          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Comments ({comments.length})</p>
                                          <div className="space-y-1.5">
                                            {comments.map(c => (
                                              <div key={c.id} className="bg-white border border-slate-200 rounded px-2.5 py-2">
                                                <p className="text-xs text-slate-700">{c.comment_text}</p>
                                                <p className="text-xs text-slate-400 mt-0.5">{new Date(c.created_at).toLocaleString()}</p>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                      {files.length > 0 && (
                                        <div>
                                          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Attachments ({files.length})</p>
                                          <div className="space-y-1">
                                            {files.map(f => (
                                              <a
                                                key={f.id}
                                                href={f.document_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 hover:underline"
                                              >
                                                <FileText className="w-3 h-3 flex-shrink-0" />
                                                <span className="truncate">{f.document_name}</span>
                                              </a>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        })}
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* Documents Section */}
            {selectedDocs.length > 0 && (
              <Card className="p-6 border-l-4 border-l-amber-500">
                <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <FileText className="w-5 h-5" /> Attached Documents
                </h3>
                <div className="space-y-2">
                  {selectedDocs.map(doc => (
                    <div key={doc.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg hover:bg-slate-100">
                      <FileText className="w-4 h-4 text-amber-600" />
                      <div className="flex-1">
                        <p className="font-semibold text-sm text-slate-900">{doc.file_name}</p>
                        <p className="text-xs text-slate-500">{doc.doc_type}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5 flex-shrink-0"
                        disabled={downloadingDocId === doc.id}
                        onClick={() => handleDownloadDoc(doc)}
                      >
                        {downloadingDocId === doc.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        View
                      </Button>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}
      </div>

      {/* Order Summary Download / Print modal */}
      {showOrderDownload && selectedOrder && (() => {
        // OCs saved with a Tax Type use the saved discount / GST / charges / round-off;
        // older OCs (no Tax Type) keep the previous single GST % layout.
        const ocSaved = selectedOrder.tax_type
          ? computeOc({
              lines: (selectedOrder.line_items || []).map((li) => ({
                quantity: li.quantity,
                rate: li.rate,
                cgstRate: li.cgstRate,
                sgstRate: li.sgstRate,
                igstRate: li.igstRate,
              })),
              taxType: selectedOrder.tax_type,
              discountType: selectedOrder.discount_type,
              discountValue: selectedOrder.discount_value,
              packing: {
                amount: selectedOrder.packing_charges,
                cgstRate: selectedOrder.packing_cgst_rate,
                sgstRate: selectedOrder.packing_sgst_rate,
                igstRate: selectedOrder.packing_igst_rate,
              },
              freight: {
                amount: selectedOrder.freight_charges,
                cgstRate: selectedOrder.freight_cgst_rate,
                sgstRate: selectedOrder.freight_sgst_rate,
                igstRate: selectedOrder.freight_igst_rate,
              },
              roundOffMode: selectedOrder.round_off_mode,
              currency: selectedOrder.currency,
            })
          : null
        const isInterstate = ocSaved
          ? ocSaved.interstate
          : (selectedOrder.state || '').trim().toLowerCase() !== 'tamil nadu'
        const taxableTotal = (selectedOrder.line_items || []).reduce((s, li) => s + (li.totalValue || 0), 0)
        const taxAmount = ocSaved ? ocSaved.totalTax : taxableTotal * (ocGstRate / 100)
        const grandTotal = ocSaved ? ocSaved.grandTotal : taxableTotal + taxAmount
        const cgstAmount = ocSaved ? ocSaved.cgstTotal : isInterstate ? 0 : taxAmount / 2
        const sgstAmount = ocSaved ? ocSaved.sgstTotal : isInterstate ? 0 : taxAmount / 2
        const igstAmount = ocSaved ? ocSaved.igstTotal : isInterstate ? taxAmount : 0
        const fmt = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

        return (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowOrderDownload(false)
          }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h3 className="text-lg font-bold text-slate-900">Order Confirmation — {selectedOrder.order_number}</h3>
              <div className="flex items-center gap-3">
                <label className={`flex items-center gap-1.5 text-xs font-semibold text-slate-600 ${ocSaved ? 'hidden' : ''}`}>
                  GST %
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={ocGstRate}
                    onChange={(e) => setOcGstRate(Number(e.target.value) || 0)}
                    className="w-16 px-2 py-1 border border-slate-300 rounded text-sm text-slate-900"
                  />
                </label>
                <Button
                  size="sm"
                  className="gap-2"
                  onClick={() => handleDownloadOcPdf(selectedOrder.order_number)}
                  disabled={isDownloadingOc}
                >
                  {isDownloadingOc ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Printer className="w-4 h-4" />
                  )}
                  {isDownloadingOc ? 'Generating PDF...' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setShowOrderDownload(false)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                  title="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div ref={ocPrintAreaRef} data-print-area className="border border-slate-300 text-slate-900 text-sm bg-white">
              {/* Header bar */}
              <div className="bg-slate-100 border-b border-slate-300 px-4 py-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">ORDER CONFIRMATION DETAILS</span>
                <span className="text-xs font-semibold text-slate-500">Main Stock Store</span>
              </div>

              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-black text-slate-900">Order Confirmation</h2>
                  <img
                    src="/images/vithram-logo.png"
                    alt="Vithram"
                    className="h-10 w-auto object-contain"
                    crossOrigin="anonymous"
                  />
                </div>

                {/* Supplier / Buyer / Shipping */}
                <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-3">
                  <div>
                    <p className="font-bold text-slate-900">Name and Address of Supplier</p>
                    <p className="font-semibold">Vithram India</p>
                    <p>338/3, Venkateshwara Industrial Estate,</p>
                    <p>PKD Nagar, Peelamedu</p>
                    <p>Coimbatore (Tamil Nadu - 33)</p>
                    <p>India - 641004</p>
                    <p>Contact Person: V Support Vithram</p>
                    <p>Email: vsupport@vithram.com</p>
                    <p>GSTIN: 33AALFV2868E1ZZ</p>
                    <p>Contact No: 9788747541</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">Name and Address of Buyer</p>
                    <p className="font-semibold">{selectedOrder.customer_name || ''}</p>
                    <p className="whitespace-pre-line">{selectedOrder.billing_address || ''}</p>
                    <p>{[selectedOrder.state, selectedOrder.pincode].filter(Boolean).join(' - ')}</p>
                    <p>{selectedOrder.country || ''}</p>
                    <p>Email: {selectedOrder.email || ''}</p>
                    <p>Contact No: {selectedOrder.mobile_number || ''}</p>
                    <p>GSTIN: {selectedOrder.gst_number || ''}</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">Shipping Details</p>
                    <p className="font-semibold">Primary Delivery Address</p>
                    <p className="whitespace-pre-line">{selectedOrder.shipping_address || selectedOrder.billing_address || ''}</p>
                    <p>{[selectedOrder.state, selectedOrder.pincode].filter(Boolean).join(' - ')}</p>
                    <p>{selectedOrder.country || ''}</p>
                    <p>GSTIN: {selectedOrder.gst_number || ''}</p>
                  </div>
                </div>

                {/* OC Details */}
                <div className="border border-slate-300">
                  <div className="bg-slate-200 text-center font-bold py-1.5">OC Details</div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 p-3">
                    <div className="flex justify-between gap-2"><span className="text-slate-500">OC Number</span><span className="font-semibold text-right">{selectedOrder.order_number}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-slate-500">OC Date</span><span className="font-semibold text-right">{selectedOrder.created_at ? new Date(selectedOrder.created_at).toLocaleDateString('en-GB') : ''}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-slate-500">Delivery/Dispatch Date</span><span className="font-semibold text-right">{selectedOrder.required_delivery_date ? new Date(selectedOrder.required_delivery_date).toLocaleDateString('en-GB') : ''}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-slate-500">OC Amendment</span><span className="font-semibold text-right">{selectedOrder.oc_amendment_number ?? 0}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-slate-500">PO Number</span><span className="font-semibold text-right">{selectedOrder.customer_po_number || ''}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-slate-500">PO Date</span><span className="font-semibold text-right">{selectedOrder.po_date ? new Date(selectedOrder.po_date).toLocaleDateString('en-GB') : ''}</span></div>
                    {selectedOrder.quotation_number && (
                      <>
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Quotation Number</span><span className="font-semibold text-right">{selectedOrder.quotation_number}</span></div>
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Quotation Amendment No</span><span className="font-semibold text-right">{selectedOrder.quotation_amendment || '0'}</span></div>
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Quotation Date</span><span className="font-semibold text-right">{selectedOrder.quotation_date ? new Date(selectedOrder.quotation_date).toLocaleDateString('en-GB') : ''}</span></div>
                      </>
                    )}
                    <div className="flex justify-between gap-2"><span className="text-slate-500">No of Items</span><span className="font-semibold text-right">{selectedOrder.line_items?.length || 0}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-slate-500">OC Amount</span><span className="font-semibold text-right">₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-slate-500">Payment Terms</span><span className="font-semibold text-right">{selectedOrder.payment_terms || ''}</span></div>
                  </div>
                </div>

                {/* Items table */}
                <table className="w-full border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-2 py-1.5 w-8">#</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Description</th>
                      <th className="border border-slate-300 px-2 py-1.5">HSN/SAC Code</th>
                      <th className="border border-slate-300 px-2 py-1.5">Quantity</th>
                      <th className="border border-slate-300 px-2 py-1.5">Rate</th>
                      <th className="border border-slate-300 px-2 py-1.5">Taxable Amount</th>
                      <th className="border border-slate-300 px-2 py-1.5">
                        {isInterstate ? 'IGST' : 'CGST + SGST'}
                      </th>
                      <th className="border border-slate-300 px-2 py-1.5">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedOrder.line_items || []).map((li, idx) => {
                      const lr = ocSaved?.lines[idx]
                      const taxable = lr ? lr.taxableAfterDiscount : li.totalValue || 0
                      const lineTax = lr ? lr.cgstAmount + lr.sgstAmount + lr.igstAmount : taxable * (ocGstRate / 100)
                      const lineRateLabel = ocSaved
                        ? ocSaved.interstate
                          ? Number(li.igstRate) || 0
                          : (Number(li.cgstRate) || 0) + (Number(li.sgstRate) || 0)
                        : ocGstRate
                      return (
                        <tr key={idx}>
                          <td className="border border-slate-200 px-2 py-1.5 text-center">{idx + 1}</td>
                          <td className="border border-slate-200 px-2 py-1.5">
                            {li.productCode && <p className="font-semibold">{li.productCode}</p>}
                            <p>{li.description || li.productDescription || li.productName || ''}</p>
                            {li.comments && <p className="text-slate-500 italic">Comments: {li.comments}</p>}
                          </td>
                          <td className="border border-slate-200 px-2 py-1.5 text-center">{li.hsnCode || ''}</td>
                          <td className="border border-slate-200 px-2 py-1.5 text-center">{li.quantity} {li.uom || 'Nos'}</td>
                          <td className="border border-slate-200 px-2 py-1.5 text-right">₹{(li.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                          <td className="border border-slate-200 px-2 py-1.5 text-right">₹{taxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                          <td className="border border-slate-200 px-2 py-1.5 text-right">{lineRateLabel}% · ₹{lineTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                          <td className="border border-slate-200 px-2 py-1.5 text-right font-semibold">₹{(taxable + lineTax).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                {/* Amount summary */}
                <div className="grid grid-cols-2 gap-6">
                  <div className="text-xs space-y-2">
                    <div>
                      <p className="text-slate-500">OC Amount</p>
                      <p className="font-semibold">{ocSaved ? ocSaved.words.total : numberToIndianWords(grandTotal)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">{isInterstate ? 'IGST' : 'CGST + SGST'}</p>
                      <p className="font-semibold">{numberToIndianWords(taxAmount)}</p>
                    </div>
                  </div>
                  {ocSaved ? (
                    <div className="text-xs space-y-1">
                      <div className="flex justify-between"><span className="text-slate-500">Product/Component Subtotal</span><span className="font-semibold">₹{fmt(ocSaved.subtotal)}</span></div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          Discount
                          {selectedOrder.discount_type === 'percentage' && selectedOrder.discount_value != null ? ` (${Number(selectedOrder.discount_value)}%)` : ''}
                          {selectedOrder.discount_type === 'fixed' ? ' (Fixed Amount)' : ''}
                        </span>
                        <span className="font-semibold">-₹{fmt(ocSaved.discountAmount)}</span>
                      </div>
                      <div className="flex justify-between"><span className="text-slate-500">Taxable After Discount</span><span className="font-semibold">₹{fmt(ocSaved.taxableAfterDiscount)}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">Packing Charges</span><span className="font-semibold">₹{fmt(ocSaved.packing.amount)}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">Freight Charges</span><span className="font-semibold">₹{fmt(ocSaved.freight.amount)}</span></div>
                      <div className="flex justify-between border-t border-slate-300 pt-1"><span className="text-slate-500">Total Taxable Amount</span><span className="font-semibold">₹{fmt(ocSaved.totalTaxable)}</span></div>
                      {ocSaved.interstate ? (
                        <>
                          <div className="flex justify-between"><span className="text-slate-500">IGST</span><span className="font-semibold">₹{fmt(ocSaved.igstTotal)}</span></div>
                          <p className="text-slate-500">{ocSaved.words.igst}</p>
                        </>
                      ) : (
                        <>
                          <div className="flex justify-between"><span className="text-slate-500">CGST</span><span className="font-semibold">₹{fmt(ocSaved.cgstTotal)}</span></div>
                          <p className="text-slate-500">{ocSaved.words.cgst}</p>
                          <div className="flex justify-between"><span className="text-slate-500">SGST</span><span className="font-semibold">₹{fmt(ocSaved.sgstTotal)}</span></div>
                          <p className="text-slate-500">{ocSaved.words.sgst}</p>
                        </>
                      )}
                      <div className="flex justify-between border-t border-slate-300 pt-1"><span className="text-slate-500">Total Before Round Off</span><span className="font-semibold">₹{fmt(ocSaved.grandTotalBeforeRoundOff)}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">Round-off Adjustment</span><span className="font-semibold">{ocSaved.roundOffAdjustment < 0 ? '-' : ocSaved.roundOffAdjustment > 0 ? '+' : ''}₹{fmt(Math.abs(ocSaved.roundOffAdjustment))}</span></div>
                      <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-1"><span>Grand Total</span><span>₹{fmt(ocSaved.grandTotal)}</span></div>
                    </div>
                  ) : (
                  <div>
                    <table className="w-full text-xs border border-slate-300">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-300 px-2 py-1">CGST</th>
                          <th className="border border-slate-300 px-2 py-1">SGST</th>
                          <th className="border border-slate-300 px-2 py-1">IGST</th>
                          <th className="border border-slate-300 px-2 py-1">Cess</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-slate-200 px-2 py-1 text-center">₹{cgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                          <td className="border border-slate-200 px-2 py-1 text-center">₹{sgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                          <td className="border border-slate-200 px-2 py-1 text-center">₹{igstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                          <td className="border border-slate-200 px-2 py-1 text-center">₹0.00</td>
                        </tr>
                      </tbody>
                    </table>
                    <div className="text-xs mt-2 space-y-1">
                      <div className="flex justify-between"><span className="text-slate-500">Total (before Tax)</span><span className="font-semibold">₹{taxableTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">Total Tax</span><span className="font-semibold">₹{taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">Total (after tax)</span><span className="font-semibold">₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                      <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-1"><span>Grand Total</span><span>₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                    </div>
                  </div>
                  )}
                </div>

                {/* Existing Attachments */}
                {selectedDocs.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-slate-700 mb-1.5">Existing Attachments:</p>
                    <ul className="flex flex-wrap gap-2">
                      {selectedDocs.map(doc => (
                        <li key={doc.id} className="text-xs bg-slate-100 border border-slate-300 rounded px-2 py-1">
                          {doc.file_name}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Comments */}
                {selectedOrder.special_requirements || selectedOrder.customer_specifications ? (
                  <div>
                    <p className="text-xs font-bold text-slate-700">Comments:</p>
                    <p className="text-xs">{selectedOrder.special_requirements || selectedOrder.customer_specifications}</p>
                  </div>
                ) : null}

                {/* Payment Terms */}
                <div>
                  <p className="text-xs font-bold text-slate-700">Payment Terms:</p>
                  <p className="text-xs">{selectedOrder.payment_terms || ''}</p>
                  {selectedOrder.credit_days != null && (
                    <p className="text-xs">Credit Days: {selectedOrder.credit_days}</p>
                  )}
                </div>

                {/* Terms and Conditions */}
                <div>
                  <p className="text-xs font-bold text-slate-700">Terms And Conditions:</p>
                  <p className="text-xs">This is a computer generated document</p>
                </div>

                {/* Bank details + signatory */}
                <div className="grid grid-cols-2 gap-6 border-t border-slate-200 pt-3">
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-slate-700 mb-1">Bank Details:</p>
                    <p>Bank Name: Axis Bank</p>
                    <p>A/C Name: Current Account</p>
                    <p>A/C Number: 918020081490507</p>
                    <p>Branch: Peelamedu Branch</p>
                    <p>IFSC: UTIB0001748</p>
                    <p>MICR: 641211012</p>
                    <p>SWIFT Code: AXISINBB090</p>
                  </div>
                  <div className="text-xs text-right space-y-1">
                    <p className="font-semibold">For Vithram India</p>
                    <img
                      src="/images/vithram-stamp.png"
                      alt="Vithram India company stamp"
                      className="h-16 w-16 object-contain ml-auto"
                      crossOrigin="anonymous"
                    />
                    <p>Authorised Signatory</p>
                  </div>
                </div>
              </div>
            </div>
            <OcPreviewInvoiceActions orderId={selectedOrder.id} orderNumber={selectedOrder.order_number} />
          </div>
        </div>
        )
      })()}
    </div>
  )
}
