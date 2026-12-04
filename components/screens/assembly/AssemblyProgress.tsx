'use client'

import React, { useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import useSWR, { mutate as globalMutate } from 'swr'
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
} from 'recharts'
import {
  ChevronLeft, RefreshCw, MoreVertical, Play, CheckCircle2,
  PauseCircle, AlertTriangle, FileText, Paperclip, Download,
  Clock, CheckCheck, Circle, Activity, AlertCircle, Search,
  ChevronRight, ListChecks, Users, BookOpen, Timer, FolderOpen,
  History, ArrowRight, Printer, MoreHorizontal,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { AssemblyOperationsTab } from './AssemblyOrderDetail'

// ─── Fetcher ──────────────────────────────────────────────────────────────────
const fetcher = (url: string) => fetch(url).then(r => r.json())

// ─── Types ────────────────────────────────────────────────────────────────────
interface AssemblyOrder {
  id: string
  asm_number: string
  order_number?: string
  customer_name?: string
  customer_order_no?: string
  component_name?: string
  pump_model?: string
  priority?: string
  delivery_date?: string
  status?: string
  team_assigned?: string
  assembly_qty?: number
  completed_qty?: number
  rejected_qty?: number
  uom?: string
  actual_start_date?: string
  progress_pct?: number
  assigned_to?: string
  assembly_line?: string
}

interface AssemblyOperation {
  id: string
  seq_no: number
  operation_code?: string
  operation_name: string
  work_centre?: string
  operator_name?: string
  operator_initials?: string
  actual_start?: string
  actual_end?: string
  planned_start?: string
  planned_end?: string
  status: string
  completed_qty?: number
  rejected_qty?: number
  rework_qty?: number
  planned_qty?: number
  progress_pct?: number
  operation_notes?: string
  remarks?: string
  attachments?: Array<{ name: string; size: string; url?: string }>
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmt(ts?: string) {
  if (!ts) return '—'
  const d = new Date(ts)
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    + ', ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}
function fmtDate(d?: string) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
function fmtTime(ts?: string) {
  if (!ts) return '—'
  return new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}
function getInitials(name?: string) {
  if (!name) return '?'
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}
function avatarColor(name?: string) {
  const colors = ['bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-orange-500', 'bg-pink-500', 'bg-teal-500']
  const idx = (name?.charCodeAt(0) ?? 0) % colors.length
  return colors[idx]
}
function opProgress(op: AssemblyOperation) {
  if (op.progress_pct != null) return Math.round(op.progress_pct)
  if (!op.planned_qty || op.planned_qty === 0) {
    if (op.status === 'Completed') return 100
    if (op.status === 'In Progress') return 50
    return 0
  }
  return Math.min(100, Math.round(((op.completed_qty ?? 0) / op.planned_qty) * 100))
}
function statusColor(status: string) {
  switch (status) {
    case 'Completed': return 'bg-green-100 text-green-700 border-green-200'
    case 'In Progress': return 'bg-blue-100 text-blue-700 border-blue-200'
    case 'Not Started':
    case 'Pending': return 'bg-gray-100 text-gray-500 border-gray-200'
    case 'On Hold': return 'bg-orange-100 text-orange-700 border-orange-200'
    default: return 'bg-gray-100 text-gray-500 border-gray-200'
  }
}
function priorityColor(p?: string) {
  if (p === 'High') return 'bg-red-100 text-red-700 border border-red-200'
  if (p === 'Medium') return 'bg-orange-100 text-orange-700 border border-orange-200'
  return 'bg-green-100 text-green-700 border border-green-200'
}
function orderStatusStyle(s?: string) {
  if (s === 'In Progress') return 'bg-blue-100 text-blue-700 border border-blue-200'
  if (s === 'Ready To Assemble') return 'bg-green-100 text-green-700 border border-green-200'
  if (s === 'Completed' || s === 'Assembly Complete') return 'bg-emerald-100 text-emerald-700 border border-emerald-200'
  if (s === 'On Hold') return 'bg-orange-100 text-orange-700 border border-orange-200'
  return 'bg-gray-100 text-gray-600 border border-gray-200'
}

// ─── Workflow Stepper ─────────────────────────────────────────────────────────
const WORKFLOW_STEPS = [
  { label: 'Components Ready', step: 1 },
  { label: 'Material Issued', step: 2 },
  { label: 'Assembly In Progress', step: 3 },
  { label: 'Assembly Complete', step: 4 },
  { label: 'Send to Testing', step: 5 },
  { label: 'Final QC', step: 6 },
  { label: 'Dispatch', step: 7 },
]
function activeStep(status?: string) {
  if (!status) return 1
  if (['Pending', 'Ready To Assemble', 'Components Pending', 'Waiting Components'].includes(status)) return 1
  if (status === 'Material Issued') return 2
  if (['Assembly In Progress', 'In Progress'].includes(status)) return 3
  if (['Assembly Completed', 'Assembly Complete'].includes(status)) return 4
  if (['Sent To Testing', 'Testing Pending'].includes(status)) return 5
  if (status === 'Final QC') return 6
  if (['Ready For Dispatch', 'Completed'].includes(status)) return 7
  return 3
}

// ─── Order Selector ───────────────────────────────────────────────────────────
interface OrderSelectorProps { onSelect: (o: AssemblyOrder) => void }
function OrderSelector({ onSelect }: OrderSelectorProps) {
  const { data, isLoading } = useSWR('/api/assembly', fetcher)
  const [search, setSearch] = useState('')

  const orders: AssemblyOrder[] = (data?.orders ?? []).filter((o: AssemblyOrder) => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      o.asm_number?.toLowerCase().includes(q) ||
      o.customer_name?.toLowerCase().includes(q) ||
      o.component_name?.toLowerCase().includes(q) ||
      o.status?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900">Assembly Progress</h1>
        <p className="text-sm text-gray-500 mt-1">Select an assembly order to track and update its operations</p>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex items-center gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search orders..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <span className="text-xs text-gray-500">{orders.length} orders</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Assembly Order No', 'Customer', 'Product / Pump Model', 'Priority', 'Status', 'Progress', 'Action'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-12 text-gray-400 text-sm">Loading assembly orders...</td></tr>
              ) : orders.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-12 text-gray-400 text-sm">No assembly orders found</td></tr>
              ) : orders.map((o: AssemblyOrder) => {
                const pct = o.progress_pct ?? 0
                return (
                  <tr key={o.id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-4 py-3">
                      <button onClick={() => onSelect(o)} className="text-blue-600 font-semibold hover:underline">
                        {o.asm_number}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{o.customer_name ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-700">{o.pump_model ?? o.component_name ?? '—'}</td>
                    <td className="px-4 py-3">
                      {o.priority && (
                        <span className={cn('text-xs font-medium px-2 py-0.5 rounded', priorityColor(o.priority))}>
                          {o.priority}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('text-xs font-medium px-2 py-0.5 rounded border', orderStatusStyle(o.status))}>
                        {o.status ?? 'Pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs text-gray-500 w-8">{pct}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => onSelect(o)}>
                        Track Progress
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────
interface AssemblyProgressProps {
  preselectedOrderId?: string
}

export default function AssemblyProgress({ preselectedOrderId }: AssemblyProgressProps) {
  const router = useRouter()

  if (preselectedOrderId) {
    return (
      <ProgressDetail
        orderId={preselectedOrderId}
        onBack={() => router.push('/dashboard/assembly/assembly-progress')}
      />
    )
  }

  return <OrderSelector onSelect={(o) => router.push(`/dashboard/assembly/assembly-progress/${o.id}`)} />
}

// ─── Progress Detail ──────────────────────────────────────────────────────────
function ProgressDetail({ orderId, onBack }: { orderId: string; onBack: () => void }) {
  const swrKey = `/api/assembly/progress?assembly_order_id=${orderId}`
  const { data, isLoading, mutate } = useSWR(swrKey, fetcher, { refreshInterval: 30000 })

  const order: AssemblyOrder | null = data?.order ?? null
  const operations: AssemblyOperation[] = data?.operations ?? []

  // ── Inline editing ─────────────────────────────────────────────────────────
  const [editingQty, setEditingQty] = useState<Record<string, { completed_qty: number; rejected_qty: number; rework_qty: number; operation_notes: string }>>({})
  const [savingOp, setSavingOp] = useState<string | null>(null)
  const [actionMsg, setActionMsg] = useState('')
  const [showOperationManager, setShowOperationManager] = useState(false)

  function getQtyEdit(op: AssemblyOperation) {
    return editingQty[op.id] ?? {
      completed_qty:    op.completed_qty    ?? 0,
      rejected_qty:     op.rejected_qty     ?? 0,
      rework_qty:       op.rework_qty       ?? 0,
      operation_notes:  op.operation_notes  ?? '',
    }
  }
  function patchQtyEdit(op: AssemblyOperation, field: string, value: any) {
    setEditingQty(prev => ({
      ...prev,
      [op.id]: { ...getQtyEdit(op), ...prev[op.id], [field]: value },
    }))
  }

  async function saveQtyUpdate(op: AssemblyOperation) {
    const edits = editingQty[op.id]
    if (!edits) return
    setSavingOp(op.id)
    try {
      await fetch('/api/assembly/operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: op.id, ...edits }),
      })
      setEditingQty(prev => { const n = { ...prev }; delete n[op.id]; return n })
      setActionMsg('Saved!')
      mutate()
    } finally {
      setSavingOp(null)
      setTimeout(() => setActionMsg(''), 2000)
    }
  }

  // ── Derived stats ──────────────────────────────────────────────────────────
  const completed = operations.filter(o => o.status === 'Completed').length
  const inProgress = operations.filter(o => o.status === 'In Progress').length
  const notStarted = operations.filter(o => o.status === 'Pending' || o.status === 'Not Started').length
  const total = operations.length
  const overallPct = total > 0 ? Math.round((completed / total) * 100) : (order?.progress_pct ?? 0)

  const donutData = [
    { name: 'Completed', value: completed, color: '#22c55e' },
    { name: 'In Progress', value: inProgress, color: '#3b82f6' },
    { name: 'Not Started', value: notStarted, color: '#d1d5db' },
  ]

  const qtyCompleted = operations.reduce((s, o) => s + (o.completed_qty ?? 0), 0)
  const qtyRejected = operations.reduce((s, o) => s + (o.rejected_qty ?? 0), 0)
  const totalQty = order?.assembly_qty ?? 0
  const qtyPending = Math.max(0, totalQty - qtyCompleted)

  // ── Action handlers ────────────────────────────────────────────────────────
  const handleOperationAction = useCallback(async (opId: string, action: 'start' | 'complete' | 'hold') => {
    const now = new Date().toISOString()
    const updates: Partial<AssemblyOperation> = {}
    if (action === 'start')    { updates.status = 'In Progress'; updates.actual_start = now }
    if (action === 'complete') { updates.status = 'Completed';   updates.actual_end   = now }
    if (action === 'hold')     { updates.status = 'On Hold' }

    await fetch('/api/assembly/operations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: opId, ...updates }),
    })

    // Auto-advance assembly order status based on operation action
    if (action === 'start') {
      // First operation started → order moves to Assembly In Progress
      const orderStatus = order?.status ?? ''
      if (['Pending', 'Material Issued', 'Ready To Assemble', 'Components Pending'].includes(orderStatus)) {
        await fetch('/api/assembly/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assembly_order_id: orderId, action: 'start' }),
        })
      }
    } else if (action === 'complete') {
      // Check if all operations are now complete → order moves to Assembly Completed
      const allComplete = operations.every(o => o.id === opId ? true : o.status === 'Completed')
      if (allComplete) {
        await fetch('/api/assembly/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assembly_order_id: orderId, action: 'mark_complete' }),
        })
      }
    }

    mutate()
    setActionMsg(action === 'start' ? 'Operation started!' : action === 'complete' ? 'Marked as complete!' : 'Put on hold.')
    setTimeout(() => setActionMsg(''), 3000)
  }, [mutate, order, orderId, operations])

  const handleOrderAction = useCallback(async (action: string) => {
    await fetch('/api/assembly/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assembly_order_id: orderId, action }),
    })
    mutate()
  }, [orderId, mutate])

  // ── Activity feed (derived from operations) ────────────────────────────────
  const activities = operations
    .filter(o => o.actual_start || o.actual_end)
    .flatMap(o => {
      const items = []
      if (o.actual_end && o.status === 'Completed') {
        items.push({
          time: fmtTime(o.actual_end),
          text: `${o.operation_name} completed by ${o.operator_name ?? 'Team'}`,
          icon: 'done',
          ts: new Date(o.actual_end).getTime(),
        })
      } else if (o.actual_start && o.status === 'In Progress') {
        items.push({
          time: fmtTime(o.actual_start),
          text: `${o.operation_name} started by ${o.operator_name ?? 'Team'} at ${o.work_centre ?? '—'}`,
          icon: 'progress',
          ts: new Date(o.actual_start).getTime(),
        })
      }
      return items
    })
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 5)

  // ── Notes (from In Progress operation) ─────────────────────────────────────
  const currentOp = operations.find(o => o.status === 'In Progress')
  const nextOp = operations.find(o => o.status === 'Pending' || o.status === 'Not Started')

  // ── Attachments (merged from all operations) ────────────────────────────────
  const allAttachments = operations.flatMap(o =>
    (o.attachments ?? []).map((a: any) => ({ ...a, operation: o.operation_name }))
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500">Loading assembly progress...</p>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="p-6">
        <p className="text-red-500">Assembly order not found.</p>
        <Button variant="outline" size="sm" onClick={onBack} className="mt-3">Go Back</Button>
      </div>
    )
  }

  const stepActive = activeStep(order.status)

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">
      {/* ── Top Header ──────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-start justify-between gap-4">
          {/* Left: order metadata */}
          <div className="flex items-start gap-8 flex-1">
            {/* Col 1 */}
            <div className="space-y-2 min-w-[130px]">
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Assembly Order No</p>
                <button onClick={onBack} className="text-blue-600 font-bold text-sm hover:underline flex items-center gap-1 mt-0.5">
                  <ChevronLeft className="w-3 h-3" />{order.asm_number}
                </button>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Customer</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{order.customer_name ?? '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Customer Order</p>
                <p className="text-sm font-semibold text-blue-600 mt-0.5">{order.customer_order_no ?? '—'}</p>
              </div>
            </div>
            {/* Col 2 */}
            <div className="space-y-2 min-w-[180px]">
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Product / Pump Model</p>
                <p className="text-sm font-semibold text-gray-800 mt-0.5">{order.pump_model ?? order.component_name ?? '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Quantity</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{order.assembly_qty ?? 0} Nos</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">UOM</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{order.uom ?? 'Nos'}</p>
              </div>
            </div>
            {/* Col 3 */}
            <div className="space-y-2 min-w-[150px]">
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Priority</p>
                <span className={cn('inline-block text-xs font-semibold px-2.5 py-0.5 rounded mt-0.5', priorityColor(order.priority))}>
                  {order.priority ?? '—'}
                </span>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Delivery Date</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{fmtDate(order.delivery_date)}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Status</p>
                <span className={cn('inline-block text-xs font-semibold px-2.5 py-0.5 rounded border mt-0.5', orderStatusStyle(order.status))}>
                  {order.status ?? 'Pending'}
                </span>
              </div>
            </div>
            {/* Col 4 */}
            <div className="space-y-2 min-w-[150px]">
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Assigned Team</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{order.team_assigned ?? '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Team Leader</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{order.assigned_to ?? '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Work Centre</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{order.assembly_line ?? 'Assembly Area - A1'}</p>
              </div>
            </div>
            {/* Pump image */}
            <div className="ml-auto hidden lg:flex items-center justify-center w-24 h-20 rounded-lg bg-gray-50 border border-gray-100 overflow-hidden flex-shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/image-9gnys5krngkeJYXl8A6dJZDOp05ovq.png"
                alt="Pump"
                className="w-full h-full object-contain opacity-60"
              />
            </div>
          </div>
          {/* Right: action buttons */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <Button variant="outline" size="sm" className="text-xs gap-1.5 h-8">
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
            <Button variant="outline" size="sm" className="text-xs h-8">
              <MoreHorizontal className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* ── Content: Tabs + Right Panel ────────────────────────────────��─────── */}
      <div className="flex flex-1 gap-0">
        {/* Left: Tabs */}
        <div className="flex-1 min-w-0 overflow-x-hidden">
          <Tabs defaultValue="operations" className="h-full flex flex-col">
            <div className="bg-white border-b border-gray-200 px-6">
              <TabsList className="h-auto bg-transparent p-0 gap-0">
                {[
                  { value: 'operations', label: 'Operations / Progress', icon: <ListChecks className="w-3.5 h-3.5" /> },
                  { value: 'details', label: 'Operation Details', icon: <FileText className="w-3.5 h-3.5" /> },
                  { value: 'operators', label: 'Operator Assignment', icon: <Users className="w-3.5 h-3.5" /> },
                  { value: 'instructions', label: 'Work Instructions', icon: <BookOpen className="w-3.5 h-3.5" /> },
                  { value: 'time', label: 'Time Tracking', icon: <Timer className="w-3.5 h-3.5" /> },
                  { value: 'documents', label: 'Documents', icon: <FolderOpen className="w-3.5 h-3.5" /> },
                  { value: 'history', label: 'History', icon: <History className="w-3.5 h-3.5" /> },
                ].map(t => (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    className="flex items-center gap-1.5 px-4 py-3 text-xs font-medium text-gray-500 border-b-2 border-transparent rounded-none bg-transparent data-[state=active]:text-blue-600 data-[state=active]:border-blue-600 data-[state=active]:bg-transparent hover:text-gray-700 transition-colors"
                  >
                    {t.icon}{t.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            {/* ── Operations / Progress tab ──────────────────────────────────── */}
            <TabsContent value="operations" className="flex-1 m-0 overflow-y-auto">
              <div className="p-6 space-y-6">
                {/* Table */}
                <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-gray-900">Assembly Operations</h2>
                      {operations.length === 0 && <p className="text-xs text-amber-700 mt-1">No assembly operations defined. Add the assembly steps before starting work.</p>}
                    </div>
                    <Button
                      type="button"
                      variant={showOperationManager ? 'outline' : 'default'}
                      size="sm"
                      className="shrink-0"
                      onClick={() => setShowOperationManager(v => !v)}
                    >
                      {showOperationManager ? 'Back to Progress' : '+ Add / Manage Operations'}
                    </Button>
                  </div>
                  {showOperationManager ? (
                    <div className="p-4">
                      <AssemblyOperationsTab
                        operations={operations}
                        orderId={orderId}
                        asmNumber={order.asm_number}
                        onSaved={() => { mutate(); globalMutate(`/api/assembly/${orderId}`) }}
                        opStatusColor={statusColor}
                        fmt={fmt}
                      />
                    </div>
                  ) : <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-100">
                        <tr>
                          {['#', 'Operation No', 'Operation Name', 'Work Centre', 'Operator', 'Start Time', 'End Time', 'Status', 'Completed Qty', 'Rejected Qty', 'Progress', ''].map(h => (
                            <th key={h} className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {operations.length === 0 ? (
                          <tr>
                            <td colSpan={12} className="text-center py-10 text-gray-400 text-sm">
                              No operations found for this assembly order
                            </td>
                          </tr>
                        ) : operations.map((op, idx) => {
                          const pct = opProgress(op)
                          const isCompleted = op.status === 'Completed'
                          const isInProgress = op.status === 'In Progress'
                          const isPending = op.status === 'Pending' || op.status === 'Not Started'
                          return (
                            <tr key={op.id} className="hover:bg-gray-50/60 transition-colors">
                              <td className="px-3 py-3 text-gray-500 text-xs">{idx + 1}</td>
                              <td className="px-3 py-3 text-blue-600 font-semibold text-xs">{op.operation_code ?? op.seq_no * 10}</td>
                              <td className="px-3 py-3 text-gray-800 font-medium text-xs whitespace-nowrap">{op.operation_name}</td>
                              <td className="px-3 py-3 text-gray-600 text-xs">{op.work_centre ?? '—'}</td>
                              <td className="px-3 py-3">
                                {op.operator_name ? (
                                  <div className="flex items-center gap-1.5">
                                    <div className={cn('w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0', avatarColor(op.operator_name))}>
                                      {getInitials(op.operator_name)}
                                    </div>
                                    <span className="text-xs text-gray-700 whitespace-nowrap">{op.operator_name}</span>
                                  </div>
                                ) : <span className="text-gray-400 text-xs">—</span>}
                              </td>
                              {/* Start Time — shows actual_start, or the time input after started */}
                              <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">
                                {op.actual_start ? (
                                  <span className="text-green-700 font-medium">{fmtTime(op.actual_start)}</span>
                                ) : '—'}
                              </td>
                              {/* End Time */}
                              <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">
                                {op.actual_end ? (
                                  <span className="text-emerald-700 font-medium">{fmtTime(op.actual_end)}</span>
                                ) : '—'}
                              </td>
                              <td className="px-3 py-3">
                                <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded border', statusColor(op.status))}>
                                  {op.status === 'Pending' ? 'Not Started' : op.status}
                                </span>
                              </td>
                              {/* Completed Qty — inline editable */}
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    value={getQtyEdit(op).completed_qty}
                                    onChange={e => patchQtyEdit(op, 'completed_qty', Number(e.target.value))}
                                    className="w-14 px-1.5 py-1 border border-gray-300 rounded text-xs text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                  <span className="text-gray-400 text-[10px]">/ {op.planned_qty ?? order?.assembly_qty ?? 0}</span>
                                </div>
                              </td>
                              {/* Rejected Qty — inline editable */}
                              <td className="px-3 py-3">
                                <input
                                  type="number"
                                  min={0}
                                  value={getQtyEdit(op).rejected_qty}
                                  onChange={e => patchQtyEdit(op, 'rejected_qty', Number(e.target.value))}
                                  className="w-14 px-1.5 py-1 border border-gray-300 rounded text-xs text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-2 min-w-[90px]">
                                  <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                    <div
                                      className={cn('h-full rounded-full transition-all', isCompleted ? 'bg-green-500' : isInProgress ? 'bg-blue-500' : 'bg-gray-300')}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="text-[11px] text-gray-500 w-7 text-right">{pct}%</span>
                                </div>
                              </td>
                              {/* Actions — visible buttons + save for qty edits */}
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-1 flex-wrap">
                                  {isPending && (
                                    <button
                                      onClick={() => handleOperationAction(op.id, 'start')}
                                      className="flex items-center gap-1 px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap"
                                    >
                                      <Play className="w-3 h-3" /> Start
                                    </button>
                                  )}
                                  {isInProgress && (
                                    <button
                                      onClick={() => handleOperationAction(op.id, 'complete')}
                                      className="flex items-center gap-1 px-2 py-1 rounded bg-green-600 text-white text-[11px] font-semibold hover:bg-green-700 transition-colors whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="w-3 h-3" /> Done
                                    </button>
                                  )}
                                  {isInProgress && (
                                    <button
                                      onClick={() => handleOperationAction(op.id, 'hold')}
                                      className="flex items-center gap-1 px-2 py-1 rounded bg-orange-500 text-white text-[11px] font-semibold hover:bg-orange-600 transition-colors whitespace-nowrap"
                                    >
                                      <PauseCircle className="w-3 h-3" /> Hold
                                    </button>
                                  )}
                                  {/* Save qty edits */}
                                  {editingQty[op.id] && (
                                    <button
                                      onClick={() => saveQtyUpdate(op)}
                                      disabled={savingOp === op.id}
                                      className="flex items-center gap-1 px-2 py-1 rounded bg-gray-700 text-white text-[11px] font-semibold hover:bg-gray-800 transition-colors whitespace-nowrap disabled:opacity-50"
                                    >
                                      {savingOp === op.id ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCheck className="w-3 h-3" />}
                                      Save
                                    </button>
                                  )}
                                  {/* Three-dot for misc */}
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <button className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600">
                                        <MoreVertical className="w-3.5 h-3.5" />
                                      </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="text-xs">
                                      <DropdownMenuItem>
                                        <FileText className="w-3.5 h-3.5 mr-2 text-gray-500" /> View Details
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>}
                  {/* Action feedback */}
                  {actionMsg && (
                    <div className="mx-5 mt-3 px-4 py-2 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-xs text-green-700 font-medium">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> {actionMsg}
                    </div>
                  )}
                  {/* Table footer */}
                  <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/50 flex items-center justify-between">
                    <span className="text-xs text-gray-500">Showing 1 to {operations.length} of {operations.length} operations</span>
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-3 text-xs text-gray-500">
                        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block" />Completed</span>
                        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />In Progress</span>
                        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-gray-300 inline-block" />Not Started</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs h-7 gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() => mutate()}
                      >
                        <RefreshCw className="w-3 h-3" /> Refresh Progress
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Bottom row: 3 panels */}
                <div className="grid grid-cols-3 gap-5">
                  {/* Operation Progress Overview */}
                  <div className="bg-white rounded-xl border border-gray-200 p-5">
                    <h3 className="text-sm font-bold text-gray-900 mb-4">Operation Progress Overview</h3>
                    <div className="flex items-center gap-5">
                      <div className="relative w-24 h-24 flex-shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={donutData} cx="50%" cy="50%" innerRadius={28} outerRadius={42} dataKey="value" startAngle={90} endAngle={-270} strokeWidth={2}>
                              {donutData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                            </Pie>
                            <Tooltip formatter={(v: any, n: any) => [v, n]} contentStyle={{ fontSize: '11px' }} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-lg font-bold text-gray-900">{overallPct}%</span>
                        </div>
                      </div>
                      <div className="space-y-2 flex-1 text-xs">
                        {[
                          { label: 'Completed', count: completed, pct: total ? Math.round((completed / total) * 100) : 0, color: 'bg-green-500' },
                          { label: 'In Progress', count: inProgress, pct: total ? Math.round((inProgress / total) * 100) : 0, color: 'bg-blue-500' },
                          { label: 'Not Started', count: notStarted, pct: total ? Math.round((notStarted / total) * 100) : 0, color: 'bg-gray-300' },
                        ].map(r => (
                          <div key={r.label} className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-gray-600">
                              <span className={cn('w-2 h-2 rounded-full', r.color)} />{r.label}
                            </span>
                            <span className="font-semibold text-gray-800">{r.count} Operations</span>
                            <span className="text-gray-400">{r.pct}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Operation Notes */}
                  <div className="bg-white rounded-xl border border-gray-200 p-5">
                    <h3 className="text-sm font-bold text-gray-900 mb-3">Operation Notes</h3>
                    <div className="bg-gray-50 rounded-lg p-3 min-h-[80px] text-xs text-gray-700 leading-relaxed">
                      {currentOp?.operation_notes
                        ? currentOp.operation_notes
                        : nextOp
                          ? `Next operation: ${nextOp.operation_name}`
                          : completed === total && total > 0
                            ? 'All operations completed.'
                            : 'No notes for current operation.'}
                    </div>
                    {currentOp && (
                      <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-2 gap-1 text-[11px] text-gray-500">
                        <div><span className="text-gray-400">Updated By</span><p className="font-medium text-gray-700 mt-0.5">{currentOp.operator_name ?? '—'}</p></div>
                        <div><span className="text-gray-400">Updated On</span><p className="font-medium text-gray-700 mt-0.5">{currentOp.actual_start ? fmt(currentOp.actual_start) : '—'}</p></div>
                      </div>
                    )}
                  </div>

                  {/* Attachments */}
                  <div className="bg-white rounded-xl border border-gray-200 p-5">
                    <h3 className="text-sm font-bold text-gray-900 mb-3">Attachments (Operation Wise)</h3>
                    {allAttachments.length === 0 ? (
                      <p className="text-xs text-gray-400 py-4 text-center">No attachments found</p>
                    ) : (
                      <div className="space-y-2">
                        {allAttachments.slice(0, 4).map((a, i) => (
                          <div key={i} className="flex items-center justify-between py-1.5 border-b border-gray-50 last:border-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-7 h-7 rounded bg-red-50 flex items-center justify-center flex-shrink-0">
                                <FileText className="w-3.5 h-3.5 text-red-500" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-gray-800 truncate">{a.name}</p>
                                <p className="text-[10px] text-gray-400">{a.size}</p>
                              </div>
                            </div>
                            <button className="p-1 hover:bg-gray-100 rounded text-gray-400 hover:text-gray-600 flex-shrink-0">
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {allAttachments.length > 4 && (
                      <button className="mt-2 text-xs text-blue-600 hover:underline flex items-center gap-1">
                        View all attachments <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* ── Operation Details tab ──────────────────────────────────────── */}
            <TabsContent value="details" className="flex-1 m-0 overflow-y-auto">
              <div className="p-6">
                <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100">
                    <h2 className="text-sm font-bold text-gray-900">Operation Details</h2>
                  </div>
                  <div className="divide-y divide-gray-50">
                    {operations.map((op, idx) => (
                      <div key={op.id} className="px-5 py-4 grid grid-cols-5 gap-4 text-xs">
                        <div>
                          <p className="text-gray-400 text-[10px] uppercase font-medium">Operation</p>
                          <p className="font-semibold text-gray-800 mt-0.5">{idx + 1}. {op.operation_name}</p>
                          <p className="text-gray-500 text-[10px] mt-0.5">Code: {op.operation_code ?? op.seq_no * 10}</p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-[10px] uppercase font-medium">Timing</p>
                          <p className="text-gray-700 mt-0.5">Start: {fmtTime(op.actual_start)}</p>
                          <p className="text-gray-700">End: {fmtTime(op.actual_end)}</p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-[10px] uppercase font-medium">Quantities</p>
                          <p className="text-gray-700 mt-0.5">Planned: {op.planned_qty ?? 0}</p>
                          <p className="text-green-700">Completed: {op.completed_qty ?? 0}</p>
                          <p className="text-red-600">Rejected: {op.rejected_qty ?? 0}</p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-[10px] uppercase font-medium">Assignment</p>
                          <p className="text-gray-700 mt-0.5">Operator: {op.operator_name ?? '—'}</p>
                          <p className="text-gray-700">Work Centre: {op.work_centre ?? '—'}</p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-[10px] uppercase font-medium">Status</p>
                          <span className={cn('inline-block text-[11px] font-semibold px-2 py-0.5 rounded border mt-0.5', statusColor(op.status))}>
                            {op.status === 'Pending' ? 'Not Started' : op.status}
                          </span>
                          {op.remarks && <p className="text-gray-500 mt-1 text-[10px]">{op.remarks}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* ── Operator Assignment tab ────────────────────────────────────── */}
            <TabsContent value="operators" className="flex-1 m-0 overflow-y-auto">
              <div className="p-6">
                <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100">
                    <h2 className="text-sm font-bold text-gray-900">Operator Assignment</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-100">
                        <tr>
                          {['Operation', 'Work Centre', 'Assigned Operator', 'Planned Hours', 'Status'].map(h => (
                            <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {operations.map(op => (
                          <tr key={op.id} className="hover:bg-gray-50/50">
                            <td className="px-4 py-3 text-xs font-medium text-gray-800">{op.operation_name}</td>
                            <td className="px-4 py-3 text-xs text-gray-600">{op.work_centre ?? '—'}</td>
                            <td className="px-4 py-3">
                              {op.operator_name ? (
                                <div className="flex items-center gap-2">
                                  <div className={cn('w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-bold', avatarColor(op.operator_name))}>
                                    {getInitials(op.operator_name)}
                                  </div>
                                  <span className="text-xs text-gray-700">{op.operator_name}</span>
                                </div>
                              ) : <span className="text-xs text-gray-400">Unassigned</span>}
                            </td>
                            <td className="px-4 py-3 text-xs text-gray-600">—</td>
                            <td className="px-4 py-3">
                              <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded border', statusColor(op.status))}>
                                {op.status === 'Pending' ? 'Not Started' : op.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* ── Other tabs: placeholders ───────────────────────────────────── */}
            {['instructions', 'time', 'documents', 'history'].map(v => (
              <TabsContent key={v} value={v} className="flex-1 m-0 overflow-y-auto">
                <div className="p-6 flex items-center justify-center min-h-[200px]">
                  <p className="text-sm text-gray-400">
                    {v === 'instructions' ? 'Work Instructions' : v === 'time' ? 'Time Tracking' : v === 'documents' ? 'Documents' : 'History'} — coming soon
                  </p>
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </div>

        {/* ── Right Panel ──────────────────────────────────────────────────── */}
        <div className="w-72 flex-shrink-0 bg-white border-l border-gray-200 flex flex-col overflow-y-auto">
          {/* Assembly Progress donut */}
          <div className="p-5 border-b border-gray-100">
            <h3 className="text-sm font-bold text-gray-900 mb-4">Assembly Progress (This Order)</h3>
            <div className="flex items-center gap-4">
              <div className="relative w-28 h-28 flex-shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={donutData} cx="50%" cy="50%" innerRadius={34} outerRadius={52} dataKey="value" startAngle={90} endAngle={-270} strokeWidth={2}>
                      {donutData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold text-gray-900">{overallPct}%</span>
                  <span className="text-[10px] text-gray-400">In Progress</span>
                </div>
              </div>
              <div className="space-y-2 flex-1 text-[11px]">
                {[
                  { label: 'Completed', pct: total ? Math.round((completed / total) * 100) : 0, count: `${completed} (${total ? Math.round((completed / total) * 100) : 0}%)`, color: 'bg-green-500' },
                  { label: 'In Progress', pct: total ? Math.round((inProgress / total) * 100) : 0, count: `${inProgress} (${total ? Math.round((inProgress / total) * 100) : 0}%)`, color: 'bg-blue-500' },
                  { label: 'Not Started', pct: total ? Math.round((notStarted / total) * 100) : 0, count: `${notStarted} (${total ? Math.round((notStarted / total) * 100) : 0}%)`, color: 'bg-gray-300' },
                ].map(r => (
                  <div key={r.label} className="flex items-center gap-1.5">
                    <span className={cn('w-2 h-2 rounded-full flex-shrink-0', r.color)} />
                    <span className="text-gray-600 flex-1">{r.label}</span>
                    <span className="font-semibold text-gray-800">{r.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Quantity Summary */}
          <div className="p-5 border-b border-gray-100">
            <h3 className="text-sm font-bold text-gray-900 mb-3">Quantity Summary</h3>
            <div className="space-y-2.5 text-xs">
              {[
                { label: 'Total Quantity', value: `${totalQty} Nos`, color: 'text-gray-800' },
                { label: 'Completed Quantity', value: `${qtyCompleted} Nos`, color: 'text-green-700' },
                { label: 'Pending Quantity', value: `${qtyPending} Nos`, color: 'text-blue-700' },
                { label: 'Rejected Quantity', value: `${qtyRejected} Nos`, color: 'text-red-600' },
              ].map(r => (
                <div key={r.label} className="flex items-center justify-between">
                  <span className="text-gray-500">{r.label}</span>
                  <span className={cn('font-semibold', r.color)}>{r.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Real Time Activity */}
          <div className="p-5 border-b border-gray-100">
            <h3 className="text-sm font-bold text-gray-900 mb-3">Real Time Activity</h3>
            {activities.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-3">No activity yet</p>
            ) : (
              <div className="space-y-3">
                {activities.map((a, i) => (
                  <div key={i} className="flex gap-2.5">
                    <div className="flex-shrink-0 mt-0.5">
                      {a.icon === 'done'
                        ? <CheckCheck className="w-4 h-4 text-green-500" />
                        : <Activity className="w-4 h-4 text-blue-500" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-gray-500 font-medium">{a.time}</p>
                      <p className="text-xs text-gray-700 leading-relaxed">{a.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <button className="mt-3 text-xs text-blue-600 hover:underline flex items-center gap-1">
              View full activity log <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Quick Actions */}
          <div className="p-5 border-b border-gray-100">
            <h3 className="text-sm font-bold text-gray-900 mb-3">Quick Actions</h3>
            <div className="space-y-2">
              <button
                onClick={() => handleOrderAction('pause')}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 transition-colors text-xs font-medium"
              >
                <PauseCircle className="w-4 h-4" /> Pause Assembly
              </button>
              <button className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors text-xs font-medium">
                <FileText className="w-4 h-4" /> Add Operation Note
              </button>
              <button className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors text-xs font-medium">
                <AlertTriangle className="w-4 h-4" /> Report an Issue
              </button>
            </div>
          </div>

          {/* Mark Assembly Complete */}
          <div className="p-5">
            <button
              onClick={() => handleOrderAction('mark_complete')}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-semibold transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" /> Mark Assembly Complete
            </button>
          </div>
        </div>
      </div>

      {/* ── Workflow Stepper ──────────────────────────────────────────────────── */}
      <div className="bg-white border-t border-gray-200 px-6 py-3">
        <div className="flex items-center gap-0">
          {WORKFLOW_STEPS.map((s, i) => {
            const isDone = s.step < stepActive
            const isActive = s.step === stepActive
            return (
              <React.Fragment key={s.step}>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <div className={cn(
                    'w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border-2 flex-shrink-0',
                    isDone ? 'bg-green-500 border-green-500 text-white' : isActive ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-300 text-gray-400'
                  )}>
                    {isDone ? <CheckCheck className="w-2.5 h-2.5" /> : s.step}
                  </div>
                  <span className={cn('text-[11px] font-medium whitespace-nowrap',
                    isDone ? 'text-green-600' : isActive ? 'text-blue-600 font-semibold' : 'text-gray-400'
                  )}>
                    {s.label}
                  </span>
                </div>
                {i < WORKFLOW_STEPS.length - 1 && (
                  <div className={cn('flex-1 h-px mx-2 min-w-[8px]', isDone ? 'bg-green-400' : 'bg-gray-200')} />
                )}
              </React.Fragment>
            )
          })}
        </div>
      </div>
    </div>
  )
}
