'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DepartmentType } from '@/lib/types'
import { AlertCircle, CheckCircle2, Clock, X, Check, ArrowRight, Loader2, ChevronDown } from 'lucide-react'

const DEPARTMENTS: Array<{ id: DepartmentType; name: string; icon: string; color: string }> = [
  { id: 'sales',       name: 'Sales / OC',    icon: '📋', color: 'bg-blue-50 border-blue-200' },
  { id: 'finance',     name: 'Finance',        icon: '💰', color: 'bg-green-50 border-green-200' },
  { id: 'engineering', name: 'Engineering',    icon: '🔧', color: 'bg-purple-50 border-purple-200' },
  { id: 'planning',    name: 'Planning',       icon: '📅', color: 'bg-orange-50 border-orange-200' },
  { id: 'stores',      name: 'Stores',         icon: '📦', color: 'bg-red-50 border-red-200' },
  { id: 'purchase',    name: 'Purchase',       icon: '🛒', color: 'bg-indigo-50 border-indigo-200' },
  { id: 'grn',         name: 'GRN',            icon: '📍', color: 'bg-cyan-50 border-cyan-200' },
  { id: 'incoming_qc', name: 'Incoming QC',    icon: '✓',  color: 'bg-teal-50 border-teal-200' },
  { id: 'work_order',  name: 'Work Order',     icon: '📝', color: 'bg-slate-50 border-slate-200' },
  { id: 'assembly',    name: 'Assembly',       icon: '⚙️', color: 'bg-amber-50 border-amber-200' },
  { id: 'testing',     name: 'Testing',        icon: '🧪', color: 'bg-lime-50 border-lime-200' },
  { id: 'final_qc',    name: 'Final QC',       icon: '🎯', color: 'bg-pink-50 border-pink-200' },
  { id: 'dispatch',    name: 'Dispatch',       icon: '🚚', color: 'bg-yellow-50 border-yellow-200' },
  { id: 'accounts',    name: 'Accounts',       icon: '📊', color: 'bg-violet-50 border-violet-200' },
  { id: 'qms',         name: 'QMS',            icon: '📋', color: 'bg-rose-50 border-rose-200' },
]

type DeptStatus = 'completed' | 'in_progress' | 'pending' | 'blocked'

interface DeptChecklist {
  completed_count: number
  total_count: number
}

const fetcher = (url: string) => fetch(url).then(r => r.json())

function useDeptChecklist(deptId: string, orderId: string | undefined) {
  const enabled = !!orderId
  const url = enabled
    ? `/api/checklists/by-department?department=${deptId}&order_id=${orderId}`
    : null
  const { data, isLoading } = useSWR(url, fetcher, { revalidateOnFocus: false })
  return { data: data as DeptChecklist | null, isLoading }
}

// derive a status from checklist counts
function deriveStatus(completed: number, total: number): DeptStatus {
  if (total === 0) return 'pending'
  if (completed === total) return 'completed'
  if (completed > 0) return 'in_progress'
  return 'pending'
}

function StatusIcon({ status }: { status: DeptStatus }) {
  if (status === 'completed')  return <CheckCircle2 className="w-5 h-5 text-green-600" />
  if (status === 'in_progress') return <Clock className="w-5 h-5 text-blue-600" />
  if (status === 'blocked')    return <AlertCircle className="w-5 h-5 text-red-600" />
  return <Clock className="w-5 h-5 text-amber-600" />
}

function StatusBadge({ status }: { status: DeptStatus }) {
  if (status === 'completed')   return <Badge className="bg-green-100 text-green-700">Completed</Badge>
  if (status === 'in_progress') return <Badge className="bg-blue-100 text-blue-700">In progress</Badge>
  if (status === 'blocked')     return <Badge className="bg-red-100 text-red-700">Blocked</Badge>
  return <Badge className="bg-amber-100 text-amber-700">Pending</Badge>
}

// Single department row — fetches its own checklist data
function DeptRow({
  dept,
  order,
  index,
  expandedChecklist,
  onToggleChecklist,
}: {
  dept: typeof DEPARTMENTS[0]
  order: any
  index: number
  expandedChecklist: DepartmentType | null
  onToggleChecklist: (id: DepartmentType) => void
}) {
  const { data, isLoading } = useDeptChecklist(dept.id, order?.id)

  const completed  = data?.completed_count ?? 0
  const total      = data?.total_count ?? 0
  const pct        = total > 0 ? Math.round((completed / total) * 100) : 0
  const status     = isLoading ? 'pending' : deriveStatus(completed, total)
  const isExpanded = expandedChecklist === dept.id

  return (
    <tr className={`border-b border-slate-200 ${index % 2 === 0 ? 'bg-white' : 'bg-slate-50'} hover:bg-slate-100 transition-colors`}>
      <td className="px-6 py-4">
        <Link href={`/dashboard/departments/${dept.id}`}>
          <div className="flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer">
            <span className="text-xl">{dept.icon}</span>
            <span className="font-semibold text-blue-600 hover:underline">{dept.name}</span>
          </div>
        </Link>
      </td>
      {/* current task: show checklist progress summary */}
      <td className="px-6 py-4 text-sm text-slate-700">
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
        ) : total === 0 ? (
          <span className="text-slate-400 text-xs">No checklist items</span>
        ) : (
          <span className="text-xs">
            {completed} / {total} items complete
          </span>
        )}
      </td>
      <td className="px-6 py-4 text-sm font-mono text-slate-600">{order?.order_number || '—'}</td>
      <td className="px-6 py-4">
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
        ) : (
          <div className="flex items-center gap-2">
            <StatusIcon status={status} />
            <StatusBadge status={status} />
          </div>
        )}
      </td>
      <td className="px-6 py-4">
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
        ) : (
          <div className="flex items-center gap-2">
            <div className="w-full bg-slate-200 rounded-full h-2">
              <div
                className="bg-blue-500 h-2 rounded-full transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs font-semibold text-slate-700 min-w-max">
              {completed}/{total}
            </span>
          </div>
        )}
      </td>
      <td className="px-6 py-4 flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onToggleChecklist(dept.id)}
        >
          {isExpanded ? 'Hide' : 'View'} Checklist
        </Button>
        <Link href={`/dashboard/departments/${dept.id}`}>
          <Button size="sm" className="gap-1">
            <ArrowRight className="w-4 h-4" />
            Open
          </Button>
        </Link>
      </td>
    </tr>
  )
}

interface DepartmentCommandCenterProps {
  orderId?: string
}

export function DepartmentCommandCenter({ orderId }: DepartmentCommandCenterProps) {
  // Fetch real orders from the DB
  const { data: ordersData, isLoading: ordersLoading } = useSWR('/api/orders', fetcher, { revalidateOnFocus: false })
  const orders: Array<{ id: string; order_number: string; customer_name: string; status: string; customer_po_number?: string }> =
    ordersData?.orders ?? []

  const [selectedOrderId, setSelectedOrderId] = React.useState(orderId)
  const [expandedChecklist, setExpandedChecklist] = React.useState<DepartmentType | null>(null)

  // Once orders load, default-select the first one if none is set
  React.useEffect(() => {
    if (!selectedOrderId && orders.length > 0) {
      setSelectedOrderId(orders[0].id)
    }
  }, [orders, selectedOrderId])

  const order = orders.find(o => o.id === selectedOrderId) ?? orders[0]

  // expanded checklist data
  const { data: expandedData } = useSWR(
    expandedChecklist && order?.id
      ? `/api/checklists/by-department?department=${expandedChecklist}&order_id=${order.id}`
      : null,
    fetcher,
    { revalidateOnFocus: false }
  )

  function toggleChecklist(deptId: DepartmentType) {
    setExpandedChecklist(prev => prev === deptId ? null : deptId)
  }

  // aggregate stats from real data — count by status per dept row
  // We use a simple server-side count via the SWR calls in each row
  // For summary cards, we derive from what we have
  const statsUrl = order?.id ? `/api/checklists/summary?order_id=${order.id}` : null
  // Stats fallback — compute from visible departments:
  // (summary card will just show loading/placeholder if no summary endpoint)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Department Command Center</h1>
        <p className="text-slate-600 mt-2">
          Real-time department checklist progress for the selected order.
        </p>
      </div>

      {/* Order Selector */}
      <Card className="p-4">
        <label className="text-sm font-semibold text-slate-700 block mb-2">Select Order</label>
        {ordersLoading ? (
          <div className="flex items-center gap-2 text-slate-500 text-sm py-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading orders...
          </div>
        ) : orders.length === 0 ? (
          <p className="text-sm text-slate-500 py-2">No orders found. Create an order first from the Orders section.</p>
        ) : (
          <select
            value={selectedOrderId || order?.id || ''}
            onChange={(e) => { setSelectedOrderId(e.target.value); setExpandedChecklist(null) }}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white"
          >
            {orders.map(o => (
              <option key={o.id} value={o.id}>
                {o.order_number}{o.customer_name ? ` — ${o.customer_name}` : ''}{o.customer_po_number ? ` (${o.customer_po_number})` : ''} · {o.status}
              </option>
            ))}
          </select>
        )}
      </Card>

      {/* Department Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200">
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700">Department</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700">Current Task</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700">Order</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700">Status</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700">Checklist</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700">Action</th>
              </tr>
            </thead>
            <tbody>
              {DEPARTMENTS.map((dept, index) => (
                <DeptRow
                  key={dept.id}
                  dept={dept}
                  order={order}
                  index={index}
                  expandedChecklist={expandedChecklist}
                  onToggleChecklist={toggleChecklist}
                />
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Expanded Checklist Panel */}
      {expandedChecklist && expandedData && (
        <Card className="p-6 border-2 border-blue-500 bg-blue-50">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xl font-bold text-slate-900">
                {DEPARTMENTS.find(d => d.id === expandedChecklist)?.name} — Checklist
              </h3>
              <p className="text-sm text-slate-600">
                {expandedData.completed_count} of {expandedData.total_count} items completed
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setExpandedChecklist(null)}>
              <X className="w-4 h-4" />
            </Button>
          </div>

          {/* Progress bar */}
          <div className="mb-4 p-3 bg-white rounded-lg border border-blue-200">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700">Completion Progress</span>
              <span className="text-lg font-bold text-blue-600">
                {expandedData.total_count > 0
                  ? Math.round((expandedData.completed_count / expandedData.total_count) * 100)
                  : 0}%
              </span>
            </div>
            <div className="w-full bg-slate-200 rounded-full h-3 mt-2">
              <div
                className="bg-blue-500 h-3 rounded-full transition-all"
                style={{
                  width: `${expandedData.total_count > 0 ? Math.round((expandedData.completed_count / expandedData.total_count) * 100) : 0}%`
                }}
              />
            </div>
          </div>

          {/* Checklist items */}
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {(expandedData.items || [])
              .sort((a: any, b: any) => (a.sequence ?? 0) - (b.sequence ?? 0))
              .map((item: any) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3 p-3 bg-white rounded-lg border border-slate-200"
                >
                  <div className="mt-0.5">
                    {item.completed
                      ? <Check className="w-4 h-4 text-green-600" />
                      : <div className="w-4 h-4 rounded border-2 border-slate-300" />
                    }
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className={`text-sm font-medium ${item.completed ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                        {item.sequence ? `${item.sequence}. ` : ''}{item.checklist_item}
                      </p>
                      {item.is_mandatory && (
                        <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded font-semibold">Required</span>
                      )}
                    </div>
                    {item.completed && item.completed_at && (
                      <p className="text-xs text-slate-400 mt-0.5">
                        Completed {new Date(item.completed_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            {(!expandedData.items || expandedData.items.length === 0) && (
              <p className="text-sm text-slate-500 text-center py-4">No checklist items found for this order.</p>
            )}
          </div>

          <div className="mt-4">
            <Link href={`/dashboard/departments/${expandedChecklist}`}>
              <Button size="sm" className="gap-1">
                <ArrowRight className="w-4 h-4" /> Open Department Page
              </Button>
            </Link>
          </div>
        </Card>
      )}
    </div>
  )
}
