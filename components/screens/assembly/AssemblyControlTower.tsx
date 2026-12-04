'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { useRouter } from 'next/navigation'
import {
  ClipboardList,
  CheckCircle2,
  Package,
  Settings2,
  FlaskConical,
  Truck,
  AlertTriangle,
  Plus,
  ArrowRight,
  ChevronLeft,
  ChevronRight as ChevronRightIcon,
  MoreVertical,
  Play,
  Eye,
  RefreshCw,
  Filter,
  Calendar,
  ArrowUpDown,
  FileText,
  RotateCcw,
  BookOpen,
  AlertCircle,
  Info,
} from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

// ─── Fetcher ──────────────────────────────────────────────────────────────────
const fetcher = (url: string) => fetch(url).then(r => r.json())

// ─── Types ───────────────────────────────────────────────────────────────────
interface AssemblyOrder {
  id: string
  asm_number: string
  customer_name: string
  customer_order_no: string
  pump_model?: string
  component_name?: string
  priority?: string
  delivery_date?: string
  planned_end_date?: string
  component_readiness?: number
  status: string
  team_assigned?: string
  progress_pct?: number
  co_value_lakhs?: number
  last_activity?: string
  last_activity_at?: string
  created_at: string
  is_delayed?: boolean
}

interface KPIs {
  total: number
  pending: number
  ready_to_assemble: number
  waiting_components: number
  in_progress: number
  testing_pending: number
  ready_for_dispatch: number
  completed: number
  delayed: number
  co_pending: string
  co_ready_to_assemble: string
  co_waiting_components: string
  co_in_progress: string
  co_testing_pending: string
  co_ready_for_dispatch: string
  co_delayed: string
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string; dot: string }> = {
  'Pending':             { label: 'Pending',             bg: 'bg-gray-100',   text: 'text-gray-700',   dot: '#9CA3AF' },
  'Ready To Assemble':   { label: 'Ready To Assemble',   bg: 'bg-green-100',  text: 'text-green-700',  dot: '#22C55E' },
  'Waiting Components':  { label: 'Waiting Components',  bg: 'bg-orange-100', text: 'text-orange-700', dot: '#F97316' },
  'In Progress':         { label: 'In Progress',         bg: 'bg-blue-100',   text: 'text-blue-700',   dot: '#3B82F6' },
  'Testing Pending':     { label: 'Testing Pending',     bg: 'bg-purple-100', text: 'text-purple-700', dot: '#A855F7' },
  'QC Pending':          { label: 'Testing Pending',     bg: 'bg-purple-100', text: 'text-purple-700', dot: '#A855F7' },
  'Ready For Dispatch':  { label: 'Ready For Dispatch',  bg: 'bg-teal-100',   text: 'text-teal-700',   dot: '#14B8A6' },
  'Completed':           { label: 'Completed',           bg: 'bg-slate-100',  text: 'text-slate-600',  dot: '#64748B' },
  'On Hold':             { label: 'On Hold',             bg: 'bg-yellow-100', text: 'text-yellow-700', dot: '#EAB308' },
}

const PRIORITY_CONFIG: Record<string, { bg: string; text: string }> = {
  'High':   { bg: 'bg-red-100',    text: 'text-red-700'    },
  'Medium': { bg: 'bg-orange-100', text: 'text-orange-700' },
  'Low':    { bg: 'bg-green-100',  text: 'text-green-700'  },
}

function formatDate(d?: string) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return d }
}

function formatTime(d?: string) {
  if (!d) return ''
  try {
    return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
  } catch { return '' }
}

function isOverdue(dateStr?: string, status?: string) {
  if (!dateStr) return false
  if (status && ['Completed', 'Ready For Dispatch'].includes(status)) return false
  return new Date(dateStr) < new Date()
}

// ─── KPI Card ────────────────────────────────────────────────────────────────
interface KpiCardProps {
  label: string
  count: number
  coValue?: string
  icon: React.ReactNode
  iconBg: string
  coColor?: string
  active?: boolean
  onClick?: () => void
}

function KpiCard({ label, count, coValue, icon, iconBg, coColor = 'text-blue-600', active, onClick }: KpiCardProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'bg-white rounded-lg border p-4 text-left transition-all hover:shadow-md flex-1 min-w-0',
        active ? 'border-blue-400 shadow-md ring-1 ring-blue-300' : 'border-gray-200'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-gray-500 font-medium leading-tight truncate">{label}</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{count}</p>
        </div>
        <div className={cn('w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0', iconBg)}>
          {icon}
        </div>
      </div>
      {coValue !== undefined && (
        <p className={cn('text-xs font-semibold mt-2', coColor)}>
          CO Value: ₹ {coValue} L
        </p>
      )}
    </button>
  )
}

// ─── Status Badge ─────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, bg: 'bg-gray-100', text: 'text-gray-600', dot: '#9CA3AF' }
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap', cfg.bg, cfg.text)}>
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: cfg.dot }} />
      {cfg.label}
    </span>
  )
}

// ─── Priority Badge ───────────────────────────────────────────────────────────
function PriorityBadge({ priority }: { priority?: string }) {
  if (!priority) return <span className="text-gray-400 text-xs">—</span>
  const cfg = PRIORITY_CONFIG[priority] ?? { bg: 'bg-gray-100', text: 'text-gray-700' }
  return (
    <span className={cn('inline-flex px-2 py-0.5 rounded text-xs font-bold', cfg.bg, cfg.text)}>
      {priority}
    </span>
  )
}

// ─── Progress Bar ─────────────────────────────────────────────────────────────
function ProgressBar({ pct = 0, color = 'bg-blue-500' }: { pct?: number; color?: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="flex-1 bg-gray-200 rounded-full h-1.5 min-w-[60px]">
        <div
          className={cn('h-1.5 rounded-full transition-all', color)}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
      <span className="text-xs text-gray-500 w-7 text-right flex-shrink-0">{pct}%</span>
    </div>
  )
}

// ─── Component Readiness Bar ──────────────────────────────────────────────────
function ReadinessBar({ pct = 0 }: { pct?: number }) {
  const color = pct >= 100 ? 'bg-green-500' : pct >= 70 ? 'bg-blue-500' : pct >= 40 ? 'bg-orange-400' : 'bg-red-400'
  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="flex-1 bg-gray-200 rounded-full h-1.5 min-w-[60px]">
        <div className={cn('h-1.5 rounded-full transition-all', color)} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className="text-xs text-gray-600 w-8 text-right flex-shrink-0 font-medium">{pct}%</span>
    </div>
  )
}

// ─── Donut Chart Legend ───────────────────────────────────────────────────────
const DONUT_COLORS = ['#22C55E', '#3B82F6', '#F97316', '#A855F7', '#14B8A6', '#64748B']

// ─── Main Component ───────────────────────────────────────────────────────────
export function AssemblyControlTower() {
  const router = useRouter()
  const [page, setPage] = useState(1)
  const [pageSize] = useState(10)
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [dateLabel, setDateLabel] = useState('02 Jun 2026')

  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
    ...(statusFilter !== 'All' ? { status: statusFilter } : {}),
    ...(search ? { search } : {}),
  })

  const { data, error, isLoading, mutate } = useSWR(`/api/assembly?${params}`, fetcher, {
    refreshInterval: 30000,
  })

  const assemblies: AssemblyOrder[] = data?.assemblies ?? []
  const total: number = data?.total ?? 0
  const kpis: KPIs = data?.kpis ?? {
    total: 0, pending: 0, ready_to_assemble: 0, waiting_components: 0,
    in_progress: 0, testing_pending: 0, ready_for_dispatch: 0,
    completed: 0, delayed: 0,
    co_pending: '0.00', co_ready_to_assemble: '0.00', co_waiting_components: '0.00',
    co_in_progress: '0.00', co_testing_pending: '0.00', co_ready_for_dispatch: '0.00',
    co_delayed: '0.00',
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  // Donut chart data
  const donutData = [
    { name: 'Ready To Assemble', value: kpis.ready_to_assemble },
    { name: 'In Progress',       value: kpis.in_progress },
    { name: 'Waiting Components',value: kpis.waiting_components },
    { name: 'Testing Pending',   value: kpis.testing_pending },
    { name: 'Ready For Dispatch',value: kpis.ready_for_dispatch },
    { name: 'Completed This Month', value: kpis.completed },
  ].filter(d => d.value > 0)

  // Upcoming deliveries (next 7 days) — derived from assemblies if delivery_date available
  const upcomingDeliveries = assemblies
    .filter(a => {
      const d = a.delivery_date || a.planned_end_date
      if (!d) return false
      const days = (new Date(d).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
      return days >= 0 && days <= 7
    })
    .slice(0, 4)

  // Recent activities — from last_activity fields
  const recentActivities = assemblies
    .filter(a => a.last_activity && a.last_activity_at)
    .sort((a, b) => new Date(b.last_activity_at!).getTime() - new Date(a.last_activity_at!).getTime())
    .slice(0, 5)

  function handleSearch() {
    setSearch(searchInput)
    setPage(1)
  }

  function handleStatusFilter(s: string) {
    setStatusFilter(s)
    setPage(1)
  }

  function getActionLabel(status: string) {
    if (status === 'Pending' || status === 'Ready To Assemble') return 'Start Assembly'
    if (status === 'In Progress') return 'Continue'
    return 'View'
  }

  function getProgressColor(pct: number) {
    if (pct >= 75) return 'bg-blue-500'
    if (pct >= 40) return 'bg-orange-400'
    return 'bg-red-400'
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ── Top Bar ── */}
      <div className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <Settings2 className="w-4 h-4 text-blue-600" />
          <span>Assembly Control Tower</span>
        </div>
        <div className="flex items-center gap-3">
          {/* <div className="flex items-center gap-1.5 border border-gray-300 rounded-md px-3 py-1.5 text-sm text-gray-700 bg-white">
            <Calendar className="w-4 h-4 text-gray-500" />
            <span>{dateLabel}</span>
            <svg className="w-3 h-3 text-gray-400 ml-1" viewBox="0 0 12 12" fill="none">
              <path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div> */}
          {/* <Button variant="outline" size="sm" className="flex items-center gap-1.5 text-sm">
            <Filter className="w-3.5 h-3.5" />
            Filters
          </Button> */}
          <Button variant="ghost" size="sm" onClick={() => mutate()} className="text-gray-500">
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="px-6 py-5 space-y-5">

        {/* ── KPI Cards ── */}
        <div className="flex gap-3 overflow-x-auto pb-1">
          <KpiCard
            label="Assembly Orders Pending"
            count={kpis.pending}
            coValue={kpis.co_pending}
            icon={<ClipboardList className="w-5 h-5 text-blue-600" />}
            iconBg="bg-blue-100"
            coColor="text-blue-600"
            active={statusFilter === 'Pending'}
            onClick={() => handleStatusFilter(statusFilter === 'Pending' ? 'All' : 'Pending')}
          />
          <KpiCard
            label="Ready To Assemble"
            count={kpis.ready_to_assemble}
            coValue={kpis.co_ready_to_assemble}
            icon={<CheckCircle2 className="w-5 h-5 text-green-600" />}
            iconBg="bg-green-100"
            coColor="text-green-600"
            active={statusFilter === 'Ready To Assemble'}
            onClick={() => handleStatusFilter(statusFilter === 'Ready To Assemble' ? 'All' : 'Ready To Assemble')}
          />
          <KpiCard
            label="Waiting For Components"
            count={kpis.waiting_components}
            coValue={kpis.co_waiting_components}
            icon={<Package className="w-5 h-5 text-orange-500" />}
            iconBg="bg-orange-100"
            coColor="text-orange-600"
            active={statusFilter === 'Waiting Components'}
            onClick={() => handleStatusFilter(statusFilter === 'Waiting Components' ? 'All' : 'Waiting Components')}
          />
          <KpiCard
            label="Assembly In Progress"
            count={kpis.in_progress}
            coValue={kpis.co_in_progress}
            icon={<Settings2 className="w-5 h-5 text-blue-600" />}
            iconBg="bg-blue-100"
            coColor="text-blue-600"
            active={statusFilter === 'In Progress'}
            onClick={() => handleStatusFilter(statusFilter === 'In Progress' ? 'All' : 'In Progress')}
          />
          <KpiCard
            label="Testing Pending"
            count={kpis.testing_pending}
            coValue={kpis.co_testing_pending}
            icon={<FlaskConical className="w-5 h-5 text-purple-600" />}
            iconBg="bg-purple-100"
            coColor="text-purple-600"
            active={statusFilter === 'Testing Pending'}
            onClick={() => handleStatusFilter(statusFilter === 'Testing Pending' ? 'All' : 'Testing Pending')}
          />
          <KpiCard
            label="Ready For Dispatch"
            count={kpis.ready_for_dispatch}
            coValue={kpis.co_ready_for_dispatch}
            icon={<Truck className="w-5 h-5 text-teal-600" />}
            iconBg="bg-teal-100"
            coColor="text-teal-600"
            active={statusFilter === 'Ready For Dispatch'}
            onClick={() => handleStatusFilter(statusFilter === 'Ready For Dispatch' ? 'All' : 'Ready For Dispatch')}
          />
          <KpiCard
            label="Delayed Orders"
            count={kpis.delayed}
            coValue={kpis.co_delayed}
            icon={<AlertTriangle className="w-5 h-5 text-red-500" />}
            iconBg="bg-red-100"
            coColor="text-red-600"
          />
        </div>

        {/* ── Middle Section: Table + Quick Actions ── */}
        <div className="flex gap-5 items-start">

          {/* ── Assembly Order Queue ── */}
          <div className="flex-1 min-w-0 bg-white rounded-lg border border-gray-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-800">Assembly Order Queue</h2>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search orders..."
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleSearch() }}
                  className="text-xs border border-gray-200 rounded-md px-3 py-1.5 w-44 outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-300"
                />
                <Button size="sm" variant="outline" onClick={handleSearch} className="text-xs h-7 px-2">
                  Search
                </Button>
                {statusFilter !== 'All' && (
                  <button
                    onClick={() => handleStatusFilter('All')}
                    className="text-xs text-blue-600 hover:text-blue-800 underline"
                  >
                    Clear filter
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">
                      <div className="flex items-center gap-1">Assembly Order No <ArrowUpDown className="w-3 h-3" /></div>
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Customer</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Customer Order</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Product / Pump Model</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Priority</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Delivery Date</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Component Readiness</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Assembly Status</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Assigned Team</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Progress</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {isLoading && (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-gray-400">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2" />
                        Loading assembly orders...
                      </td>
                    </tr>
                  )}
                  {error && (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-red-500">
                        Failed to load assembly orders. Please refresh.
                      </td>
                    </tr>
                  )}
                  {!isLoading && !error && assemblies.length === 0 && (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-gray-400">
                        No assembly orders found.
                      </td>
                    </tr>
                  )}
                  {assemblies.map((order) => {
                    const dueDate = order.delivery_date || order.planned_end_date
                    const overdue = isOverdue(dueDate, order.status)
                    const progressPct = order.progress_pct ?? 0
                    const progressColor = getProgressColor(progressPct)
                    const actionLabel = getActionLabel(order.status)

                    return (
                      <tr key={order.id} className="hover:bg-blue-50/30 transition-colors">
                        {/* Assembly Order No */}
                        <td className="px-4 py-3">
                          <button
                            onClick={() => router.push(`/dashboard/assembly/control-tower/${order.id}`)}
                            className="text-blue-600 hover:text-blue-800 font-medium hover:underline"
                          >
                            {order.asm_number}
                          </button>
                        </td>
                        {/* Customer */}
                        <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{order.customer_name || '—'}</td>
                        {/* Customer Order */}
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{order.customer_order_no || '—'}</td>
                        {/* Product / Pump Model */}
                        <td className="px-4 py-3 text-gray-700 max-w-[160px]">
                          <span className="truncate block">{order.pump_model || order.component_name || '—'}</span>
                        </td>
                        {/* Priority */}
                        <td className="px-4 py-3">
                          <PriorityBadge priority={order.priority} />
                        </td>
                        {/* Delivery Date */}
                        <td className="px-4 py-3">
                          {dueDate ? (
                            <span className={cn('font-medium', overdue ? 'text-red-600' : 'text-gray-700')}>
                              {formatDate(dueDate)}
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        {/* Component Readiness */}
                        <td className="px-4 py-3 min-w-[120px]">
                          <ReadinessBar pct={order.component_readiness ?? 0} />
                        </td>
                        {/* Assembly Status */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge status={order.status} />
                        </td>
                        {/* Assigned Team */}
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {order.team_assigned || '—'}
                        </td>
                        {/* Progress */}
                        <td className="px-4 py-3 min-w-[110px]">
                          <ProgressBar pct={progressPct} color={progressColor} />
                        </td>
                        {/* Action */}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => router.push(`/dashboard/assembly/control-tower/${order.id}`)}
                              className="text-xs text-blue-600 hover:text-blue-800 font-medium whitespace-nowrap flex items-center gap-0.5"
                            >
                              {actionLabel === 'Start Assembly' && <Play className="w-3 h-3" />}
                              {actionLabel === 'Continue' && <Play className="w-3 h-3" />}
                              {actionLabel === 'View' && <Eye className="w-3 h-3" />}
                              {actionLabel}
                            </button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button className="p-1 text-gray-400 hover:text-gray-600 rounded">
                                  <MoreVertical className="w-3.5 h-3.5" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="text-xs">
                                <DropdownMenuItem onClick={() => router.push(`/dashboard/assembly/control-tower/${order.id}`)}>
                                  <Eye className="w-3.5 h-3.5 mr-2" /> View Details
                                </DropdownMenuItem>
                                <DropdownMenuItem>
                                  <FileText className="w-3.5 h-3.5 mr-2" /> Material Issue
                                </DropdownMenuItem>
                                <DropdownMenuItem>
                                  <RotateCcw className="w-3.5 h-3.5 mr-2" /> Return Material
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
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                Showing {assemblies.length === 0 ? 0 : (page - 1) * pageSize + 1} to{' '}
                {Math.min(page * pageSize, total)} of {total} entries
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50 text-gray-600"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const p = i + 1
                  return (
                    <button
                      key={p}
                      onClick={() => setPage(p)}
                      className={cn(
                        'w-7 h-7 flex items-center justify-center rounded border text-xs font-medium',
                        page === p
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      )}
                    >
                      {p}
                    </button>
                  )
                })}
                {totalPages > 5 && <span className="text-gray-400 text-xs px-1">...</span>}
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50 text-gray-600"
                >
                  <ChevronRightIcon className="w-3.5 h-3.5" />
                </button>
                <select
                  className="ml-2 text-xs border border-gray-200 rounded px-1.5 py-1 text-gray-600 bg-white"
                  value={pageSize}
                  onChange={() => {}}
                >
                  <option>10 / page</option>
                  <option>20 / page</option>
                  <option>50 / page</option>
                </select>
              </div>
            </div>
          </div>

          {/* ── Right Panel: Quick Actions + Alerts ── */}
          <div className="w-52 flex-shrink-0 space-y-4">

            {/* Quick Actions */}
            {/* <div className="bg-white rounded-lg border border-gray-200 p-4">
              <h3 className="text-xs font-semibold text-gray-700 mb-3">Quick Actions</h3>
              <div className="space-y-2">
                <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs h-8 justify-start gap-2">
                  <Plus className="w-3.5 h-3.5" />
                  Create Assembly Order
                </Button>
                <Button variant="outline" className="w-full text-xs h-8 justify-start gap-2 text-gray-700 border-gray-200">
                  <FileText className="w-3.5 h-3.5 text-gray-500" />
                  Material Issue
                </Button>
                <Button variant="outline" className="w-full text-xs h-8 justify-start gap-2 text-gray-700 border-gray-200">
                  <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                  Return Material
                </Button>
                <Button variant="outline" className="w-full text-xs h-8 justify-start gap-2 text-gray-700 border-gray-200">
                  <Package className="w-3.5 h-3.5 text-gray-500" />
                  Reserve Components
                </Button>
                <Button variant="outline" className="w-full text-xs h-8 justify-start gap-2 text-gray-700 border-gray-200">
                  <BookOpen className="w-3.5 h-3.5 text-gray-500" />
                  Assembly Reports
                </Button>
              </div>
            </div> */}

            {/* Alerts & Notifications */}
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <h3 className="text-xs font-semibold text-gray-700 mb-3">Alerts &amp; Notifications</h3>
              <div className="space-y-3">
                {kpis.delayed > 0 && (
                  <div className="flex gap-2">
                    <AlertTriangle className="w-4 h-4 text-orange-500 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs text-gray-700 font-medium">{kpis.delayed} Assembly Orders are delayed</p>
                      <button className="text-xs text-blue-600 hover:underline mt-0.5">View Details</button>
                    </div>
                  </div>
                )}
                {kpis.waiting_components > 0 && (
                  <div className="flex gap-2">
                    <AlertCircle className="w-4 h-4 text-orange-500 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs text-gray-700 font-medium">{kpis.waiting_components} orders waiting for components</p>
                      <button className="text-xs text-blue-600 hover:underline mt-0.5">View Details</button>
                    </div>
                  </div>
                )}
                {kpis.testing_pending > 0 && (
                  <div className="flex gap-2">
                    <Info className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs text-gray-700 font-medium">{kpis.testing_pending} Orders are waiting for Testing</p>
                      <button className="text-xs text-blue-600 hover:underline mt-0.5">View Details</button>
                    </div>
                  </div>
                )}
                {kpis.delayed === 0 && kpis.waiting_components === 0 && kpis.testing_pending === 0 && (
                  <p className="text-xs text-gray-400 text-center py-2">No active alerts</p>
                )}
                <button className="text-xs text-blue-600 hover:underline flex items-center gap-0.5 mt-1">
                  View All Alerts <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ── Bottom Section: Upcoming + Donut + Recent ── */}
        <div className="grid grid-cols-3 gap-5">

          {/* Upcoming Deliveries */}
          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <h3 className="text-sm font-semibold text-gray-800 mb-1">
              Upcoming Deliveries{' '}
              <span className="text-xs font-normal text-gray-500">(Next 7 Days)</span>
            </h3>
            <div className="space-y-3 mt-3">
              {upcomingDeliveries.length === 0 && (
                <p className="text-xs text-gray-400 text-center py-4">No upcoming deliveries in 7 days</p>
              )}
              {upcomingDeliveries.map(order => {
                const dueDate = order.delivery_date || order.planned_end_date
                const overdue = isOverdue(dueDate, order.status)
                const prio = order.priority ?? 'Medium'
                const prioCfg = PRIORITY_CONFIG[prio] ?? { bg: 'bg-gray-100', text: 'text-gray-700' }
                return (
                  <div key={order.id} className="border-b border-gray-50 pb-3 last:border-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-gray-800 truncate">
                          {order.customer_order_no} {order.customer_name}
                        </p>
                        <p className="text-xs text-gray-500 truncate">{order.pump_model || order.component_name}</p>
                        <p className="text-xs text-gray-400 truncate">{order.asm_number}</p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className={cn('text-xs font-bold', overdue ? 'text-red-600' : 'text-orange-500')}>
                          {formatDate(dueDate)}
                        </p>
                        <span className={cn('inline-block mt-0.5 px-1.5 py-0.5 rounded text-xs font-bold', prioCfg.bg, prioCfg.text)}>
                          {prio}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            <button className="mt-3 text-xs text-blue-600 hover:underline flex items-center gap-0.5">
              View All Upcoming Deliveries <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Assembly Status Overview – Donut */}
          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <h3 className="text-sm font-semibold text-gray-800 mb-3">Assembly Status Overview</h3>
            {donutData.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-gray-400 text-xs">
                No data yet
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="relative w-full" style={{ height: 180 }}>
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie
                        data={donutData}
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={80}
                        paddingAngle={2}
                        dataKey="value"
                        stroke="none"
                      >
                        {donutData.map((_, idx) => (
                          <Cell key={idx} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value, name) => [`${value} (${Math.round((Number(value) / kpis.total) * 100)}%)`, name]}
                        contentStyle={{ fontSize: 11, borderRadius: 6, border: '1px solid #e5e7eb' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Center label */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xs text-gray-500 font-medium">Total</span>
                    <span className="text-2xl font-bold text-gray-900">{kpis.total}</span>
                    <span className="text-xs text-gray-400">Assembly Orders</span>
                  </div>
                </div>
                {/* Legend */}
                <div className="space-y-1 mt-2 w-full">
                  {donutData.map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: DONUT_COLORS[idx % DONUT_COLORS.length] }} />
                        <span className="text-gray-600">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-semibold text-gray-700">{item.value}</span>
                        <span className="text-gray-400">
                          ({kpis.total > 0 ? Math.round((item.value / kpis.total) * 100) : 0}%)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <button className="mt-3 text-xs text-blue-600 hover:underline flex items-center gap-0.5">
              View Detailed Report <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Recent Activities */}
          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <h3 className="text-sm font-semibold text-gray-800 mb-3">Recent Activities</h3>
            <div className="space-y-3">
              {recentActivities.length === 0 ? (
                <>
                  {/* Placeholder activities when no live data */}
                  {[
                    { time: '10:30 AM', asmNo: 'ASM-2026-003', note: "Assembly operation 'Motor Mounting' completed by Team B", icon: 'check' },
                    { time: '09:45 AM', asmNo: 'ASM-2026-002', note: "Component 'Mechanical Seal - MS-75' not available in stores", icon: 'warn' },
                    { time: '09:20 AM', asmNo: 'ASM-2026-005', note: 'Moved to Testing after Assembly completion', icon: 'info' },
                    { time: '08:50 AM', asmNo: 'ASM-2026-001', note: 'All components issued. Ready to start assembly', icon: 'check' },
                  ].map((a, i) => (
                    <div key={i} className="flex gap-2.5">
                      <div className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5',
                        a.icon === 'check' ? 'bg-green-100' : a.icon === 'warn' ? 'bg-orange-100' : 'bg-blue-100'
                      )}>
                        {a.icon === 'check' && <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />}
                        {a.icon === 'warn' && <AlertTriangle className="w-3.5 h-3.5 text-orange-500" />}
                        {a.icon === 'info' && <Info className="w-3.5 h-3.5 text-blue-500" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-500">{a.time}</span>
                          <span className="text-xs font-semibold text-gray-700">{a.asmNo}</span>
                        </div>
                        <p className="text-xs text-gray-600 leading-relaxed">{a.note}</p>
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                recentActivities.map(order => (
                  <div key={order.id} className="flex gap-2.5">
                    <div className="w-6 h-6 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500">{formatTime(order.last_activity_at)}</span>
                        <span className="text-xs font-semibold text-gray-700">{order.asm_number}</span>
                      </div>
                      <p className="text-xs text-gray-600 leading-relaxed">{order.last_activity}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <button className="mt-3 text-xs text-blue-600 hover:underline flex items-center gap-0.5">
              View All Activities <ArrowRight className="w-3 h-3" />
            </button>
          </div>

        </div>
      </div>
    </div>
  )
}
