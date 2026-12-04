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
  TrendingDown,
  X,
  ChevronDown,
  Loader2,
  FileText,
  Plus,
} from 'lucide-react'
import { StatusBadge } from '@/components/shared'
import { ProgressBar } from '@/components/shared/ProgressBar'
import { useRouter } from 'next/navigation'

const ORDER_STAGES = [
  { id: 'sales',        label: 'Sales',        description: 'Order entry & confirmation' },
  { id: 'finance',      label: 'Finance',       description: 'Payment processing' },
  { id: 'engineering',  label: 'Engineering',   description: 'Design & specs' },
  { id: 'planning',     label: 'Planning',      description: 'Schedule planning' },
  { id: 'stores',       label: 'Stores',        description: 'Material allocation' },
  { id: 'purchase',     label: 'Purchase',      description: 'Supplier orders' },
  { id: 'grn',          label: 'GRN',           description: 'Goods receipt' },
  { id: 'incoming_qc',  label: 'Incoming QC',   description: 'Quality check' },
  { id: 'work_order',   label: 'Work Order',    description: 'WIP creation' },
  { id: 'assembly',     label: 'Assembly',      description: 'Manufacturing' },
  { id: 'final_qc',     label: 'Final QC',      description: 'Final inspection' },
  { id: 'dispatch',     label: 'Dispatch',      description: 'Shipping' },
  { id: 'completed',    label: 'Completed',     description: 'Delivered' },
]

const STAGE_ICONS: Record<string, string> = {
  sales: '📋', finance: '💰', engineering: '🔧', planning: '📅',
  stores: '📦', purchase: '🛒', grn: '📍', incoming_qc: '✓',
  work_order: '📝', assembly: '⚙️', final_qc: '🎯', dispatch: '🚚', completed: '✅',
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
  line_items: Array<{ description: string; quantity: number; rate: number; totalValue: number }>
  sales_person: string | null
  project_name: string | null
  customer_po_number: string | null
  po_value: number
  currency: string
  advance_percentage: number
  payment_terms: string | null
  contact_person: string | null
  mobile_number: string | null
  email: string | null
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
  execution_id?: string | null
}

export function OrderConveyor() {
  const router = useRouter()

  // Orders list state
  const [orders, setOrders] = React.useState<SupabaseOrder[]>([])
  const [ordersLoading, setOrdersLoading] = React.useState(true)
  const [ordersError, setOrdersError] = React.useState<string | null>(null)

  // Dropdown state
  const [dropdownOpen, setDropdownOpen] = React.useState(false)
  const dropdownRef = React.useRef<HTMLDivElement>(null)

  // Selected order detail state
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(null)
  const [orderDetail, setOrderDetail] = React.useState<SupabaseOrder | null>(null)
  const [documents, setDocuments] = React.useState<OrderDocument[]>([])
  const [checklists, setChecklists] = React.useState<OrderChecklist[]>([])
  const [detailLoading, setDetailLoading] = React.useState(false)

  // Checklist modal state
  const [checklistDept, setChecklistDept] = React.useState<string | null>(null)

  // Per-item comments & files: keyed by execution_id
  const [itemComments, setItemComments] = React.useState<Record<string, Array<{ id: string; comment_text: string; created_at: string }>>>({})
  const [itemFiles, setItemFiles] = React.useState<Record<string, Array<{ id: string; document_name: string; document_url: string }>>>({})
  const [itemDetailsLoading, setItemDetailsLoading] = React.useState<Record<string, boolean>>({})
  const [expandedItems, setExpandedItems] = React.useState<Record<string, boolean>>({})

  async function fetchItemDetails(execId: string) {
    if (itemComments[execId] !== undefined || itemDetailsLoading[execId]) return
    setItemDetailsLoading(prev => ({ ...prev, [execId]: true }))
    try {
      const [commentsRes, filesRes] = await Promise.all([
        fetch(`/api/tasks/comments?execution_id=${execId}`).then(r => r.json()),
        fetch(`/api/tasks/documents?execution_id=${execId}`).then(r => r.json()),
      ])
      setItemComments(prev => ({ ...prev, [execId]: commentsRes.comments ?? [] }))
      setItemFiles(prev => ({ ...prev, [execId]: filesRes.documents ?? [] }))
    } catch {
      setItemComments(prev => ({ ...prev, [execId]: [] }))
      setItemFiles(prev => ({ ...prev, [execId]: [] }))
    } finally {
      setItemDetailsLoading(prev => ({ ...prev, [execId]: false }))
    }
  }

  function toggleItemExpand(execId: string) {
    const nowExpanded = !expandedItems[execId]
    setExpandedItems(prev => ({ ...prev, [execId]: nowExpanded }))
    if (nowExpanded) fetchItemDetails(execId)
  }

  // Reset expanded state when modal closes or dept changes
  React.useEffect(() => {
    if (!checklistDept) setExpandedItems({})
  }, [checklistDept])

  // Stage action state
  const [advancing, setAdvancing] = React.useState(false)

  // Fetch all orders on mount
  React.useEffect(() => {
    async function fetchOrders() {
      try {
        const res = await fetch('/api/orders')
        if (!res.ok) throw new Error('Failed to fetch orders')
        const json = await res.json()
        const list: SupabaseOrder[] = json.orders ?? []
        setOrders(list)
        if (list.length > 0) setSelectedOrderId(list[0].id)
      } catch (err: any) {
        setOrdersError(err.message)
      } finally {
        setOrdersLoading(false)
      }
    }
    fetchOrders()
  }, [])

  // Fetch order detail whenever selection changes
  React.useEffect(() => {
    if (!selectedOrderId) return
    async function fetchDetail() {
      setDetailLoading(true)
      try {
        const res = await fetch(`/api/orders/${selectedOrderId}`)
        if (!res.ok) throw new Error('Failed to fetch order detail')
        const json = await res.json()
        setOrderDetail(json.order)
        setDocuments(json.documents ?? [])
        setChecklists(json.checklists ?? [])
      } catch {
        // silently fail — order summary from list is still shown
      } finally {
        setDetailLoading(false)
      }
    }
    fetchDetail()
  }, [selectedOrderId])

  // Close dropdown on outside click
  React.useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const order = orderDetail ?? orders.find(o => o.id === selectedOrderId) ?? null
  const currentStageIndex = ORDER_STAGES.findIndex(s => s.id === order?.current_stage)

  // Departments that have checklist items for this order
  const checklistDepts = React.useMemo(() => {
    const depts = new Set(checklists.map(c => c.department))
    return Array.from(depts)
  }, [checklists])

  const getChecklistsForDept = (dept: string) =>
    checklists.filter(c => c.department === dept)

  const handleAdvanceStage = async () => {
    if (!order || currentStageIndex >= ORDER_STAGES.length - 1) return
    const nextStage = ORDER_STAGES[currentStageIndex + 1]
    setAdvancing(true)
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_stage: nextStage.id }),
      })
      if (res.ok) {
        const json = await res.json()
        setOrderDetail(json.order)
        setOrders(prev => prev.map(o => o.id === order.id ? { ...o, current_stage: nextStage.id } : o))
      }
    } finally {
      setAdvancing(false)
    }
  }

  const handleMarkComplete = async () => {
    if (!order) return
    setAdvancing(true)
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed', current_stage: 'completed' }),
      })
      if (res.ok) {
        const json = await res.json()
        setOrderDetail(json.order)
        setOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: 'completed', current_stage: 'completed' } : o))
      }
    } finally {
      setAdvancing(false)
    }
  }

  // ---------- Loading / error states ----------
  if (ordersLoading) {
    return (
      <div className="flex items-center justify-center h-64 gap-3 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin" />
        <span>Loading orders...</span>
      </div>
    )
  }

  if (ordersError) {
    return (
      <div className="flex items-center justify-center h-64 text-red-500 gap-2">
        <AlertTriangle className="w-5 h-5" />
        <span>{ordersError}</span>
      </div>
    )
  }

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4 text-slate-500">
        <FileText className="w-12 h-12 text-slate-300" />
        <p className="text-lg font-medium">No orders yet</p>
        <Button onClick={() => router.push('/dashboard/orders/new')} className="bg-blue-600 hover:bg-blue-700 gap-2">
          <Plus className="w-4 h-4" />
          Create First Order
        </Button>
      </div>
    )
  }

  const selectedOrderMeta = orders.find(o => o.id === selectedOrderId)

  return (
    <div className="space-y-6">

      {/* ---- ORDER SELECTOR DROPDOWN ---- */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="relative flex-1 min-w-64 max-w-md" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(v => !v)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white border-2 border-slate-200 rounded-lg hover:border-blue-400 transition-colors text-left shadow-sm"
          >
            <div className="flex-1 min-w-0">
              {selectedOrderMeta ? (
                <div>
                  <span className="font-bold text-slate-900">{selectedOrderMeta.order_number}</span>
                  {selectedOrderMeta.customer_name && (
                    <span className="text-slate-500 ml-2 text-sm truncate">{selectedOrderMeta.customer_name}</span>
                  )}
                </div>
              ) : (
                <span className="text-slate-400">Select an order...</span>
              )}
            </div>
            <ChevronDown className={`w-4 h-4 text-slate-500 flex-shrink-0 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {dropdownOpen && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-50 max-h-72 overflow-y-auto">
              {orders.map(o => (
                <button
                  key={o.id}
                  onClick={() => { setSelectedOrderId(o.id); setDropdownOpen(false) }}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 border-b last:border-0 transition-colors ${
                    selectedOrderId === o.id ? 'bg-blue-50 border-blue-100' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-slate-900 text-sm">{o.order_number}</p>
                      {o.customer_name && <p className="text-xs text-slate-500 truncate">{o.customer_name}</p>}
                      {o.product_type && <p className="text-xs text-slate-400 truncate">{o.product_type}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        o.status === 'completed' ? 'bg-green-100 text-green-700'
                        : o.status === 'in_progress' ? 'bg-blue-100 text-blue-700'
                        : o.status === 'delayed' ? 'bg-red-100 text-red-700'
                        : 'bg-slate-100 text-slate-600'
                      }`}>
                        {o.status}
                      </span>
                      <span className="text-xs text-slate-400">
                        {ORDER_STAGES.find(s => s.id === o.current_stage)?.label ?? o.current_stage}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <Button
          onClick={() => router.push('/dashboard/orders/new')}
          className="bg-blue-600 hover:bg-blue-700 gap-2 flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
          Create Order
        </Button>
      </div>

      {/* ---- ORDER DETAIL ---- */}
      {detailLoading && (
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading order details...
        </div>
      )}

      {order && (
        <>
          {/* Order Summary Card */}
          <Card className={`p-5 text-white rounded-lg border-l-4 shadow-md ${
            order.status === 'completed' ? 'bg-gradient-to-r from-green-600 to-green-700 border-l-green-400'
            : order.status === 'on_hold' ? 'bg-gradient-to-r from-orange-600 to-orange-700 border-l-orange-400'
            : order.status === 'cancelled' ? 'bg-gradient-to-r from-red-600 to-red-700 border-l-red-400'
            : 'bg-gradient-to-r from-blue-600 to-blue-700 border-l-blue-400'
          }`}>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Order</p>
                <p className="text-lg font-bold">{order.order_number}</p>
              </div>
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Customer</p>
                <p className="text-sm font-semibold truncate">{order.customer_name ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Product</p>
                <p className="text-sm font-semibold truncate">{order.product_type ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Value</p>
                <p className="text-lg font-bold">
                  {order.currency ?? 'INR'} {(order.total_order_value ?? 0).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Risk</p>
                <span className={`inline-block text-xs font-bold px-2 py-1 rounded mt-1 ${
                  order.risk_score === 'high' ? 'bg-red-500'
                  : order.risk_score === 'medium' ? 'bg-amber-500'
                  : 'bg-green-500'
                }`}>
                  {(order.risk_score ?? 'low').toUpperCase()}
                </span>
              </div>
            </div>

            {/* Second row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 pt-4 border-t border-blue-500">
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">PO Number</p>
                <p className="text-sm">{order.customer_po_number ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Delivery Date</p>
                <p className="text-sm">
                  {order.required_delivery_date
                    ? new Date(order.required_delivery_date).toLocaleDateString()
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Sales Person</p>
                <p className="text-sm">{order.sales_person ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase font-semibold opacity-80">Priority</p>
                <p className="text-sm capitalize">{order.delivery_priority ?? 'normal'}</p>
              </div>
            </div>
          </Card>

            {/* CONVEYOR BELT */}
          <Card className="p-8 bg-slate-50 border-2 border-slate-200 border-l-4 border-l-slate-900 shadow-md hover:shadow-lg transition-shadow">
            <div className="mb-6">
              <h3 className="text-xl font-bold text-slate-900 mb-2">Production Conveyor Belt</h3>
              <p className="text-sm text-slate-600 mb-4">13-Stage Manufacturing Pipeline</p>
              <ProgressBar
                percent={Math.round((currentStageIndex / ORDER_STAGES.length) * 100)}
                label="Order Progress"
                color={order.risk_score === 'high' ? 'red' : order.risk_score === 'medium' ? 'orange' : 'blue'}
              />
            </div>

            <div className="relative">
              <div className="absolute top-20 left-0 right-0 h-1 bg-slate-400 rounded-full" />
              <div className="overflow-x-auto pb-4">
                <div className="flex gap-3 min-w-max md:min-w-full">
                  {ORDER_STAGES.map((stage, index) => {
                    const isCompleted = currentStageIndex > index
                    const isCurrent = stage.id === order.current_stage
                    const deptItems = getChecklistsForDept(stage.id)
                    const pendingItems = deptItems.filter(c => !c.completed).length

                    return (
                      <div key={stage.id} className="flex flex-col items-center flex-1 min-w-max md:min-w-0">
                        <div
                          onClick={() => deptItems.length > 0 && setChecklistDept(stage.id)}
                          title={deptItems.length > 0 ? `View ${stage.label} checklist` : stage.label}
                          className={`w-20 h-20 rounded-full flex items-center justify-center font-bold text-2xl transition-all transform mb-4 relative shadow-md ${
                            deptItems.length > 0 ? 'cursor-pointer hover:scale-110 hover:shadow-lg' : ''
                          } ${
                            isCompleted
                              ? 'bg-green-500 text-white'
                              : isCurrent
                              ? 'bg-blue-500 text-white shadow-xl ring-4 ring-blue-300 animate-pulse'
                              : 'bg-slate-300 text-slate-600'
                          }`}
                        >
                          {STAGE_ICONS[stage.id] ?? '⚪'}

                          {pendingItems > 0 && isCurrent && (
                            <div className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold px-2 py-1 rounded-full min-w-6 text-center">
                              {pendingItems}
                            </div>
                          )}
                        </div>

                        <div className="text-center w-20">
                          <p className="font-bold text-xs text-slate-900">{stage.label}</p>
                          {isCurrent && <p className="text-xs text-blue-600 font-semibold">Now</p>}
                          {isCompleted && <p className="text-xs text-green-600 font-semibold">Done</p>}
                        </div>

                        <div className="text-center mt-2">
                          {isCompleted && <CheckCircle2 className="w-5 h-5 text-green-500 mx-auto" />}
                          {isCurrent && <Zap className="w-5 h-5 text-blue-500 mx-auto animate-bounce" />}
                          {!isCompleted && !isCurrent && index > currentStageIndex && (
                            <Clock className="w-5 h-5 text-slate-300 mx-auto" />
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Legend */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8 pt-6 border-t">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-green-500" />
                <span className="text-xs text-slate-700">Completed</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-blue-500 animate-pulse" />
                <span className="text-xs text-slate-700">Current</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-slate-300" />
                <span className="text-xs text-slate-700">Pending</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-red-500" />
                <span className="text-xs text-slate-700">Checklist items pending</span>
              </div>
            </div>
          </Card>

          {/* Progress + Stage Info */}
          <Card className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="flex items-start gap-3">
                <Zap className="w-6 h-6 text-blue-500 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold text-slate-900">Current Stage</h4>
                  <p className="text-sm text-slate-600">{ORDER_STAGES[currentStageIndex]?.label ?? '—'}</p>
                  <p className="text-xs text-slate-500 mt-1">{ORDER_STAGES[currentStageIndex]?.description}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <TrendingDown className="w-6 h-6 text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="w-full">
                  <h4 className="font-semibold text-slate-900">Progress</h4>
                  <div className="w-full bg-slate-200 rounded-full h-2 mt-2">
                    <div
                      className="bg-blue-500 h-2 rounded-full transition-all"
                      style={{ width: `${Math.round((Math.max(currentStageIndex, 0) + 1) / ORDER_STAGES.length * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Stage {currentStageIndex + 1} of {ORDER_STAGES.length}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-slate-500 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold text-slate-900">Checklists</h4>
                  <p className="text-sm text-slate-600">
                    {checklists.filter(c => c.completed).length} / {checklists.length} items complete
                  </p>
                  <p className="text-xs text-slate-500 mt-1">across {checklistDepts.length} departments</p>
                </div>
              </div>
            </div>
          </Card>

          {/* Documents Section */}
          {documents.length > 0 && (
            <Card className="p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-4">Documents</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {documents.map(doc => (
                  <div key={doc.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border">
                    <FileText className="w-5 h-5 text-blue-500 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{doc.file_name}</p>
                      <p className="text-xs text-slate-500">{doc.doc_type}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Stage Actions */}
          {order.status !== 'completed' && (
            <Card className="p-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div>
                  <h4 className="font-semibold text-slate-900">Move Production Forward</h4>
                  <p className="text-sm text-slate-600">
                    {ORDER_STAGES[currentStageIndex]?.label} stage — ready to proceed?
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Button variant="outline" onClick={handleMarkComplete} disabled={advancing}>
                    {advancing ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Mark Complete'}
                  </Button>
                  {currentStageIndex < ORDER_STAGES.length - 1 && (
                    <Button onClick={handleAdvanceStage} disabled={advancing} className="bg-blue-600 hover:bg-blue-700">
                      {advancing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                      Move to Next Stage <ChevronRight className="w-4 h-4 ml-2" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          )}
        </>
      )}

      {/* ---- DEPT CHECKLIST MODAL ---- */}
      {checklistDept && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="p-6 flex-1 overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 capitalize">
                    {checklistDept.replace('_', ' ')} Department Checklist
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">Order: {order?.order_number}</p>
                </div>
                <button onClick={() => setChecklistDept(null)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Progress bar */}
              {(() => {
                const deptItems = getChecklistsForDept(checklistDept)
                const completed = deptItems.filter(c => c.completed).length
                const total = deptItems.length
                return (
                  <>
                    <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-semibold text-slate-700">Progress</span>
                        <span className="text-sm font-bold text-blue-600">{completed}/{total}</span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2">
                        <div
                          className="bg-blue-500 h-2 rounded-full transition-all"
                          style={{ width: total > 0 ? `${Math.round((completed / total) * 100)}%` : '0%' }}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {deptItems.length === 0 ? (
                        <p className="text-sm text-slate-500 text-center py-8">No checklist items for this department.</p>
                      ) : (
                        deptItems.map(item => {
                          const execId = item.execution_id ?? null
                          const isExpanded = execId ? (expandedItems[execId] ?? false) : false
                          const comments = execId ? (itemComments[execId] ?? []) : []
                          const files = execId ? (itemFiles[execId] ?? []) : []
                          const loading = execId ? (itemDetailsLoading[execId] ?? false) : false
                          const hasData = comments.length > 0 || files.length > 0

                          return (
                          <div
                            key={item.id}
                            className={`rounded-lg border ${
                              item.completed
                                ? 'bg-green-50 border-green-200'
                                : item.mandatory
                                ? 'bg-red-50 border-red-200'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            {/* Row — always visible */}
                            <div className="flex items-start gap-3 p-3">
                              <div className="mt-0.5 flex-shrink-0">
                                {item.completed
                                  ? <CheckCircle2 className="w-5 h-5 text-green-600" />
                                  : <div className="w-5 h-5 rounded border-2 border-slate-300" />
                                }
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className={`text-sm font-medium ${item.completed ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                                  {item.item}
                                </p>
                                {item.mandatory && !item.completed && (
                                  <span className="inline-block text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded mt-1 font-semibold">Required</span>
                                )}
                                {item.completed && item.completed_at && (
                                  <p className="text-xs text-slate-400 mt-0.5">Completed {new Date(item.completed_at).toLocaleDateString()}</p>
                                )}
                              </div>
                              {/* Expand toggle — only show if there is an execution_id */}
                              {execId && (
                                <button
                                  onClick={() => toggleItemExpand(execId)}
                                  className="flex-shrink-0 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 px-2 py-1 rounded hover:bg-slate-200 transition-colors"
                                  title={isExpanded ? 'Hide comments & files' : 'Show comments & files'}
                                >
                                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                  {isExpanded ? 'Hide' : 'Details'}
                                </button>
                              )}
                            </div>

                            {/* Expanded section */}
                            {execId && isExpanded && (
                              <div className="border-t border-inherit px-3 pb-3 pt-2">
                                {loading ? (
                                  <div className="flex items-center gap-2 text-xs text-slate-400 py-1">
                                    <Loader2 className="w-3 h-3 animate-spin" /> Loading comments & attachments...
                                  </div>
                                ) : !hasData ? (
                                  <p className="text-xs text-slate-400 py-1">No comments or attachments for this item.</p>
                                ) : (
                                  <div className="space-y-3">
                                    {/* Comments */}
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
                                    {/* Files */}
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
                        })
                      )}
                    </div>
                  </>
                )
              })()}
            </div>

            <div className="p-4 border-t flex justify-end">
              <Button onClick={() => setChecklistDept(null)} className="bg-blue-600 hover:bg-blue-700">
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
