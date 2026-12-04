'use client'

import React from 'react'
import { useParams } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { TaskCard } from '@/components/shared/TaskCard'
import { AlertCircle, CheckCircle2, Clock, Loader2, ChevronDown } from 'lucide-react'
import { useToast } from '@/lib/hooks/useToast'

interface OrderSummary {
  id: string
  order_number: string
  customer_name: string
  status: string
  risk_score: string
  product_type: string | null
  quantity?: number
  required_delivery_date?: string
  created_at?: string
}

interface ChecklistRow {
  id: string                // order_checklists.id
  item: string
  department: string
  mandatory: boolean
  sequence: number
  completed: boolean
  completed_at?: string
  notes?: string
  eta_value?: number | null
  eta_unit?: 'minutes' | 'hours' | 'days' | null
}

// Computes a checklist item's deadline as (order creation time + its configured
// ETA) and whether that deadline has already passed for an incomplete item.
function computeEta(orderCreatedAt: string | undefined, cl: ChecklistRow, isApproved: boolean) {
  if (!orderCreatedAt || cl.eta_value == null || !cl.eta_unit) {
    return { label: undefined as string | undefined, overdue: false }
  }
  const msPerUnit = cl.eta_unit === 'minutes' ? 60_000 : cl.eta_unit === 'hours' ? 3_600_000 : 86_400_000
  const deadline = new Date(new Date(orderCreatedAt).getTime() + cl.eta_value * msPerUnit)
  const label = deadline.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
  })
  const overdue = !isApproved && deadline.getTime() < Date.now()
  return { label, overdue }
}

interface ExecutionRecord {
  id: string
  status: 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
  is_completed: boolean
}

interface Comment {
  id: string
  author: string
  text: string
  date: string
}

interface Doc {
  id: string
  name: string
  url: string
  type: string
}

// Per-item state stored in a map keyed by order_checklist id
interface ItemState {
  executionId: string | null
  status: 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
  comments: Comment[]
  documents: Doc[]
  loading: boolean
}

export function DepartmentOrdersActivities() {
  const params = useParams()
  let deptStr = 'sales'
  if (typeof params?.dept === 'string') deptStr = params.dept
  else if (Array.isArray(params?.dept) && params.dept.length > 0) deptStr = params.dept[0]
  const dept = deptStr

  const [orders, setOrders] = React.useState<OrderSummary[]>([])
  const [ordersLoading, setOrdersLoading] = React.useState(true)
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>('')
  const [selectedOrder, setSelectedOrder] = React.useState<OrderSummary | null>(null)
  const [checklists, setChecklists] = React.useState<ChecklistRow[]>([])
  const [checklistLoading, setChecklistLoading] = React.useState(false)
  const [itemStates, setItemStates] = React.useState<Record<string, ItemState>>({})

  const toast = useToast()

  // Fetch all orders on mount
  React.useEffect(() => {
    setOrdersLoading(true)
    fetch('/api/orders')
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (json?.orders) {
          setOrders(json.orders)
          if (json.orders.length > 0) setSelectedOrderId(json.orders[0].id)
        }
      })
      .catch(() => { })
      .finally(() => setOrdersLoading(false))
  }, [])

  // When order selection changes, fetch its checklists filtered by this dept
  React.useEffect(() => {
    if (!selectedOrderId) return
    const order = orders.find(o => o.id === selectedOrderId) || null
    setSelectedOrder(order)
    setChecklists([])
    setItemStates({})
    setChecklistLoading(true)

    fetch(`/api/orders/${selectedOrderId}`)
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (!json) return
        const deptChecklists: ChecklistRow[] = (json.checklists || [])
          .filter((c: ChecklistRow) => c.department === dept)
          .sort((a: ChecklistRow, b: ChecklistRow) => a.sequence - b.sequence)
        setChecklists(deptChecklists)

        // For each checklist item, try to get or create an execution record
        deptChecklists.forEach((cl: ChecklistRow) => {
          setItemStates(prev => ({
            ...prev,
            [cl.id]: { executionId: null, status: 'pending', comments: [], documents: [], loading: true },
          }))
          loadOrCreateExecution(cl, selectedOrderId, dept)
        })
      })
      .catch(() => { })
      .finally(() => setChecklistLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOrderId, dept])

  // Get or create an execution record for a checklist item, then load its comments + docs
  async function loadOrCreateExecution(cl: ChecklistRow, orderId: string, department: string) {
    try {
      // POST to execute endpoint — upserts on (order_id, department, order_checklist_id)
      // We pass order_checklist_id so the backend can look it up
      const res = await fetch('/api/checklists/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: orderId,
          department,
          order_checklist_id: cl.id,
          is_completed: cl.completed,
          notes: cl.notes || '',
        }),
      })
      const json = res.ok ? await res.json() : null
      const execData = json?.data?.[0] || json?.data || null

      if (execData?.id) {
        const executionId = execData.id
        // Load comments and documents in parallel
        const [commentsRes, docsRes] = await Promise.all([
          fetch(`/api/tasks/comments?execution_id=${executionId}`),
          fetch(`/api/tasks/documents?execution_id=${executionId}`),
        ])
        const commentsJson = commentsRes.ok ? await commentsRes.json() : null
        const docsJson = docsRes.ok ? await docsRes.json() : null

        const comments: Comment[] = (commentsJson?.comments || []).map((c: any) => ({
          id: c.id,
          author: c.user?.full_name || c.user?.email || 'User',
          text: c.comment_text,
          date: new Date(c.created_at).toLocaleString(),
        }))
        const documents: Doc[] = (docsJson?.documents || []).map((d: any) => ({
          id: d.id,
          name: d.document_name,
          url: d.document_url,
          type: d.document_type,
        }))

        setItemStates(prev => ({
          ...prev,
          [cl.id]: {
            executionId,
            status: execData.status || (cl.completed ? 'approved' : 'pending'),
            comments,
            documents,
            loading: false,
          },
        }))
      } else {
        // Execution record not created yet (e.g. script 008 not run) — use local state only
        setItemStates(prev => ({
          ...prev,
          [cl.id]: {
            executionId: null,
            status: cl.completed ? 'approved' : 'pending',
            comments: [],
            documents: [],
            loading: false,
          },
        }))
      }
    } catch {
      setItemStates(prev => ({
        ...prev,
        [cl.id]: {
          executionId: null,
          status: cl.completed ? 'approved' : 'pending',
          comments: [],
          documents: [],
          loading: false,
        },
      }))
    }
  }

  // Status change handler — calls /api/tasks/status
  async function handleStatusChange(clId: string, newStatus: string) {
    const state = itemStates[clId]
    if (!state?.executionId) {
      // optimistic local update only
      setItemStates(prev => ({
        ...prev,
        [clId]: { ...prev[clId], status: newStatus as any },
      }))
      return
    }
    const res = await fetch('/api/tasks/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checklist_execution_id: state.executionId,
        new_status: newStatus,
      }),
    })
    if (res.ok) {
      setItemStates(prev => ({
        ...prev,
        [clId]: { ...prev[clId], status: newStatus as any },
      }))
    }
  }

  // Add comment handler
  async function handleAddComment(clId: string, text: string) {
    const state = itemStates[clId]
    if (!state?.executionId) return
    const res = await fetch('/api/tasks/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checklist_execution_id: state.executionId,
        comment_text: text,
      }),
    })
    const json = res.ok ? await res.json() : null
    if (json?.data) {
      const newComment: Comment = {
        id: json.data.id,
        author: 'You',
        text,
        date: new Date().toLocaleString(),
      }
      setItemStates(prev => ({
        ...prev,
        [clId]: {
          ...prev[clId],
          comments: [newComment, ...prev[clId].comments],
        },
      }))
    }
  }

  // Add document handler — uploads to /api/tasks/documents (multipart)
  async function handleAddDocument(clId: string, file: File) {
    const state = itemStates[clId]
    if (!state?.executionId) return
    const formData = new FormData()
    formData.append('file', file)
    formData.append('execution_id', state.executionId)
    const res = await fetch('/api/tasks/documents', { method: 'POST', body: formData })
    const json = res.ok ? await res.json() : null
    if (json?.data) {
      const newDoc: Doc = {
        id: json.data.id,
        name: json.data.document_name,
        url: json.data.document_url,
        type: json.data.document_type,
      }
      setItemStates(prev => ({
        ...prev,
        [clId]: {
          ...prev[clId],
          documents: [newDoc, ...prev[clId].documents],
        },
      }))
      toast.success("Document Uploaded")
    }
  }

  const pendingCount = Object.values(itemStates).filter(s => s.status === 'pending').length
  const inProgressCount = Object.values(itemStates).filter(s => s.status === 'in_progress').length
  const awaitingCount = Object.values(itemStates).filter(s => s.status === 'awaiting_information').length
  const approvedCount = Object.values(itemStates).filter(s => s.status === 'approved').length

  return (
    <div className="space-y-6">
      {/* Order Selector */}
      <Card className="p-4">
        <label className="text-sm font-semibold text-slate-700 block mb-2">Select Order</label>
        {ordersLoading ? (
          <div className="flex items-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading orders...
          </div>
        ) : (
          <div className="relative">
            <select
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="w-full px-3 py-2 pr-8 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none bg-white text-sm"
            >
              {orders.length === 0 && (
                <option value="">No orders found</option>
              )}
              {orders.map(o => (
                <option key={o.id} value={o.id}>
                  {o.order_number} — {o.customer_name} ({o.status})
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          </div>
        )}
      </Card>

      {/* Order Summary */}
      {selectedOrder && (
        <Card className="p-4 bg-slate-50 border-slate-200">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-slate-500 text-xs font-semibold uppercase tracking-wide">Order #</p>
              <p className="text-base font-bold text-slate-900 mt-0.5">{selectedOrder.order_number}</p>
            </div>
            <div>
              <p className="text-slate-500 text-xs font-semibold uppercase tracking-wide">Customer</p>
              <p className="text-slate-900 mt-0.5">{selectedOrder.customer_name}</p>
            </div>
            <div>
              <p className="text-slate-500 text-xs font-semibold uppercase tracking-wide">Product</p>
              <p className="text-slate-900 mt-0.5">{selectedOrder.product_type || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500 text-xs font-semibold uppercase tracking-wide">Risk</p>
              <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-semibold ${selectedOrder.risk_score === 'high' ? 'bg-red-100 text-red-700' :
                  selectedOrder.risk_score === 'medium' ? 'bg-amber-100 text-amber-700' :
                    'bg-green-100 text-green-700'
                }`}>{selectedOrder.risk_score?.toUpperCase() || 'LOW'}</span>
            </div>
          </div>
        </Card>
      )}

      {/* Stats */}
      {checklists.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="p-3 text-center">
            <p className="text-xs text-slate-600 font-semibold">Pending</p>
            <p className="text-2xl font-bold text-slate-900">{pendingCount}</p>
          </Card>
          <Card className="p-3 text-center bg-blue-50 border-blue-200">
            <p className="text-xs text-blue-700 font-semibold">In Progress</p>
            <p className="text-2xl font-bold text-blue-900">{inProgressCount}</p>
          </Card>
          <Card className="p-3 text-center bg-orange-50 border-orange-200">
            <p className="text-xs text-orange-700 font-semibold">Awaiting Info</p>
            <p className="text-2xl font-bold text-orange-900">{awaitingCount}</p>
          </Card>
          <Card className="p-3 text-center bg-emerald-50 border-emerald-200">
            <p className="text-xs text-emerald-700 font-semibold">Approved</p>
            <p className="text-2xl font-bold text-emerald-900">{approvedCount}</p>
          </Card>
        </div>
      )}

      {/* Checklist Task Cards */}
      {checklistLoading ? (
        <Card className="p-8 text-center">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
          <p className="text-sm text-slate-500">Loading checklist...</p>
        </Card>
      ) : checklists.length === 0 && selectedOrderId ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-slate-500">No checklist items found for this department on the selected order.</p>
          <p className="text-xs text-slate-400 mt-1">Make sure checklist items are configured for the <strong>{dept}</strong> department in Admin Settings.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Progress header */}
          {checklists.length > 0 && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg p-4 border border-blue-200">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-slate-900 capitalize">{dept} Checklist — {checklists.length} items</h3>
                <span className="text-sm font-semibold text-blue-700">{approvedCount}/{checklists.length} approved</span>
              </div>
              <div className="w-full bg-slate-200 rounded-full h-2">
                <div
                  className="h-2 bg-gradient-to-r from-blue-500 to-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${checklists.length > 0 ? (approvedCount / checklists.length) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}

          {/* One TaskCard per checklist item */}
          {checklists.map(cl => {
            const state = itemStates[cl.id]
            const isLoading = state?.loading !== false
            const eta = computeEta(selectedOrder?.created_at, cl, state?.status === 'approved')

            return (
              <div key={cl.id}>
                {isLoading ? (
                  <Card className="p-4 flex items-center gap-3 text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="text-sm">{cl.item}</span>
                  </Card>
                ) : (
                  <TaskCard
                    id={cl.id}
                    taskName={cl.item}
                    description={cl.mandatory ? 'Required field' : 'Optional field'}
                    status={state?.status || 'pending'}
                    priority={cl.mandatory ? 'high' : 'normal'}
                    dueDate={eta.label}
                    etaOverdue={eta.overdue}
                    comments={state?.comments || []}
                    documents={state?.documents || []}
                    onStatusChange={(newStatus) => handleStatusChange(cl.id, newStatus)}
                    onAddComment={(text) => handleAddComment(cl.id, text)}
                    onAddDocument={(file) => handleAddDocument(cl.id, file)}
                  />
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
