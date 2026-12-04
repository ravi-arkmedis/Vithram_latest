'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
} from 'recharts'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ScanBarcode, Printer, MoreHorizontal, ChevronDown, ChevronRight,
  RefreshCw, Plus, Trash2, CheckCircle2, Clock, AlertCircle,
  XCircle, Package, Layers, Search, FileText, History,
  RotateCcw, ArrowLeftRight, ArrowRight, CheckCheck,
  BookOpen, Warehouse, Truck, Info, CalendarDays, X,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ─── Fetcher ──────────────────────────────────────────────────────────────────
const fetcher = (url: string) => fetch(url).then(r => r.json())

// ─── Types ────────────────────────────────────────────────────────────────────
interface AssemblyOrder {
  id: string
  asm_number: string
  customer_name: string
  customer_order_no: string
  component_name: string
  pump_model: string
  priority: string
  delivery_date: string
  status: string
  team_assigned: string
  assigned_to: string
  assembly_qty: number
  uom: string
  planned_start_date: string
  progress_pct: number
  component_readiness: number
}

interface MaterialLine {
  id?: string
  component_code: string
  component_name: string
  specification: string
  required_qty: number
  reserved_qty: number
  available_qty: number
  issue_qty: number
  uom: string
  // The DB column is store_location; we use storage_location in the UI for display
  storage_location: string
  store_location?: string
  lot_number: string
  batch_no?: string
  line_status: 'Ready' | 'Partial' | 'Pending' | 'Not Ready'
}

// ─── Colour helpers ───────────────────────────────────────────────────────────
function priorityClass(p: string) {
  if (p === 'High')   return 'bg-red-100 text-red-700 border-red-200'
  if (p === 'Medium') return 'bg-orange-100 text-orange-700 border-orange-200'
  return 'bg-green-100 text-green-700 border-green-200'
}

function statusClass(s: string) {
  if (s === 'Ready To Assemble') return 'bg-green-100 text-green-700 border-green-200'
  if (s === 'In Progress')        return 'bg-blue-100 text-blue-700 border-blue-200'
  if (s === 'Waiting Components') return 'bg-orange-100 text-orange-700 border-orange-200'
  if (s === 'Testing Pending')    return 'bg-purple-100 text-purple-700 border-purple-200'
  if (s === 'Completed')          return 'bg-emerald-100 text-emerald-700 border-emerald-200'
  return 'bg-gray-100 text-gray-600 border-gray-200'
}

function lineStatusClass(s: string) {
  if (s === 'Ready')    return 'bg-green-100 text-green-700'
  if (s === 'Partial')  return 'bg-orange-100 text-orange-700'
  if (s === 'Pending')  return 'bg-red-100 text-red-700'
  if (s === 'Not Ready') return 'bg-gray-100 text-gray-600'
  return 'bg-gray-100 text-gray-600'
}

// ─── Workflow stepper ─────────────────────────────────────────────────────────
const STEPS = [
  { label: 'Components Ready', step: 1 },
  { label: 'Material Issued',  step: 2 },
  { label: 'Assembly In Progress', step: 3 },
  { label: 'Assembly Complete', step: 4 },
  { label: 'Send to Testing', step: 5 },
  { label: 'Final QC', step: 6 },
  { label: 'Dispatch', step: 7 },
]

// ─── Default material lines seeded from sub_components ───────────────────────
function buildDefaultLines(order: AssemblyOrder | null, existing: any[]): MaterialLine[] {
  // Map DB rows to UI MaterialLine shape (DB uses store_location, UI uses storage_location)
  if (existing.length > 0) {
    return existing.map((r: any) => ({
      id:               r.id,
      component_code:   r.component_code ?? '',
      component_name:   r.component_name ?? '',
      specification:    r.specification ?? '',
      required_qty:     Number(r.required_qty ?? 0),
      reserved_qty:     Number(r.reserved_qty ?? 0),
      available_qty:    Number(r.available_qty ?? 0),
      issue_qty:        Number(r.issue_qty ?? r.issued_qty ?? 0),
      uom:              r.uom ?? 'Nos',
      storage_location: r.store_location ?? r.storage_location ?? '',
      store_location:   r.store_location ?? '',
      lot_number:       r.lot_number ?? r.batch_no ?? '',
      batch_no:         r.batch_no ?? '',
      line_status:      r.line_status ?? 'Pending',
    }))
  }

  // Fall back to sub_components JSONB on the order itself (pre-seeding scenario)
  const subs = Array.isArray((order as any)?.sub_components) ? (order as any).sub_components : []
  if (subs.length > 0) {
    return subs.map((c: any) => ({
      component_code:   c.component_code ?? c.code ?? '',
      component_name:   c.component_name ?? c.name ?? '',
      specification:    c.specification ?? '',
      required_qty:     Number(c.qty_required ?? c.required_qty ?? 0),
      reserved_qty:     0,
      available_qty:    Number(c.qty_available ?? c.available_qty ?? 0),
      issue_qty:        0,
      uom:              c.uom ?? 'Nos',
      storage_location: c.storage_location ?? '',
      lot_number:       '',
      line_status:      'Pending',
    }))
  }

  // No data at all — return empty so user sees empty table and can Add Component
  return []
}

// ─── Main component ───────────────────────────────────────────────────────────
interface AssemblyMaterialIssueProps {
  preselectedOrderId?: string
}

export function AssemblyMaterialIssue({ preselectedOrderId }: AssemblyMaterialIssueProps) {
  const router = useRouter()
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(preselectedOrderId ?? null)

  // Keep in sync if prop changes (e.g. navigating between orders)
  useEffect(() => {
    if (preselectedOrderId) setSelectedOrderId(preselectedOrderId)
  }, [preselectedOrderId])
  const [activeTab, setActiveTab] = useState('component-issue')
  const [lines, setLines] = useState<MaterialLine[]>([])
  const [store, setStore] = useState('Main Store - Finished Parts')
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10))
  const [issuedBy, setIssuedBy] = useState('Kiran')
  const [remarks, setRemarks] = useState('')
  const [workCentre, setWorkCentre] = useState('Assembly Area - A1')
  const [rackBin, setRackBin] = useState('A1-R2-B3')
  const [issuedToOperator, setIssuedToOperator] = useState('Ramesh')
  const [reference, setReference] = useState('Assembly Start')
  const [submitting, setSubmitting] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')

  // ── Item picker dialog ────────────────────────────────────────────────────
  const [showItemPicker, setShowItemPicker] = useState(false)
  const [itemSearch, setItemSearch] = useState('')
  const itemSearchRef = useRef<HTMLInputElement>(null)

  const { data: itemsData, isLoading: itemsLoading } = useSWR(
    showItemPicker ? `/api/inventory/items?search=${encodeURIComponent(itemSearch)}&page_size=50` : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  const inventoryItems: any[] = itemsData?.items ?? []

  // Fetch assembly orders list for picker
  const { data: ordersData, isLoading: ordersLoading } = useSWR(
    '/api/assembly/material-issue',
    fetcher
  )

  // Fetch specific order + existing lines when one is selected
  const { data: orderData, mutate: mutateOrder, isLoading: orderLoading } = useSWR(
    selectedOrderId ? `/api/assembly/material-issue?asm_id=${selectedOrderId}` : null,
    fetcher
  )

  const order: AssemblyOrder | null = orderData?.order ?? null
  const existingLines: MaterialLine[] = orderData?.lines ?? []

  // Initialise lines from DB or defaults when order loads
  React.useEffect(() => {
    if (order) {
      setLines(buildDefaultLines(order, existingLines))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id])

  // ── Derived stats ────────────────────────────────────��────────────────────
  const fullyReady  = lines.filter(l => l.line_status === 'Ready').length
  const partial     = lines.filter(l => l.line_status === 'Partial').length
  const notReady    = lines.filter(l => l.line_status === 'Pending' || l.line_status === 'Not Ready').length
  const totalComponents = lines.length
  const totalIssueQty = lines.reduce((s, l) => s + (l.issue_qty || 0), 0)
  const readyPct = totalComponents > 0 ? Math.round((fullyReady / totalComponents) * 100) : 0

  const pieData = [
    { name: 'Fully Ready', value: fullyReady,  color: '#16a34a' },
    { name: 'Partial',     value: partial,     color: '#f59e0b' },
    { name: 'Not Ready',   value: notReady,    color: '#ef4444' },
  ].filter(d => d.value > 0)

  const invPieData = [
    { name: 'Fully Available',    value: fullyReady,  color: '#16a34a' },
    { name: 'Partially Available', value: partial,    color: '#f59e0b' },
    { name: 'Not Available',       value: notReady,   color: '#ef4444' },
  ]

  // ── Line edit helpers ─────────────────────────────────────────────────────
  function updateLine(idx: number, field: keyof MaterialLine, value: any) {
    setLines(prev => {
      const next = [...prev]
      next[idx] = { ...next[idx], [field]: value }
      // Auto-derive line_status based on issue_qty vs required_qty
      if (field === 'issue_qty') {
        const line = next[idx]
        if (value <= 0) next[idx].line_status = 'Pending'
        else if (value >= line.required_qty) next[idx].line_status = 'Ready'
        else next[idx].line_status = 'Partial'
      }
      return next
    })
  }

  function clearAll() {
    setLines(prev => prev.map(l => ({ ...l, issue_qty: 0, line_status: 'Pending' })))
  }

  function openItemPicker() {
    setItemSearch('')
    setShowItemPicker(true)
    setTimeout(() => itemSearchRef.current?.focus(), 50)
  }

  function pickItem(item: any) {
    // Prevent duplicates
    const already = lines.some(l => l.component_code === item.item_code)
    if (already) { setShowItemPicker(false); return }
    setLines(prev => [...prev, {
      component_code:   item.item_code ?? '',
      component_name:   item.item_name ?? '',
      specification:    item.specification ?? item.item_description ?? '',
      required_qty:     0,
      reserved_qty:     0,
      available_qty:    Number(item.current_stock ?? 0),
      issue_qty:        0,
      uom:              item.uom ?? item.uom_abbreviation ?? 'Nos',
      storage_location: item.store_location ?? item.storage_location ?? '',
      store_location:   item.store_location ?? '',
      lot_number:       '',
      line_status:      'Pending' as const,
    }])
    setShowItemPicker(false)
  }

  function removeLine(idx: number) {
    setLines(prev => prev.filter((_, i) => i !== idx))
  }

  // ── Issue submit ──────────────────────────────────────────────────────────
  async function handleIssueMaterials() {
    if (!order) return
    setSubmitting(true)
    try {
      // Map storage_location back to store_location for the API
      const apiLines = lines.map(l => ({
        ...l,
        store_location: l.store_location ?? l.storage_location ?? null,
      }))
      const res = await fetch('/api/assembly/material-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assembly_order_id: order.id,
          asm_number: order.asm_number,
          lines: apiLines,
          store_name: store,
          work_centre: workCentre,
          rack_bin: rackBin,
          issued_to_operator: issuedToOperator,
          reference_note: reference,
          remarks,
        }),
      })
      if (res.ok) {
        setSuccessMsg('Materials issued successfully!')
        mutateOrder()
        setTimeout(() => setSuccessMsg(''), 3000)
      } else {
        const err = await res.json()
        setSuccessMsg(`Error: ${err.error ?? 'Issue failed'}`)
        setTimeout(() => setSuccessMsg(''), 5000)
      }
    } finally {
      setSubmitting(false)
    }
  }

  // ─── Order Picker (shown when no order selected) ──────────────────────────
  if (!selectedOrderId) {
    const orders: AssemblyOrder[] = ordersData?.orders ?? []
    return (
      <div className="p-6 bg-gray-50 min-h-screen">
        <div className="max-w-5xl mx-auto">
          <div className="mb-6">
            <h1 className="text-xl font-semibold text-gray-900">Assembly Material Issue</h1>
            <p className="text-sm text-gray-500 mt-1">Select an assembly order to issue materials</p>
          </div>

          {ordersLoading ? (
            <div className="flex items-center justify-center h-48 text-gray-400">
              <RefreshCw className="w-5 h-5 animate-spin mr-2" /> Loading orders...
            </div>
          ) : orders.length === 0 ? (
            <div className="text-center py-16 text-gray-400">No assembly orders available for material issue.</div>
          ) : (
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-200 flex items-center gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input className="pl-9 pr-3 py-2 border border-gray-300 rounded text-sm w-full focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Search orders..." />
                </div>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    {['Assembly Order No', 'Customer', 'Product / Pump Model', 'Priority', 'Delivery Date', 'Status', 'Action'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {orders.map(o => (
                    <tr key={o.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <button onClick={() => router.push(`/dashboard/assembly/material-issue/${o.id}`)} className="text-blue-600 font-medium hover:underline">
                          {o.asm_number}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{o.customer_name}</td>
                      <td className="px-4 py-3 text-gray-700">{o.pump_model || o.component_name}</td>
                      <td className="px-4 py-3">
                        <span className={cn('px-2 py-0.5 rounded text-xs font-medium border', priorityClass(o.priority))}>{o.priority}</span>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{o.delivery_date ? new Date(o.delivery_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}</td>
                      <td className="px-4 py-3">
                        <span className={cn('px-2 py-0.5 rounded text-xs font-medium border', statusClass(o.status))}>{o.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Button size="sm" onClick={() => router.push(`/dashboard/assembly/material-issue/${o.id}`)} className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-7 px-3">
                          Issue Materials
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ─── Detail View ─────────────────────────────────────────────────��────────
  if (orderLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400">
        <RefreshCw className="w-5 h-5 animate-spin mr-2" /> Loading order...
      </div>
    )
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      {/* ── Top bar ── */}
      <div className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push('/dashboard/assembly/material-issue')}
            className="text-sm text-blue-600 hover:underline flex items-center gap-1"
          >
            <ChevronRight className="w-4 h-4 rotate-180" /> Assembly Material Issue
          </button>
          <span className="text-gray-400">/</span>
          <span className="text-sm font-medium text-gray-700">{order?.asm_number}</span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-2 text-xs h-8 border-gray-300">
            <ScanBarcode className="w-4 h-4" /> Scan Barcode
          </Button>
          <Button variant="outline" size="sm" className="gap-2 text-xs h-8 border-gray-300">
            <Printer className="w-4 h-4" /> Print
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1 text-xs h-8 border-gray-300">
                <MoreHorizontal className="w-4 h-4" /> More
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>Export PDF</DropdownMenuItem>
              <DropdownMenuItem>View History</DropdownMenuItem>
              <DropdownMenuItem>Cancel Issue</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex gap-0">
        {/* ── Main column ── */}
        <div className="flex-1 min-w-0 p-6 space-y-4">

          {/* ── Order Header Card ── */}
          <div className="bg-white border border-gray-200 rounded-lg p-5">
            <h2 className="text-base font-semibold text-gray-900 mb-4 pb-2 border-b border-gray-100">Assembly Order Details</h2>
            <div className="grid grid-cols-4 gap-x-8 gap-y-4">
              {/* Col 1 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500">Assembly Order No</p>
                  <p className="text-sm font-semibold text-blue-600 mt-0.5">{order?.asm_number}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Customer</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">{order?.customer_name}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Customer Order</p>
                  <p className="text-sm font-medium text-blue-600 mt-0.5">{order?.customer_order_no}</p>
                </div>
              </div>
              {/* Col 2 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500">Product / Pump Model</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">{order?.pump_model || order?.component_name}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Quantity</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">{order?.assembly_qty} {order?.uom || 'Nos'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">UOM</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">{order?.uom || 'Nos'}</p>
                </div>
              </div>
              {/* Col 3 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500">Priority</p>
                  <span className={cn('inline-block mt-0.5 px-2 py-0.5 rounded text-xs font-semibold border', priorityClass(order?.priority ?? 'Medium'))}>
                    {order?.priority ?? 'Medium'}
                  </span>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Delivery Date</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">
                    {order?.delivery_date ? new Date(order.delivery_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Status</p>
                  <span className={cn('inline-block mt-0.5 px-2 py-0.5 rounded text-xs font-medium border', statusClass(order?.status ?? ''))}>
                    {order?.status}
                  </span>
                </div>
              </div>
              {/* Col 4 */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500">Assigned Team</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">{order?.team_assigned || 'Team A'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Team Leader</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">{order?.assigned_to || 'Suresh Kumar'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Start Date</p>
                  <p className="text-sm font-medium text-gray-900 mt-0.5">
                    {order?.planned_start_date ? new Date(order.planned_start_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ── Tabs ── */}
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="bg-white border border-gray-200 rounded-lg p-1 h-auto gap-1 flex-wrap">
              {[
                { value: 'component-issue', icon: <Package className="w-3.5 h-3.5" />, label: 'Component Issue' },
                { value: 'reserved',        icon: <Warehouse className="w-3.5 h-3.5" />, label: 'Reserved Items' },
                { value: 'serial-lot',      icon: <Layers className="w-3.5 h-3.5" />, label: 'Serial / Lot Tracking' },
                { value: 'issue-summary',   icon: <FileText className="w-3.5 h-3.5" />, label: 'Issue Summary' },
                { value: 'return',          icon: <RotateCcw className="w-3.5 h-3.5" />, label: 'Return / Replace' },
                { value: 'documents',       icon: <FileText className="w-3.5 h-3.5" />, label: 'Documents' },
                { value: 'history',         icon: <History className="w-3.5 h-3.5" />, label: 'History' },
              ].map(t => (
                <TabsTrigger
                  key={t.value}
                  value={t.value}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700 data-[state=active]:border-b-2 data-[state=active]:border-blue-600 rounded-none"
                >
                  {t.icon} {t.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {/* ── Component Issue Tab ── */}
            <TabsContent value="component-issue" className="mt-4 space-y-4">
              {/* Component Issue List */}
              <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-200">
                  <h3 className="text-sm font-semibold text-gray-900">Component Issue List</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        {['#', 'Component', 'Specification', 'Required Qty (Nos)', 'Reserved Qty (Nos)', 'Available Qty (Nos)', 'Issue Qty (Nos)', 'UOM', 'Storage Location', 'Lot / Batch No.', 'Status'].map(h => (
                          <th key={h} className="px-3 py-2.5 text-left font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                        ))}
                        <th className="px-3 py-2.5"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {lines.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="text-center py-10 text-gray-400 text-sm">
                            No components yet. Click <span className="font-semibold text-blue-600">+ Add Component</span> to pick from inventory.
                          </td>
                        </tr>
                      ) : lines.map((line, idx) => (
                        <tr key={idx} className="hover:bg-gray-50">
                          <td className="px-3 py-2.5 text-gray-500">{idx + 1}</td>
                          {/* Component name — editable */}
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={line.component_name}
                              onChange={e => updateLine(idx, 'component_name', e.target.value)}
                              className="w-36 px-2 py-1 border border-gray-200 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-gray-900"
                              placeholder="Component name"
                            />
                          </td>
                          {/* Specification — editable */}
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={line.specification}
                              onChange={e => updateLine(idx, 'specification', e.target.value)}
                              className="w-32 px-2 py-1 border border-gray-200 rounded text-xs text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder="Specification"
                            />
                          </td>
                          {/* Required Qty — editable */}
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              min={0}
                              value={line.required_qty}
                              onChange={e => updateLine(idx, 'required_qty', Number(e.target.value))}
                              className="w-16 px-2 py-1 border border-gray-200 rounded text-center text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center text-gray-900 text-xs">{line.reserved_qty}</td>
                          <td className="px-3 py-2.5 text-center text-gray-900 text-xs">{line.available_qty}</td>
                          {/* Issue Qty — editable */}
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              min={0}
                              value={line.issue_qty}
                              onChange={e => updateLine(idx, 'issue_qty', Number(e.target.value))}
                              className="w-16 px-2 py-1 border border-gray-300 rounded text-center focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
                            />
                          </td>
                          {/* UOM — editable */}
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={line.uom}
                              onChange={e => updateLine(idx, 'uom', e.target.value)}
                              className="w-14 px-2 py-1 border border-gray-200 rounded text-xs text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </td>
                          {/* Storage Location — editable */}
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={line.storage_location}
                              onChange={e => updateLine(idx, 'storage_location', e.target.value)}
                              className="w-28 px-2 py-1 border border-gray-200 rounded text-xs text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder="Location"
                            />
                          </td>
                          {/* Lot / Batch No — editable */}
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={line.lot_number}
                              onChange={e => updateLine(idx, 'lot_number', e.target.value)}
                              className="w-24 px-2 py-1 border border-gray-200 rounded text-xs text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder="Lot / Batch"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={cn('px-2 py-0.5 rounded text-xs font-medium', lineStatusClass(line.line_status))}>
                              {line.line_status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <button onClick={() => removeLine(idx)} className="text-gray-400 hover:text-red-500">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Table footer */}
                <div className="px-4 py-3 border-t border-gray-200 flex items-center justify-between">
                  <Button variant="outline" size="sm" onClick={openItemPicker} className="gap-1.5 text-xs h-7 border-blue-600 text-blue-600 hover:bg-blue-50">
                    <Plus className="w-3.5 h-3.5" /> Add Component
                  </Button>
                  <div className="flex items-center gap-4">
                    <span className="text-xs text-gray-500">
                      Total Issue Quantity: <span className="text-blue-600 font-bold text-sm">{totalIssueQty} Nos</span>
                    </span>
                    <Button variant="outline" size="sm" onClick={clearAll} className="text-xs h-7 border-gray-300">
                      Clear All
                    </Button>
                    <Button variant="outline" size="sm" className="text-xs h-7 border-blue-600 text-blue-600 hover:bg-blue-50">
                      Preview Issue
                    </Button>
                  </div>
                </div>
              </div>

              {/* ── Bottom form row ── */}
              <div className="grid grid-cols-3 gap-4">
                {/* Issue From Store */}
                <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-gray-900">Issue From Store</h3>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Store</label>
                    <input
                      type="text"
                      value={store}
                      onChange={e => setStore(e.target.value)}
                      placeholder="e.g. Main Store - Finished Parts"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Issue Date</label>
                    <div className="relative">
                      <input
                        type="date"
                        value={issueDate}
                        onChange={e => setIssueDate(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 pr-8"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Issued By</label>
                    <input
                      type="text"
                      value={issuedBy}
                      onChange={e => setIssuedBy(e.target.value)}
                      placeholder="Name of issuer"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Remarks</label>
                    <textarea
                      value={remarks}
                      onChange={e => setRemarks(e.target.value)}
                      rows={3}
                      placeholder="Enter remarks (optional)..."
                      className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                    />
                  </div>
                </div>

                {/* Issue To */}
                <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-gray-900">Issue To</h3>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Work Centre</label>
                    <input
                      type="text"
                      value={workCentre}
                      onChange={e => setWorkCentre(e.target.value)}
                      placeholder="e.g. Assembly Area - A1"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Rack / Bin</label>
                    <input
                      type="text"
                      value={rackBin}
                      onChange={e => setRackBin(e.target.value)}
                      placeholder="e.g. A1-R2-B3"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Issued To (Operator)</label>
                    <input
                      type="text"
                      value={issuedToOperator}
                      onChange={e => setIssuedToOperator(e.target.value)}
                      placeholder="Operator name"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Reference</label>
                    <input
                      type="text"
                      value={reference}
                      onChange={e => setReference(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Notes */}
                <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-gray-900">Notes</h3>
                  <div className="bg-blue-50 border border-blue-200 rounded p-3">
                    <div className="flex gap-2">
                      <Info className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                      <p className="text-xs text-blue-700 leading-relaxed">
                        Please verify component quality and quantities before issuing. All issued components will be linked to assembly traceability.
                      </p>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-700 mb-2">Checklist</p>
                    <div className="space-y-1.5">
                      {[
                        'Components verified',
                        'Quantities verified',
                        'Lot/Batch numbers verified',
                        'Storage location verified',
                      ].map(item => (
                        <div key={item} className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
                          <span className="text-xs text-gray-700">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* ── Reserved Items Tab ── */}
            <TabsContent value="reserved" className="mt-4">
              <div className="bg-white border border-gray-200 rounded-lg p-6 text-center text-gray-400 text-sm">
                Reserved items will appear here once components have been reserved for this assembly order.
              </div>
            </TabsContent>

            {/* ── Serial/Lot Tab ── */}
            <TabsContent value="serial-lot" className="mt-4">
              <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-200">
                  <h3 className="text-sm font-semibold text-gray-900">Serial / Lot Tracking</h3>
                </div>
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      {['Component', 'Lot / Batch No', 'Serial No', 'Qty', 'UOM', 'Storage Location', 'Status'].map(h => (
                        <th key={h} className="px-4 py-2.5 text-left text-gray-500 font-semibold uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {lines.filter(l => l.lot_number).map((line, idx) => (
                      <tr key={idx} className="hover:bg-gray-50">
                        <td className="px-4 py-2.5 font-medium text-gray-900">{line.component_name}</td>
                        <td className="px-4 py-2.5 text-gray-600">{line.lot_number}</td>
                        <td className="px-4 py-2.5 text-gray-400">-</td>
                        <td className="px-4 py-2.5 text-gray-900">{line.issue_qty}</td>
                        <td className="px-4 py-2.5 text-gray-600">{line.uom}</td>
                        <td className="px-4 py-2.5 text-gray-600">{line.storage_location}</td>
                        <td className="px-4 py-2.5">
                          <span className={cn('px-2 py-0.5 rounded text-xs font-medium', lineStatusClass(line.line_status))}>
                            {line.line_status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>

            {/* ── Issue Summary Tab ── */}
            <TabsContent value="issue-summary" className="mt-4">
              <div className="bg-white border border-gray-200 rounded-lg p-5 space-y-4">
                <h3 className="text-sm font-semibold text-gray-900">Issue Summary</h3>
                <div className="grid grid-cols-3 gap-4">
                  {[
                    { label: 'Total Components', value: totalComponents },
                    { label: 'Fully Ready', value: fullyReady },
                    { label: 'Partial', value: partial },
                    { label: 'Not Ready', value: notReady },
                    { label: 'Total Issue Qty', value: `${totalIssueQty} Nos` },
                    { label: 'Readiness', value: `${readyPct}%` },
                  ].map(stat => (
                    <div key={stat.label} className="bg-gray-50 rounded p-3">
                      <p className="text-xs text-gray-500">{stat.label}</p>
                      <p className="text-lg font-bold text-gray-900 mt-0.5">{stat.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>

            {/* ── Return/Replace Tab ── */}
            <TabsContent value="return" className="mt-4">
              <div className="bg-white border border-gray-200 rounded-lg p-6 text-center text-gray-400 text-sm">
                Return and replacement transactions will be logged here.
              </div>
            </TabsContent>

            {/* ── Documents Tab ── */}
            <TabsContent value="documents" className="mt-4">
              <div className="bg-white border border-gray-200 rounded-lg p-6 text-center text-gray-400 text-sm">
                Attached documents will appear here.
              </div>
            </TabsContent>

            {/* ── History Tab ── */}
            <TabsContent value="history" className="mt-4">
              <div className="bg-white border border-gray-200 rounded-lg p-6 text-center text-gray-400 text-sm">
                Issue and return transaction history will appear here.
              </div>
            </TabsContent>
          </Tabs>

          {/* ── Workflow Stepper ── */}
          <div className="bg-white border border-gray-200 rounded-lg px-6 py-4">
            <div className="flex items-center gap-0 overflow-x-auto">
              {STEPS.map((s, idx) => {
                const isCompleted = s.step < 2
                const isActive    = s.step === 2
                return (
                  <React.Fragment key={s.step}>
                    <div className={cn('flex items-center gap-2 whitespace-nowrap px-3 py-2 rounded', isActive ? 'bg-blue-50' : '')}>
                      <div className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold border-2',
                        isCompleted ? 'bg-green-500 border-green-500 text-white'
                          : isActive ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white border-gray-300 text-gray-400'
                      )}>
                        {isCompleted ? <CheckCheck className="w-3 h-3" /> : s.step}
                      </div>
                      <span className={cn(
                        'text-xs font-medium',
                        isCompleted ? 'text-green-600' : isActive ? 'text-blue-700' : 'text-gray-400'
                      )}>{s.label}</span>
                    </div>
                    {idx < STEPS.length - 1 && (
                      <ArrowRight className={cn('w-4 h-4 flex-shrink-0', isCompleted ? 'text-green-400' : 'text-gray-300')} />
                    )}
                  </React.Fragment>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── Right panel ── */}
        <div className="w-72 flex-shrink-0 p-4 space-y-4 border-l border-gray-200 bg-white">

          {/* Issue Progress donut */}
          <div className="border border-gray-200 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Issue Progress</h3>
            <div className="relative h-36 flex items-center justify-center">
              <ResponsiveContainer width="100%" height={144}>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={42} outerRadius={60} paddingAngle={2} dataKey="value" strokeWidth={0}>
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: any, n: any) => [`${v} Items`, n]} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-xl font-bold text-gray-900">{readyPct}%</span>
                <span className="text-xs text-gray-500 text-center leading-tight">Ready To Issue</span>
              </div>
            </div>
            <div className="space-y-1.5 mt-2">
              {[
                { label: 'Fully Ready', value: `${fullyReady} Items`, color: 'bg-green-500' },
                { label: 'Partial',     value: `${partial} Item`,     color: 'bg-amber-400' },
                { label: 'Not Ready',   value: `${notReady} Item`,    color: 'bg-red-400' },
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={cn('w-2.5 h-2.5 rounded-full flex-shrink-0', row.color)} />
                    <span className="text-xs text-gray-600">{row.label}</span>
                  </div>
                  <span className="text-xs font-semibold text-gray-900">{row.value}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-xs text-gray-500">Total Components</span>
              <span className="text-xs font-semibold text-gray-900">{totalComponents} Items</span>
            </div>
          </div>

          {/* Inventory Availability */}
          <div className="border border-gray-200 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Inventory Availability</h3>
            <div className="space-y-2">
              {[
                { label: 'Total Components',   value: totalComponents },
                { label: 'Fully Available',    value: fullyReady },
                { label: 'Partially Available', value: partial },
                { label: 'Not Available',       value: notReady },
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between">
                  <span className="text-xs text-gray-600">{row.label}</span>
                  <span className="text-xs font-semibold text-gray-900">{row.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="border border-gray-200 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Quick Actions</h3>
            <div className="space-y-2">
              {[
                { icon: <Package className="w-4 h-4" />,        label: 'Reserve More Items' },
                { icon: <BookOpen className="w-4 h-4" />,       label: 'View BOM' },
                { icon: <Search className="w-4 h-4" />,         label: 'Check Inventory' },
                { icon: <ArrowLeftRight className="w-4 h-4" />, label: 'Component Substitution' },
                { icon: <Truck className="w-4 h-4" />,          label: 'View Material Traceability' },
              ].map(action => (
                <button
                  key={action.label}
                  className="w-full flex items-center gap-2.5 px-3 py-2 border border-gray-200 rounded text-xs font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors text-left"
                >
                  <span className="text-blue-500">{action.icon}</span>
                  {action.label}
                </button>
              ))}
            </div>
          </div>

          {/* Issue Materials CTA */}
          {successMsg && (
            <div className="bg-green-50 border border-green-200 rounded p-3 text-xs text-green-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> {successMsg}
            </div>
          )}
          <Button
            onClick={handleIssueMaterials}
            disabled={submitting || lines.length === 0}
            className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold h-11 text-sm gap-2"
          >
            {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCheck className="w-4 h-4" />}
            {submitting ? 'Issuing...' : 'Issue Materials'}
            {!submitting && <ArrowRight className="w-4 h-4 ml-auto" />}
          </Button>
        </div>
      </div>

      {/* ── Item Picker Modal ── */}
      {showItemPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-base font-semibold text-gray-900">Select Component from Inventory</h3>
                <p className="text-xs text-gray-500 mt-0.5">Search and pick a real inventory item to add to this issue list</p>
              </div>
              <button onClick={() => setShowItemPicker(false)} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Search */}
            <div className="px-5 py-3 border-b border-gray-100">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  ref={itemSearchRef}
                  type="text"
                  value={itemSearch}
                  onChange={e => setItemSearch(e.target.value)}
                  placeholder="Search by item code or name..."
                  className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            {/* Results */}
            <div className="flex-1 overflow-y-auto">
              {itemsLoading ? (
                <div className="flex items-center justify-center py-16 text-gray-400">
                  <RefreshCw className="w-4 h-4 animate-spin mr-2" /> Loading items...
                </div>
              ) : inventoryItems.length === 0 ? (
                <div className="text-center py-16 text-gray-400 text-sm">
                  No inventory items found{itemSearch ? ` for "${itemSearch}"` : ''}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 sticky top-0 border-b border-gray-200">
                    <tr>
                      {['Item Code', 'Item Name', 'Category', 'Current Stock', 'UOM', 'Location', ''].map(h => (
                        <th key={h} className="px-4 py-2.5 text-left font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {inventoryItems.map((item: any) => {
                      const alreadyAdded = lines.some(l => l.component_code === item.item_code)
                      return (
                        <tr key={item.id} className={cn('hover:bg-blue-50/40 transition-colors', alreadyAdded && 'opacity-50')}>
                          <td className="px-4 py-2.5 font-mono font-semibold text-blue-700">{item.item_code}</td>
                          <td className="px-4 py-2.5 font-medium text-gray-900">{item.item_name}</td>
                          <td className="px-4 py-2.5 text-gray-500">{item.item_category ?? item.category_name ?? '—'}</td>
                          <td className="px-4 py-2.5 text-center font-semibold text-gray-900">{item.current_stock ?? 0}</td>
                          <td className="px-4 py-2.5 text-gray-500">{item.uom ?? item.uom_abbreviation ?? '—'}</td>
                          <td className="px-4 py-2.5 text-gray-500">{item.store_location ?? item.storage_location ?? '—'}</td>
                          <td className="px-4 py-2.5">
                            <button
                              disabled={alreadyAdded}
                              onClick={() => pickItem(item)}
                              className="px-3 py-1 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            >
                              {alreadyAdded ? 'Added' : 'Select'}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
