'use client'

import React, { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import useSWR, { mutate } from 'swr'
import {
  ChevronLeft, Search, Filter, RefreshCw, Printer, FileText,
  MoreHorizontal, CheckCircle2, Clock, XCircle, AlertTriangle,
  ChevronRight, MessageSquare, Download, ArrowRight,
  ClipboardList, Package, User, Calendar, Building2,
  CheckSquare, RotateCcw, Send, FileCheck, StickyNote,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
} from 'recharts'

// ── Fetcher ─────────────────────────────────────────────────────────────────
const fetcher = (url: string) => fetch(url).then(r => r.json())

// ── Helpers ──────────────────────────────────────────────────────────────────
function fmt(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
function fmtTime(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}
function fmtDateTime(d: string | null | undefined) {
  if (!d) return '—'
  const dt = new Date(d)
  return `${fmt(d)}, ${fmtTime(d)}`
}
function durationLabel(mins: number | null | undefined) {
  if (!mins) return '—'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return `${h}h ${m}m`
}
function deriveDuration(start: string | null, end: string | null): number | null {
  if (!start || !end) return null
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000)
}

function priorityBadge(p: string) {
  const map: Record<string, string> = {
    High: 'bg-red-100 text-red-700 border-red-200',
    Medium: 'bg-orange-100 text-orange-700 border-orange-200',
    Low: 'bg-green-100 text-green-700 border-green-200',
  }
  return (
    <span className={cn('px-2 py-0.5 rounded text-xs font-semibold border', map[p] ?? 'bg-gray-100 text-gray-700')}>
      {p}
    </span>
  )
}

function statusBadge(s: string) {
  const map: Record<string, string> = {
    'Assembly Completed': 'bg-green-100 text-green-700 border-green-200',
    'Completed': 'bg-green-100 text-green-700 border-green-200',
    'In Progress': 'bg-blue-100 text-blue-700 border-blue-200',
    'Pending': 'bg-slate-100 text-slate-600 border-slate-200',
    'Not Started': 'bg-slate-100 text-slate-500 border-slate-200',
    'On Hold': 'bg-yellow-100 text-yellow-700 border-yellow-200',
  }
  return (
    <span className={cn('px-2 py-0.5 rounded text-xs font-medium border', map[s] ?? 'bg-slate-100 text-slate-600 border-slate-200')}>
      {s}
    </span>
  )
}

function opStatusBadge(s: string) {
  const map: Record<string, string> = {
    Completed: 'bg-green-100 text-green-700 border-green-200',
    'In Progress': 'bg-blue-100 text-blue-700 border-blue-200',
    'Not Started': 'bg-slate-100 text-slate-500 border-slate-200',
    Pending: 'bg-slate-100 text-slate-500 border-slate-200',
    'On Hold': 'bg-yellow-100 text-yellow-700 border-yellow-200',
  }
  return (
    <span className={cn('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border', map[s] ?? 'bg-slate-100 text-slate-600')}>
      {s}
    </span>
  )
}

function OperatorAvatar({ name }: { name: string }) {
  const initials = name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
  const colors = ['bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-orange-500', 'bg-teal-500']
  const color = colors[name.charCodeAt(0) % colors.length]
  return (
    <div className={cn('w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0', color)}>
      {initials}
    </div>
  )
}

// ── Workflow stepper ─────────────────────────────────────────────────────────
const STEPS = [
  { label: 'Components Ready', step: 1 },
  { label: 'Material Issued', step: 2 },
  { label: 'Assembly In Progress', step: 3 },
  { label: 'Assembly Complete', step: 4 },
  { label: 'Send to Testing', step: 5 },
  { label: 'Final QC', step: 6 },
  { label: 'Dispatch', step: 7 },
]

function WorkflowStepper({ activeStep }: { activeStep: number }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 bg-white border-t border-slate-200 overflow-x-auto">
      {STEPS.map((s, i) => {
        const done = s.step < activeStep
        const active = s.step === activeStep
        return (
          <React.Fragment key={s.step}>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <div className={cn(
                'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border-2',
                done ? 'bg-green-500 border-green-500 text-white' :
                  active ? 'bg-blue-600 border-blue-600 text-white' :
                    'bg-white border-slate-300 text-slate-400'
              )}>
                {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.step}
              </div>
              <span className={cn('text-xs font-medium whitespace-nowrap',
                done ? 'text-green-600' : active ? 'text-blue-600 font-semibold' : 'text-slate-400'
              )}>
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={cn('flex-1 h-px mx-2 min-w-4', done ? 'bg-green-400' : 'bg-slate-200')} />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

// ── Order list picker ────────────────────────────────────────────────────────
function OrderList({ onSelect }: { onSelect: (id: string) => void }) {
  const { data, isLoading } = useSWR('/api/assembly/completion', fetcher)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  const orders = useMemo(() => {
    let list = (data?.orders ?? []) as any[]
    if (statusFilter !== 'All') list = list.filter((o: any) => o.status === statusFilter)
    if (search) {
      const q = search.toLowerCase()
      list = list.filter((o: any) =>
        (o.asm_number ?? '').toLowerCase().includes(q) ||
        (o.customer_name ?? '').toLowerCase().includes(q) ||
        (o.pump_model ?? '').toLowerCase().includes(q)
      )
    }
    return list
  }, [data, search, statusFilter])

  const statuses = ['All', 'Assembly Completed', 'In Progress', 'Pending', 'On Hold']

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800">Assembly Completion</h1>
        <p className="text-sm text-slate-500 mt-1">Select an assembly order to view its completion details</p>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search orders, customers..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex gap-1.5">
          {statuses.map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                statusFilter === s
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              {['Assembly Order No', 'Customer', 'Product / Pump Model', 'Priority', 'Status', 'Completed By', 'Completed On', 'Action'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-400">Loading orders…</td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-400">No assembly orders found</td></tr>
            ) : orders.map((o: any) => (
              <tr key={o.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => onSelect(o.id)}>
                <td className="px-4 py-3">
                  <span className="text-blue-600 font-semibold hover:underline">{o.asm_number}</span>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-800">{o.customer_name ?? '—'}</div>
                  <div className="text-xs text-slate-500">{o.customer_order_no ?? ''}</div>
                </td>
                <td className="px-4 py-3 text-slate-700">{o.pump_model ?? o.component_name ?? '—'}</td>
                <td className="px-4 py-3">{priorityBadge(o.priority ?? 'Medium')}</td>
                <td className="px-4 py-3">{statusBadge(o.status ?? 'Pending')}</td>
                <td className="px-4 py-3 text-slate-600">{o.completed_by ?? '—'}</td>
                <td className="px-4 py-3 text-slate-600">{o.completed_at ? fmtDateTime(o.completed_at) : '—'}</td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" onClick={e => { e.stopPropagation(); onSelect(o.id) }}>
                    View
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Detail view ──────────────────────────────────────────────────────────────
function CompletionDetail({ orderId, onBack }: { orderId: string; onBack: () => void }) {
  const { data, isLoading, mutate: revalidate } = useSWR(
    `/api/assembly/completion?assembly_order_id=${orderId}`, fetcher
  )
  const [activeTab, setActiveTab] = useState('summary')
  const [sending, setSending] = useState(false)

  const order = data?.order as any
  const operations = (data?.operations ?? []) as any[]
  const materials = (data?.materials ?? []) as any[]

  const completedOps = operations.filter(o => o.status === 'Completed').length
  const inProgressOps = operations.filter(o => o.status === 'In Progress').length
  const pendingOps = operations.filter(o => !['Completed', 'In Progress'].includes(o.status)).length
  const notStartedOps = operations.filter(o => o.status === 'Not Started' || o.status === 'Pending').length

  const totalOps = operations.length
  const completedPct = totalOps > 0 ? Math.round((completedOps / totalOps) * 100) : 0

  const donutData = [
    { name: 'Completed', value: completedOps, color: '#22c55e' },
    { name: 'In Progress', value: inProgressOps, color: '#3b82f6' },
    { name: 'Pending', value: pendingOps, color: '#f59e0b' },
    { name: 'Not Started', value: notStartedOps, color: '#cbd5e1' },
  ].filter(d => d.value > 0)

  const duration = order?.total_duration_minutes
    ?? deriveDuration(order?.actual_start_date, order?.completed_at ?? order?.actual_end_date)

  const handleSendToTesting = async () => {
    setSending(true)
    try {
      const res = await fetch('/api/assembly/completion', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assembly_order_id: order.id,
          action: 'send_to_testing',
          completed_by: order.completed_by ?? order.assigned_to ?? null,
          good_qty: order.good_qty ?? order.completed_qty ?? 0,
          rejected_qty: order.rejected_qty ?? 0,
          rework_qty: order.rework_qty ?? 0,
        }),
      })
      if (res.ok) {
        await revalidate()
      }
    } finally {
      setSending(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <RefreshCw className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-500">
        Order not found.
        <button onClick={onBack} className="ml-2 text-blue-600 underline">Go back</button>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top action bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-slate-200 bg-white">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to Completion List
        </button>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5">
            <Printer className="w-4 h-4" /> Print
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className="gap-1.5">
                <FileText className="w-4 h-4" /> Documents
                <ChevronRight className="w-3 h-3 rotate-90" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>Completion Certificate</DropdownMenuItem>
              <DropdownMenuItem>Test Report</DropdownMenuItem>
              <DropdownMenuItem>Assembly Drawings</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" variant="outline">
            <MoreHorizontal className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* ── Main content ── */}
        <div className="flex-1 overflow-y-auto">
          {/* Order header */}
          <div className="bg-white border-b border-slate-200 px-6 py-5">
            <div className="grid grid-cols-4 gap-6">
              {/* Col 1 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500 font-medium">Assembly Order No</p>
                  <p className="text-blue-600 font-bold text-base">{order.asm_number}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-medium">Customer</p>
                  <p className="text-slate-800 font-medium">{order.customer_name ?? '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-medium">Customer Order</p>
                  <p className="text-blue-600 font-semibold">{order.customer_order_no ?? '—'}</p>
                </div>
              </div>
              {/* Col 2 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500 font-medium">Product / Pump Model</p>
                  <p className="text-slate-800 font-semibold">{order.pump_model ?? order.component_name ?? '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-medium">Quantity</p>
                  <p className="text-slate-700">{order.assembly_qty ?? '—'} Nos</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-medium">UOM</p>
                  <p className="text-slate-700">{order.uom ?? 'Nos'}</p>
                </div>
              </div>
              {/* Col 3 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500 font-medium">Priority</p>
                  {priorityBadge(order.priority ?? 'Medium')}
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-medium">Delivery Date</p>
                  <p className="text-slate-700">{fmt(order.delivery_date)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-medium">Status</p>
                  {statusBadge(order.status ?? 'Pending')}
                </div>
              </div>
              {/* Col 4 */}
              <div className="flex items-start justify-between">
                <div className="space-y-3">
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Assigned Team</p>
                    <p className="text-slate-700">{order.team_assigned ?? 'Team A'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Team Leader</p>
                    <p className="text-slate-700">{order.team_leader ?? order.assigned_to ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Work Centre</p>
                    <p className="text-slate-700">{order.work_centre ?? order.assembly_line ?? '—'}</p>
                  </div>
                </div>
                {/* Pump image placeholder */}
                <div className="w-24 h-20 bg-slate-100 rounded-lg overflow-hidden flex items-center justify-center border border-slate-200 flex-shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/image-QnuH7R0BVRSOZ6RJmtWcv6LPgwgpPL.png"
                    alt="Assembly pump"
                    className="w-full h-full object-contain p-1 opacity-60"
                    crossOrigin="anonymous"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="px-6 border-b border-slate-200 bg-white">
            <nav className="flex gap-0 overflow-x-auto">
              {[
                { id: 'summary', label: 'Completion Summary', icon: CheckSquare },
                { id: 'material', label: 'Material Consumption', icon: Package },
                { id: 'output', label: 'Assembly Output', icon: ClipboardList },
                { id: 'quality', label: 'Quality Checklist', icon: FileCheck },
                { id: 'documents', label: 'Documents', icon: FileText },
                { id: 'history', label: 'History', icon: Clock },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                    activeTab === tab.id
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  )}
                >
                  <tab.icon className="w-4 h-4" />
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          {/* Tab content */}
          <div className="p-6 space-y-6">
            {activeTab === 'summary' && (
              <>
                {/* Completion Details */}
                <div>
                  <h2 className="text-sm font-semibold text-slate-700 mb-4">Completion Details</h2>
                  <div className="grid grid-cols-6 gap-4">
                    {[
                      { label: 'Assembly Started', icon: Calendar, value: fmtDateTime(order.actual_start_date), sub: '', color: 'text-blue-600', bg: 'bg-blue-50' },
                      { label: 'Assembly Completed', icon: CheckCircle2, value: fmtDateTime(order.completed_at ?? order.actual_end_date), sub: '', color: 'text-green-600', bg: 'bg-green-50' },
                      { label: 'Total Duration', icon: Clock, value: durationLabel(duration), sub: '', color: 'text-purple-600', bg: 'bg-purple-50' },
                      { label: 'Total Output', icon: Package, value: `${order.completed_qty ?? 0} Nos`, sub: '', color: 'text-blue-600', bg: 'bg-blue-50' },
                      { label: 'Rejected', icon: XCircle, value: `${order.rejected_qty ?? 0} Nos`, sub: '', color: 'text-red-500', bg: 'bg-red-50' },
                      { label: 'Rework', icon: RotateCcw, value: `${order.rework_qty ?? 0} Nos`, sub: '', color: 'text-orange-500', bg: 'bg-orange-50' },
                    ].map(card => (
                      <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-4">
                        <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center mb-3', card.bg)}>
                          <card.icon className={cn('w-4 h-4', card.color)} />
                        </div>
                        <p className="text-xs text-slate-500 font-medium">{card.label}</p>
                        <p className={cn('text-sm font-bold mt-0.5', card.color)}>{card.value}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Completion Remarks */}
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-700 mb-4">Completion Remarks</h3>
                  <div className="grid grid-cols-3 gap-6">
                    <div className="col-span-1">
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {order.completion_remarks || 'All assembly operations completed as per routing and work instructions. All components assembled and checked. Ready for testing.'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1">Completed By</p>
                      <p className="text-sm font-semibold text-slate-800">{order.completed_by ?? order.assigned_to ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1">Completed On</p>
                      <p className="text-sm font-semibold text-slate-800">
                        {order.completed_at ? fmtDateTime(order.completed_at) : '—'}
                      </p>
                      {/* Signature placeholder */}
                      <div className="mt-3 w-24 h-10 border-b-2 border-slate-300 flex items-end justify-center">
                        <span className="text-xs text-slate-400 italic font-serif pb-0.5">
                          {order.completed_by ? order.completed_by.split(' ')[0] : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Operation Completion Log */}
                <div>
                  <h2 className="text-sm font-semibold text-slate-700 mb-4">Operation Completion Log</h2>
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          {['#', 'Operation No', 'Operation Name', 'Work Centre', 'Operator', 'Start Time', 'End Time', 'Status', 'Completed Qty', 'Remarks', ''].map(h => (
                            <th key={h} className="px-3 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {operations.length === 0 ? (
                          <tr>
                            <td colSpan={11} className="px-4 py-8 text-center text-slate-400 text-sm">
                              No operations found for this order
                            </td>
                          </tr>
                        ) : operations.map((op: any, idx: number) => (
                          <tr key={op.id} className="hover:bg-slate-50">
                            <td className="px-3 py-3 text-slate-500">{idx + 1}</td>
                            <td className="px-3 py-3 font-medium text-slate-700">{op.operation_code ?? op.seq_no * 10}</td>
                            <td className="px-3 py-3 text-slate-800 font-medium">{op.operation_name}</td>
                            <td className="px-3 py-3 text-slate-600">{op.work_centre ?? '—'}</td>
                            <td className="px-3 py-3">
                              {op.operator_name ? (
                                <div className="flex items-center gap-2">
                                  <OperatorAvatar name={op.operator_name} />
                                  <span className="text-slate-700">{op.operator_name}</span>
                                </div>
                              ) : <span className="text-slate-400">—</span>}
                            </td>
                            <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                              {op.actual_start ? `${fmt(op.actual_start)} ${fmtTime(op.actual_start)}` : '—'}
                            </td>
                            <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                              {op.actual_end ? `${fmt(op.actual_end)} ${fmtTime(op.actual_end)}` : '—'}
                            </td>
                            <td className="px-3 py-3">{opStatusBadge(op.status)}</td>
                            <td className="px-3 py-3 text-slate-700 font-medium">
                              {op.completed_qty ?? 0} / {op.planned_qty ?? 0}
                            </td>
                            <td className="px-3 py-3 text-slate-600">{op.remarks ?? 'OK'}</td>
                            <td className="px-3 py-3">
                              <button className="text-slate-400 hover:text-slate-600">
                                <MessageSquare className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-3">
                    <Button variant="outline" size="sm" className="gap-2 text-slate-600">
                      <ClipboardList className="w-4 h-4" />
                      View Work Instructions
                    </Button>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'material' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-4">Material Consumption</h2>
                {materials.length === 0 ? (
                  <p className="text-sm text-slate-400">No material issue records found for this order.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        {['#', 'Component', 'Required Qty', 'Issued Qty', 'Returned Qty', 'Consumed Qty', 'UOM', 'Status'].map(h => (
                          <th key={h} className="px-3 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {materials.map((m: any, i: number) => (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-slate-500">{i + 1}</td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">{m.component_name ?? m.component_code ?? '—'}</td>
                          <td className="px-3 py-2.5 text-slate-600">{m.required_qty ?? '—'}</td>
                          <td className="px-3 py-2.5 text-slate-600">{m.issued_qty ?? m.quantity_issued ?? '—'}</td>
                          <td className="px-3 py-2.5 text-slate-600">{m.returned_qty ?? 0}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-800">
                            {((m.issued_qty ?? m.quantity_issued ?? 0) - (m.returned_qty ?? 0))}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{m.uom ?? 'Nos'}</td>
                          <td className="px-3 py-2.5">{statusBadge(m.issue_status ?? m.status ?? 'Issued')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {activeTab === 'output' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-4">Assembly Output</h2>
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-3">
                    {[
                      { label: 'Target Quantity', value: `${order.assembly_qty ?? 0} Nos`, color: 'text-slate-800' },
                      { label: 'Completed Quantity', value: `${order.completed_qty ?? 0} Nos`, color: 'text-slate-800' },
                      { label: 'Good Quantity', value: `${order.good_qty ?? order.completed_qty ?? 0} Nos`, color: 'text-green-600' },
                      { label: 'Rejected Quantity', value: `${order.rejected_qty ?? 0} Nos`, color: 'text-red-500' },
                      { label: 'Rework Quantity', value: `${order.rework_qty ?? 0} Nos`, color: 'text-orange-500' },
                    ].map(row => (
                      <div key={row.label} className="flex justify-between items-center py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-500">{row.label}</span>
                        <span className={cn('text-sm font-semibold', row.color)}>{row.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'quality' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-4">Quality Checklist</h2>
                <p className="text-sm text-slate-400">Quality checklist records will appear here once recorded.</p>
              </div>
            )}

            {activeTab === 'documents' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-4">Documents</h2>
                <div className="space-y-2">
                  {['Assembly Drawing SP-50.pdf', 'Torque Specification Sheet.pdf', 'Motor Datasheet.pdf', 'Seal Installation Guide.pdf'].map(doc => (
                    <div key={doc} className="flex items-center justify-between p-3 border border-slate-200 rounded-lg hover:bg-slate-50">
                      <div className="flex items-center gap-3">
                        <FileText className="w-5 h-5 text-red-500" />
                        <span className="text-sm text-slate-700">{doc}</span>
                      </div>
                      <button className="text-slate-400 hover:text-slate-700">
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'history' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-4">History</h2>
                <p className="text-sm text-slate-400">Activity history will appear here.</p>
              </div>
            )}
          </div>
        </div>

        {/* ── Right panel ── */}
        <div className="w-72 flex-shrink-0 border-l border-slate-200 bg-white overflow-y-auto">
          <div className="p-5 space-y-6">
            {/* Completion Summary donut */}
            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-4">Completion Summary</h3>
              <div className="relative h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData.length > 0 ? donutData : [{ name: 'No Data', value: 1, color: '#e2e8f0' }]}
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={62}
                      dataKey="value"
                      strokeWidth={2}
                    >
                      {(donutData.length > 0 ? donutData : [{ color: '#e2e8f0' }]).map((entry: any, i: number) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: any, n: any) => [`${v} ops`, n]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold text-slate-800">{completedPct}%</span>
                  <span className="text-xs text-slate-500">Completed</span>
                </div>
              </div>
              <div className="space-y-1.5 mt-1">
                {[
                  { label: 'Completed', count: completedOps, color: '#22c55e' },
                  { label: 'In Progress', count: inProgressOps, color: '#3b82f6' },
                  { label: 'Pending', count: pendingOps, color: '#f59e0b' },
                  { label: 'Not Started', count: notStartedOps, color: '#cbd5e1' },
                ].map(row => (
                  <div key={row.label} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                      <span className="text-slate-600">{row.label}</span>
                    </div>
                    <span className="font-semibold text-slate-800">{row.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100" />

            {/* Output Summary */}
            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-3">Output Summary</h3>
              <div className="space-y-2">
                {[
                  { label: 'Target Quantity', value: `${order.assembly_qty ?? 0} Nos`, color: 'text-slate-800' },
                  { label: 'Completed Quantity', value: `${order.completed_qty ?? 0} Nos`, color: 'text-slate-800' },
                  { label: 'Good Quantity', value: `${order.good_qty ?? order.completed_qty ?? 0} Nos`, color: 'text-green-600' },
                  { label: 'Rejected Quantity', value: `${order.rejected_qty ?? 0} Nos`, color: 'text-red-500' },
                  { label: 'Rework Quantity', value: `${order.rework_qty ?? 0} Nos`, color: 'text-orange-500' },
                ].map(row => (
                  <div key={row.label} className="flex justify-between items-center">
                    <span className="text-xs text-slate-500">{row.label}</span>
                    <span className={cn('text-xs font-semibold', row.color)}>{row.value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100" />

            {/* Next Step */}
            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-3">Next Step</h3>
              <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-3">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs text-green-700 font-medium">Assembly completed successfully.</p>
                    <p className="text-xs text-green-600 mt-0.5">Click the button below to send the assembled product to testing.</p>
                  </div>
                </div>
              </div>
              <button
                onClick={handleSendToTesting}
                disabled={sending}
                className="w-full flex items-center justify-between bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-3 rounded-lg transition-colors disabled:opacity-60"
              >
                <span>{sending ? 'Sending…' : 'Send to Testing'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="border-t border-slate-100" />

            {/* Quick Actions */}
            {/* <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-3">Quick Actions</h3>
              <div className="space-y-2">
                {[
                  { label: 'Print Completion Report', icon: Printer },
                  { label: 'Download Certificates', icon: Download },
                  { label: 'Add Note', icon: StickyNote },
                ].map(action => (
                  <button
                    key={action.label}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors text-left"
                  >
                    <action.icon className="w-4 h-4 text-blue-500 flex-shrink-0" />
                    {action.label}
                  </button>
                ))}
              </div>
            </div */}
          </div>
        </div>
      </div>

      {/* Workflow Stepper */}
      <WorkflowStepper activeStep={4} />
    </div>
  )
}

// ── Root export ───────────────────────────────────────────────────────────────
interface AssemblyCompletionProps {
  preselectedOrderId?: string
}

export default function AssemblyCompletion({ preselectedOrderId }: AssemblyCompletionProps) {
  const router = useRouter()

  if (preselectedOrderId) {
    return (
      <div className="flex flex-col h-full">
        <CompletionDetail
          orderId={preselectedOrderId}
          onBack={() => router.push('/dashboard/assembly/assembly-completion')}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <OrderList onSelect={(id) => router.push(`/dashboard/assembly/assembly-completion/${id}`)} />
    </div>
  )
}
