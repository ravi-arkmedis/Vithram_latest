'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Printer,
  Upload,
  RefreshCw,
  Plus,
  Eye,
  PauseCircle,
  XCircle,
  PlusCircle,
  History,
  BarChart2,
  FileText,
  ArrowRight,
  Loader2,
  Calendar,
  Play,
  Square,
  CheckSquare,
  UserPlus,
  RotateCcw,
  GitBranch,
  Building2,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { WorkOrderOperationsMaterials } from './WorkOrderOperationsMaterials'
import { WorkOrderExecutionPanel, type WoExecutionResponse, type WoExecutionView } from './WorkOrderExecutionPanel'
import type { FlowNodeState, FlowOperation, WoOperationFlow } from '@/lib/wo-operation-flow'

// ─── Types ────────────────────────────────────────────────────────────────────

interface WorkOrder {
  id: string
  wo_number: string
  component_name: string | null
  component_code: string | null
  drawing_no: string | null
  customer_order_no: string | null
  source_type: string | null
  work_order_qty: number
  completed_qty: number
  rejected_qty: number
  balance_qty: number
  status: string
  priority: string
  planned_start_date: string | null
  target_completion_date: string | null
  // value fields — may be added via migration; gracefully null if absent
  wo_value?: number | null
  completed_value?: number | null
  running_value?: number | null
  pending_value?: number | null
  rejected_value?: number | null
}

interface RoutingOperation {
  id: string
  seq_no: number
  operation_code: string
  operation_name: string
  work_center_code: string | null
  std_time_min: number
  setup_time_min: number
  qc_required: boolean
  outsource_allowed: boolean
  preferred_vendor: string | null
  remarks: string | null
}

interface OperationExecution {
  id: string
  routing_operation_id: string | null
  seq_no: number
  operation_code: string
  operation_name: string
  work_center_code: string | null
  planned_start: string | null
  planned_finish: string | null
  actual_start: string | null
  actual_finish: string | null
  status: string
  progress_pct: number
  operator_name: string | null
  machine_name: string | null
}

interface TableRow {
  routing: RoutingOperation
  execution: OperationExecution | null
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(ts: string | null) {
  if (!ts) return '-'
  const d = new Date(ts)
  return (
    d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
    '\n' +
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase()
  )
}

function fmtDate(d: string | null) {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function fmtINR(val: number | null | undefined) {
  if (val == null) return '-'
  return '₹' + val.toLocaleString('en-IN')
}

function daysLeft(target: string | null) {
  if (!target) return null
  return Math.ceil((new Date(target).getTime() - Date.now()) / 86400000)
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    Completed: 'bg-green-100 text-green-700 border border-green-300',
    'In Progress': 'bg-blue-100 text-blue-700 border border-blue-300',
    Waiting: 'bg-orange-100 text-orange-600 border border-orange-300',
    Pending: 'bg-gray-100 text-gray-500 border border-gray-300',
    'On Hold': 'bg-yellow-100 text-yellow-700 border border-yellow-300',
    Released: 'bg-purple-100 text-purple-700 border border-purple-300',
    Draft: 'bg-gray-100 text-gray-500 border border-gray-300',
    Planned: 'bg-blue-50 text-blue-600 border border-blue-200',
    Running: 'bg-blue-100 text-blue-700 border border-blue-300',
  }
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${map[status] ?? 'bg-gray-100 text-gray-600'}`}>
      {status}
    </span>
  )
}

function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    High: 'bg-red-100 text-red-600 border border-red-300',
    Critical: 'bg-red-200 text-red-700 border border-red-400',
    Medium: 'bg-yellow-100 text-yellow-600 border border-yellow-300',
    Low: 'bg-gray-100 text-gray-500 border border-gray-300',
  }
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${map[priority] ?? 'bg-gray-100 text-gray-600'}`}>
      {priority}
    </span>
  )
}

const FLOW_STYLE: Record<FlowNodeState | 'unavailable', { circle: string; text: string; label: string }> = {
  not_sent: { circle: 'bg-gray-300 text-gray-600 border-gray-300', text: 'text-gray-500', label: 'Not sent' },
  in_progress: { circle: 'bg-amber-400 text-white border-amber-400', text: 'text-amber-600', label: 'In progress' },
  complete: { circle: 'bg-green-500 text-white border-green-500', text: 'text-green-600', label: 'Complete' },
  short_closed: { circle: 'bg-gray-500 text-white border-gray-500', text: 'text-gray-600', label: 'Short closed' },
  unavailable: { circle: 'bg-white text-gray-400 border-gray-300', text: 'text-gray-400', label: 'Unavailable' },
}

function FlowNode({
  seq, name, flowOp, woQty, onOpen,
}: { seq: number; name: string; flowOp: FlowOperation | null; woQty: number; onOpen: () => void }) {
  const style = FLOW_STYLE[flowOp ? flowOp.state : 'unavailable']
  const q = (n: number) => `${n} Nos`
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Operation ${seq} ${name}: ${style.label}. Open details`}
      className="flex flex-col items-center gap-1 rounded px-1 py-1 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-300"
    >
      <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center font-bold text-sm ${style.circle}`}>
        {seq}
      </div>
      <span className="text-xs text-center text-gray-600 max-w-[96px] leading-tight">{name}</span>
      <span className={`text-xs font-semibold ${style.text}`}>{style.label}</span>
      {flowOp && flowOp.state !== 'not_sent' && (
        <span className="text-[10px] text-gray-500 text-center leading-tight max-w-[110px]">
          {q(flowOp.good_output)} of {q(woQty)} good
          {flowOp.at_vendor > 0 && <><br />At vendor {q(flowOp.at_vendor)}</>}
          {flowOp.pending_qc > 0 && <><br />Pending QC {q(flowOp.pending_qc)}</>}
          {flowOp.rework_pending > 0 && <><br />Rework {q(flowOp.rework_pending)}</>}
        </span>
      )}
    </button>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function WorkOrderOperationsScreen() {
  const router = useRouter()

  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([])
  const [woLoading, setWoLoading] = useState(true)
  const [selectedWO, setSelectedWO] = useState<WorkOrder | null>(null)
  const [routingOps, setRoutingOps] = useState<RoutingOperation[]>([])
  const [executions, setExecutions] = useState<OperationExecution[]>([])
  const [opsLoading, setOpsLoading] = useState(false)
  const [execData, setExecData] = useState<WoExecutionResponse | null>(null)
  const [execLoading, setExecLoading] = useState(false)
  const [execView, setExecView] = useState<WoExecutionView>('none')
  const [activeTab, setActiveTab] = useState('Operations')
  const [noteText, setNoteText] = useState('')
  const [returnTo, setReturnTo] = useState<string | null>(null)
  const [notes, setNotes] = useState<{ id: string; event_at: string; user_name: string | null; details: string | null }[]>([])
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [detailRow, setDetailRow] = useState<TableRow | null>(null)
  const [flow, setFlow] = useState<WoOperationFlow | null>(null)
  const [flowError, setFlowError] = useState<string | null>(null)
  const [routingError, setRoutingError] = useState<string | null>(null)
  const requestedWoRef = useRef<string | null>(null)

  const tabs = ['Operations', 'Materials']

  // ── Fetch work orders list ──────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/work-orders')
        if (!res.ok) return
        const json = await res.json()
        const list: WorkOrder[] = json.workOrders ?? []
        setWorkOrders(list)
        const params = new URLSearchParams(window.location.search)
        const requestedWo = params.get('wo')
        const requestedReturn = params.get('return_to')
        // Only an in-app dashboard path is accepted, so the link cannot send the user elsewhere.
        if (requestedReturn && requestedReturn.startsWith('/dashboard/') && !requestedReturn.startsWith('//')) {
          setReturnTo(requestedReturn)
        }
        const requested = requestedWo ? list.find(w => w.id === requestedWo) : undefined
        if (requested) setSelectedWO(requested)
        else if (list.length > 0) setSelectedWO(list[0])
      } finally {
        setWoLoading(false)
      }
    }
    load()
  }, [])

  // ── Fetch operations for selected WO ───────────────────────────────────────
  const fetchOperations = useCallback(async (wo: WorkOrder) => {
    requestedWoRef.current = wo.id
    setOpsLoading(true)
    setRoutingOps([])
    setExecutions([])
    setFlow(null)
    setFlowError(null)
    setRoutingError(null)
    setDetailRow(null)
    setExecLoading(true)
    try {
      const [routingRes, execRes, summaryRes, flowRes] = await Promise.all([
        fetch(`/api/work-orders/routing-operations?work_order_id=${wo.id}`).catch(() => null),
        fetch(`/api/work-orders/operation-executions?work_order_id=${wo.id}`).catch(() => null),
        fetch(`/api/work-orders/${wo.id}/execution`).catch(() => null),
        fetch(`/api/work-orders/${wo.id}/operation-flow`).catch(() => null),
      ])
      // A slower response for a previously selected Work Order must not overwrite the current one.
      if (requestedWoRef.current !== wo.id) return
      if (summaryRes && summaryRes.ok) {
        setExecData(await summaryRes.json())
      } else {
        setExecData(null)
      }
      if (routingRes && routingRes.ok) {
        const j = await routingRes.json()
        setRoutingOps(j.operations ?? [])
      } else {
        setRoutingError('The fixed operation records for this Work Order could not be loaded.')
      }
      if (execRes && execRes.ok) {
        const j = await execRes.json()
        setExecutions(j.executions ?? [])
      }
      if (flowRes && flowRes.ok) {
        const j = await flowRes.json()
        if (requestedWoRef.current === wo.id) setFlow(j.flow ?? null)
      } else {
        const j = flowRes ? await flowRes.json().catch(() => ({})) : {}
        setFlowError(j.error ?? 'Operation progress could not be loaded.')
      }
    } finally {
      if (requestedWoRef.current === wo.id) {
        setOpsLoading(false)
        setExecLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    if (selectedWO) fetchOperations(selectedWO)
  }, [selectedWO, fetchOperations])

  const loadNotes = useCallback(async (wo: WorkOrder) => {
    try {
      const res = await fetch(`/api/work-orders/${wo.id}/history`)
      if (!res.ok) { setNotes([]); return }
      const json = await res.json()
      const rows = (json.history ?? []).filter((h: any) => h.action === 'Note Added')
      setNotes(rows.reverse())
    } catch {
      setNotes([])
    }
  }, [])

  useEffect(() => {
    setNoteError(null)
    if (selectedWO) loadNotes(selectedWO)
    else setNotes([])
  }, [selectedWO, loadNotes])

  async function addNote() {
    if (!selectedWO || noteBusy) return
    const text = noteText.trim()
    if (!text) { setNoteError('Write a note before adding it.'); return }
    setNoteBusy(true)
    setNoteError(null)
    try {
      const res = await fetch(`/api/work-orders/${selectedWO.id}/history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: text }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { setNoteError(json.error ?? 'The note could not be added.'); return }
      setNoteText('')
      await loadNotes(selectedWO)
    } catch {
      setNoteError('The note could not be added.')
    } finally {
      setNoteBusy(false)
    }
  }

  const notesList = (
    <>
      {noteError && <p role="alert" className="text-xs text-red-600 mb-2">{noteError}</p>}
      {notes.length === 0 ? (
        <p className="text-xs text-gray-400 mb-3">No notes yet.</p>
      ) : (
        <ul className="space-y-2 mb-3 max-h-40 overflow-y-auto">
          {notes.map(n => (
            <li key={n.id} className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700">
              <p className="whitespace-pre-line">{n.details}</p>
              <p className="text-[10px] text-gray-400 mt-0.5">
                {n.user_name ?? 'User'} · {new Date(n.event_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  )

  // ── Build merged rows ───────────────────────────────────────────────────────
  const tableRows: TableRow[] = routingOps.map(r => ({
    routing: r,
    execution: executions.find(e => e.routing_operation_id === r.id || e.seq_no === r.seq_no) ?? null,
  }))

  const flowOpOf = (opId: string) => flow?.operations.find(o => o.id === opId) ?? null
  const detailFlowOp = detailRow ? flowOpOf(detailRow.routing.id) : null
  const dueDays = selectedWO ? daysLeft(selectedWO.target_completion_date) : null
  // Work Order-wide quantities from the real Job Order / GRN / QC records; legacy values when unavailable.
  const derived = execData && execData.execution.applicable ? execData : null
  const completedQty = derived ? derived.execution.completed_qty : selectedWO?.completed_qty ?? 0
  const inProcessQty = derived ? derived.execution.in_process.total : tableRows.filter(r => r.execution?.status === 'In Progress').length
  const pendingQty: number | string = derived ? derived.execution.pending_qty : selectedWO?.balance_qty ?? '-'
  const woStatus = derived ? derived.workOrder.status : selectedWO?.status ?? ''
  const shortClosed = derived?.execution.short_closed === true

  return (
    <div className="min-h-screen bg-gray-50 font-sans">

      {/* ── Breadcrumb + Header ────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-3">
        <div className="text-xs text-gray-500 mb-1">
          Production &nbsp;&rsaquo;&nbsp; Work Orders &nbsp;&rsaquo;&nbsp;
          <span className="font-semibold text-gray-700">Work Order Operations</span>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Work Order Operations</h1>
            <p className="text-sm text-gray-500 mt-0.5">View and manage routing operations for a work order.</p>
          </div>
          <div className="flex items-center gap-2">
            {returnTo && (
              <button
                onClick={() => router.push(returnTo)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 rounded text-gray-700 hover:bg-gray-50"
              >
                <ArrowRight className="w-4 h-4 rotate-180" /> Back to Inventory
              </button>
            )}
            {/* <button className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 rounded text-gray-700 hover:bg-gray-50">
              <Printer className="w-4 h-4" /> Print
            </button> */}
            {/* <button className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 rounded text-gray-700 hover:bg-gray-50">
              <Upload className="w-4 h-4" /> Export
            </button> */}
            <button
              onClick={() => selectedWO && fetchOperations(selectedWO)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 rounded text-gray-700 hover:bg-gray-50"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
          </div>
        </div>
      </div>

      {/* ── Body ──────────────────────────────────────────────────────────── */}
      <div className="flex gap-0 w-full">

        {/* ── Main content ────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 p-4 space-y-4">

          {/* Row 1: WO Selector (dropdown) + WO Details */}
          <div className="flex gap-3">

            {/* Work Order Selector — now a proper <select> */}
            <div className="w-56 bg-white border border-gray-200 rounded shadow-sm flex-shrink-0 p-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Select Work Order</p>
              {woLoading ? (
                <div className="flex items-center gap-2 py-1">
                  <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                  <span className="text-xs text-gray-400">Loading...</span>
                </div>
              ) : (
                <select
                  value={selectedWO?.id ?? ''}
                  onChange={e => {
                    const wo = workOrders.find(w => w.id === e.target.value) ?? null
                    setSelectedWO(wo)
                  }}
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm text-gray-800 bg-white focus:outline-none focus:border-blue-400 cursor-pointer"
                >
                  {workOrders.length === 0 ? (
                    <option value="">No work orders</option>
                  ) : (
                    workOrders.map(wo => (
                      <option key={wo.id} value={wo.id}>
                        {wo.wo_number}{wo.component_name ? ` - ${wo.component_name}` : ''}
                      </option>
                    ))
                  )}
                </select>
              )}
              {selectedWO && (
                <div className="mt-3 space-y-1.5 text-xs border-t border-gray-100 pt-3">
                  {selectedWO.component_code && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Component Code</span>
                      <span className="font-medium text-gray-800">{selectedWO.component_code}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-gray-500">Status</span>
                    <StatusBadge status={woStatus} />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Priority</span>
                    <PriorityBadge priority={selectedWO.priority} />
                  </div>
                </div>
              )}
              <div className="border-t border-gray-200 pt-2 mt-3">
                <button
                  onClick={() => router.push('/dashboard/work-orders')}
                  className="text-xs text-blue-600 hover:underline font-medium"
                >
                  View All
                </button>
              </div>
            </div>

            {/* Work Order Details */}
            <div className="flex-1 bg-white border border-gray-200 rounded shadow-sm p-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Work Order Details</p>
              {selectedWO ? (
                <>
                  {/* Row 1 — identifiers */}
                  <div className="grid grid-cols-5 gap-x-4 gap-y-3 text-sm mb-3">
                    <div>
                      <p className="text-xs text-gray-500">Customer Order No.</p>
                      <p className="font-semibold text-blue-700">{selectedWO.customer_order_no ?? '-'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Component</p>
                      <p className="font-semibold text-gray-800">{selectedWO.component_name ?? '-'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Drawing No.</p>
                      <p className="font-semibold text-gray-800">{selectedWO.drawing_no ?? '-'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Source Type</p>
                      <p className="font-semibold text-gray-800">{selectedWO.source_type ?? '-'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Priority</p>
                      <PriorityBadge priority={selectedWO.priority} />
                    </div>
                  </div>
                  {/* Row 2 — qty + dates + status */}
                  <div className={`grid ${shortClosed ? 'grid-cols-9' : 'grid-cols-8'} gap-x-4 gap-y-1 text-sm border-t border-gray-100 pt-3`}>
                    <div>
                      <p className="text-xs text-gray-500">Qty Ordered</p>
                      {derived ? (
                        <button
                          type="button"
                          onClick={() => setExecView('ordered')}
                          className="font-semibold text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900"
                        >
                          {selectedWO.work_order_qty} Nos
                        </button>
                      ) : (
                        <p className="font-semibold text-gray-800">{selectedWO.work_order_qty} Nos</p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Qty Completed</p>
                      {derived ? (
                        <button
                          type="button"
                          onClick={() => setExecView('completed')}
                          className="font-semibold text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900"
                        >
                          {completedQty} Nos
                        </button>
                      ) : (
                        <p className="font-semibold text-gray-800">{completedQty} Nos</p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Qty In Process</p>
                      {derived ? (
                        <button
                          type="button"
                          onClick={() => setExecView('in_process')}
                          className="font-semibold text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900"
                        >
                          {inProcessQty} Nos
                        </button>
                      ) : (
                        <p className="font-semibold text-gray-800">{inProcessQty} Nos</p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Qty Pending</p>
                      {derived ? (
                        <button
                          type="button"
                          onClick={() => setExecView('pending')}
                          className="font-semibold text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900"
                        >
                          {pendingQty} Nos
                        </button>
                      ) : (
                        <p className="font-semibold text-gray-800">{pendingQty} Nos</p>
                      )}
                    </div>
                    {shortClosed && derived && (
                      <div>
                        <p className="text-xs text-gray-500">Closed Short Qty</p>
                        <p className="font-semibold text-red-600">{derived.execution.closed_short_qty} Nos</p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-gray-500">Planned Start</p>
                      <p className="font-semibold text-gray-800">{fmtDate(selectedWO.planned_start_date)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Planned Completion</p>
                      <p className={`font-semibold text-sm ${dueDays !== null && dueDays <= 3 ? 'text-red-600' : 'text-gray-800'}`}>
                        {fmtDate(selectedWO.target_completion_date)}
                        {dueDays !== null && (
                          <span className="text-[11px] ml-1">
                            ({dueDays > 0 ? `${dueDays} Days Left` : dueDays === 0 ? 'Due Today' : `${Math.abs(dueDays)} Days Overdue`})
                          </span>
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Status</p>
                      <StatusBadge status={woStatus} />
                      {shortClosed && <p className="text-[10px] text-gray-500 mt-0.5">Short Closed</p>}
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">WO Value</p>
                      <p className="font-semibold text-gray-800">{fmtINR(selectedWO.wo_value)}</p>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-sm text-gray-400">Select a work order to view details.</p>
              )}
            </div>
          </div>

          {selectedWO && (
            <WorkOrderExecutionPanel
              woId={selectedWO.id}
              woNumber={selectedWO.wo_number}
              data={execData}
              view={execView}
              onViewChange={setExecView}
              onChanged={() => fetchOperations(selectedWO)}
            />
          )}

          {/* Tabs */}
          <div className="bg-white border border-gray-200 rounded shadow-sm">
            <div className="flex border-b border-gray-200 px-4">
              {tabs.map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-4 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${activeTab === tab
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* ── Operations Tab ──────────────────────────────────────────── */}
            {activeTab === 'Operations' && (
              <div className="p-4">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-blue-700 uppercase tracking-wide">OPERATIONS</h3>
                </div>

                {opsLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                    <span className="ml-2 text-sm text-gray-500">Loading operations...</span>
                  </div>
                ) : tableRows.length === 0 ? (
                  <div className="text-center py-12 text-sm text-gray-400">
                    {!selectedWO
                      ? 'Select a work order to view operations.'
                      : routingError ?? 'No fixed operation records were found for this work order.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-y border-gray-200">
                          <th className="text-left px-2 py-2 font-semibold text-gray-600 whitespace-nowrap">Seq</th>
                          <th className="text-left px-2 py-2 font-semibold text-gray-600 whitespace-nowrap">Operation Code</th>
                          <th className="text-left px-2 py-2 font-semibold text-gray-600 whitespace-nowrap">Operation Name</th>
                          <th className="text-left px-2 py-2 font-semibold text-gray-600 whitespace-nowrap">Work Centre</th>
                          <th className="text-left px-2 py-2 font-semibold text-gray-600 whitespace-nowrap">Std. Time</th>
                          <th className="text-left px-2 py-2 font-semibold text-gray-600 whitespace-nowrap">Setup Time</th>
                          <th className="text-left px-2 py-2 font-semibold text-gray-600 whitespace-nowrap">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tableRows.map((row, idx) => {
                          return (
                            <tr key={row.routing.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                              <td className="px-2 py-2 font-semibold text-gray-700">{row.routing.seq_no}</td>
                              <td className="px-2 py-2 text-blue-600 font-medium">{row.routing.operation_code}</td>
                              <td className="px-2 py-2 text-gray-700 whitespace-nowrap">{row.routing.operation_name}</td>
                              <td className="px-2 py-2 text-gray-600 whitespace-nowrap">{row.routing.work_center_code ?? '-'}</td>
                              <td className="px-2 py-2 text-gray-600 whitespace-nowrap">{row.routing.std_time_min} Min</td>
                              <td className="px-2 py-2 text-gray-600 whitespace-nowrap">{row.routing.setup_time_min} Min</td>
                              <td className="px-2 py-2">
                                <button
                                  type="button"
                                  onClick={() => setDetailRow(row)}
                                  aria-label={`View details of operation ${row.routing.operation_code}`}
                                  title="View operation details"
                                  className="text-gray-400 hover:text-gray-600"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Materials Tab ───────────────────────────────────────────── */}
            {activeTab === 'Materials' && (
              <WorkOrderOperationsMaterials key={selectedWO?.id ?? 'none'} workOrderId={selectedWO?.id ?? null} />
            )}

          </div>

          {/* Operation Flow */}
          {tableRows.length > 0 && (
            <div className="bg-white border border-gray-200 rounded shadow-sm p-4">
              <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-4">OPERATION FLOW (ROUTING)</h3>
              {flowError && <p role="alert" className="text-xs text-red-600 mb-3">{flowError}</p>}
              <div className="flex items-start gap-1 overflow-x-auto pb-2">
                {tableRows.map((row, idx) => (
                  <React.Fragment key={row.routing.id}>
                    <FlowNode
                      seq={row.routing.seq_no}
                      name={row.routing.operation_name}
                      flowOp={flowOpOf(row.routing.id)}
                      woQty={flow?.wo_qty ?? selectedWO?.work_order_qty ?? 0}
                      onOpen={() => setDetailRow(row)}
                    />
                    {idx < tableRows.length - 1 && (
                      <div className="flex items-center self-start mt-4 px-1">
                        <ArrowRight className="w-4 h-4 text-gray-400" />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Row */}
          <div className="grid grid-cols-1 gap-3">
            {/* Attachments + Notes */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-white border border-gray-200 rounded shadow-sm p-4">
                <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-3">ATTACHMENTS</h3>
                <p className="text-xs text-gray-400 text-center py-3">No attachments.</p>
                <button
                  type="button"
                  onClick={() => { if (selectedWO) router.push(`/dashboard/work-orders/${selectedWO.id}`) }}
                  disabled={!selectedWO}
                  className="mt-1 text-xs text-blue-600 hover:underline font-medium disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline"
                >
                  View All Attachments
                </button>
              </div>
              <div className="bg-white border border-gray-200 rounded shadow-sm p-4">
                <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-3">NOTES</h3>
                {notesList}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={e => setNoteText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) addNote() }}
                    placeholder="Write a note..."
                    className="flex-1 text-xs border border-gray-300 rounded px-2 py-1.5 text-gray-700 focus:outline-none focus:border-blue-400"
                  />
                  <button
                    type="button"
                    onClick={addNote}
                    disabled={!selectedWO || noteBusy}
                    className="px-3 py-1.5 bg-blue-600 text-white text-xs rounded hover:bg-blue-700 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {noteBusy ? 'Adding...' : 'Add Note'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {detailRow && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Operation details"
            onClick={() => setDetailRow(null)}
          >
            <div className="bg-white rounded shadow-lg w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5" onClick={e => e.stopPropagation()}>
              <h3 className="text-sm font-bold text-gray-900 mb-3">
                Operation {detailRow.routing.seq_no} - {detailRow.routing.operation_code} {detailRow.routing.operation_name}
              </h3>
              <div className="space-y-1.5 text-xs">
                {([
                  ['Work Centre', detailRow.routing.work_center_code ?? '-'],
                  ['Std. Time', `${detailRow.routing.std_time_min} Min`],
                  ['Setup Time', `${detailRow.routing.setup_time_min} Min`],
                  ['Operator', detailRow.execution?.operator_name ?? '-'],
                  ['Machine', detailRow.execution?.machine_name ?? '-'],
                ] as [string, string][]).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <span className="text-gray-500">{label}</span>
                    <span className="font-semibold text-gray-800 text-right whitespace-pre-line">{value}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 border-t border-gray-200 pt-3">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Job Orders for this operation</h4>
                {flowError ? (
                  <p role="alert" className="text-xs text-red-600">{flowError}</p>
                ) : !detailFlowOp ? (
                  <p className="text-xs text-gray-400">Job Order details are not available.</p>
                ) : detailFlowOp.job_orders.length === 0 ? (
                  <p className="text-xs text-gray-500">No Job Order has been created for this operation yet.</p>
                ) : (
                  <div className="space-y-3">
                    {detailFlowOp.job_orders.map(jo => (
                      <div key={jo.id} className="border border-gray-200 rounded p-3 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => router.push(`/dashboard/job-order/${jo.id}`)}
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            {jo.jo_number ?? 'Job Order'}
                          </button>
                          {jo.is_replacement && (
                            <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold">Replacement Job Order</span>
                          )}
                        </div>
                        {([
                          ['Vendor', jo.vendor ?? '-'],
                          ['Status', jo.status],
                          ['Qty sent', jo.sent ? `${jo.sent_qty} Nos` : 'Not sent'],
                          ['Qty at vendor', jo.sent ? `${jo.at_vendor_qty} Nos` : '-'],
                        ] as [string, string][]).map(([label, value]) => (
                          <div key={label} className="flex justify-between gap-4">
                            <span className="text-gray-500">{label}</span>
                            <span className="font-semibold text-gray-800 text-right">{value}</span>
                          </div>
                        ))}
                        {jo.rework_sendings.length > 0 && (
                          <div className="pt-1">
                            <p className="text-gray-500">Rework sendings</p>
                            {jo.rework_sendings.map((r, i) => (
                              <p key={`${r.reference ?? 'rw'}-${i}`} className="text-gray-800">
                                {r.reference ?? 'Rework'} - {r.qty} Nos
                              </p>
                            ))}
                          </div>
                        )}
                        {jo.returns.length > 0 && (
                          <div className="pt-1 space-y-2">
                            <p className="text-gray-500">Returns</p>
                            {jo.returns.map(ret => (
                              <div key={ret.key} className="bg-gray-50 rounded p-2 space-y-0.5">
                                <p className="font-semibold text-gray-800">
                                  {ret.grn_number ?? 'GRN'}
                                  {ret.rework_reference ? ` (Rework ${ret.rework_reference})` : ''}
                                </p>
                                <p className="text-gray-700">Returned: {ret.received_qty} Nos</p>
                                {ret.qc_required ? (
                                  ret.qc_resolved ? (
                                    <p className="text-gray-700">
                                      QC: Accepted {ret.accepted_qty ?? 0} - Rework {ret.rework_qty ?? 0} - Non-reusable {ret.non_reusable_qty ?? 0}
                                    </p>
                                  ) : (
                                    <p className="text-gray-700">QC pending: {ret.pending_qc_qty} Nos</p>
                                  )
                                ) : (
                                  <p className="text-gray-500">No QC required</p>
                                )}
                                <p className="text-gray-700">
                                  {detailFlowOp.is_final ? 'Ready for Stores' : 'Available for next operation'}: {ret.available_qty} Nos
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setDetailRow(null)}
                  className="px-3 py-1.5 border border-gray-300 text-gray-700 text-xs rounded hover:bg-gray-50 font-medium"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Right Sidebar ────────────────────────────────────────────────── */}
        <div className="w-64 flex-shrink-0 p-4 space-y-4 border-l border-gray-200 bg-white">

          {/* Work Order Summary */}
          <div>
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-3">WORK ORDER SUMMARY</h3>
            {selectedWO ? (
              <div className="space-y-1.5 text-xs">
                {([
                  ['Work Order No.', selectedWO.wo_number],
                  ['Component', selectedWO.component_name ?? '-'],
                  ['Qty Ordered', `${selectedWO.work_order_qty} Nos`],
                  ['Qty Completed', `${completedQty} Nos`],
                  ['Qty In Process', `${inProcessQty} Nos`],
                  ['Qty Pending', `${pendingQty} Nos`],
                  ['Start Date', fmtDate(selectedWO.planned_start_date)],
                ] as [string, string][]).map(([label, value]) => (
                  <div key={label} className="flex justify-between">
                    <span className="text-gray-500">{label}</span>
                    <span className="font-semibold text-gray-800 text-right">{value}</span>
                  </div>
                ))}
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Due Date</span>
                  <span className={`font-semibold text-right text-xs ${dueDays !== null && dueDays <= 3 ? 'text-red-600' : 'text-gray-800'}`}>
                    {fmtDate(selectedWO.target_completion_date)}
                    {dueDays !== null && (
                      <span className="ml-1">
                        ({dueDays > 0 ? `${dueDays} Days Left` : dueDays === 0 ? 'Due Today' : `${Math.abs(dueDays)} Days Overdue`})
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Status</span>
                  <StatusBadge status={woStatus} />
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Priority</span>
                  <PriorityBadge priority={selectedWO.priority} />
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-400">Select a work order.</p>
            )}
          </div>

          {derived && execData?.shortClose.visible && <div className="border-t border-gray-200" />}

          {/* Quick Actions — only the Close Without Replacement action remains */}
          <div className={derived && execData?.shortClose.visible ? '' : 'hidden'}>
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-3">QUICK ACTIONS</h3>
            <div className="grid grid-cols-2 gap-2">
              {/* <button className="flex items-center gap-1.5 px-2 py-1.5 border border-blue-300 text-blue-600 rounded text-[11px] font-medium hover:bg-blue-50">
                <Building2 className="w-3.5 h-3.5 flex-shrink-0" /> Assign WC
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-blue-300 text-blue-600 rounded text-[11px] font-medium hover:bg-blue-50">
                <UserPlus className="w-3.5 h-3.5 flex-shrink-0" /> Assign Operator
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-yellow-300 text-yellow-700 rounded text-[11px] font-medium hover:bg-yellow-50">
                <RotateCcw className="w-3.5 h-3.5 flex-shrink-0" /> Reschedule
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-green-300 text-green-700 rounded text-[11px] font-medium hover:bg-green-50">
                <Play className="w-3.5 h-3.5 flex-shrink-0" /> Start Operation
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-orange-300 text-orange-600 rounded text-[11px] font-medium hover:bg-orange-50">
                <PauseCircle className="w-3.5 h-3.5 flex-shrink-0" /> Pause Operation
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-green-400 text-green-700 rounded text-[11px] font-medium hover:bg-green-50">
                <CheckSquare className="w-3.5 h-3.5 flex-shrink-0" /> Complete Op.
              </button> */}
              {derived && execData?.shortClose.visible && (
                <button
                  disabled={!execData.shortClose.allowed}
                  title={execData.shortClose.allowed ? undefined : execData.shortClose.blockers[0]}
                  onClick={() => setExecView('close')}
                  className="flex items-center gap-1.5 px-2 py-1.5 border border-red-300 text-red-600 rounded text-[11px] font-medium hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed col-span-2"
                >
                  <XCircle className="w-3.5 h-3.5 flex-shrink-0" /> Close Without Replacement
                </button>
              )}
              {/* <button className="flex items-center gap-1.5 px-2 py-1.5 border border-gray-300 text-gray-600 rounded text-[11px] font-medium hover:bg-gray-50">
                <Building2 className="w-3.5 h-3.5 flex-shrink-0" /> View WC
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-orange-300 text-orange-600 rounded text-[11px] font-medium hover:bg-orange-50 col-span-1">
                <Square className="w-3.5 h-3.5 flex-shrink-0" /> Hold WO
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-red-300 text-red-500 rounded text-[11px] font-medium hover:bg-red-50">
                <XCircle className="w-3.5 h-3.5 flex-shrink-0" /> Cancel WO
              </button> */}
              {/* <button className="flex items-center gap-1.5 px-2 py-1.5 border border-gray-300 text-gray-600 rounded text-[11px] font-medium hover:bg-gray-50">
                <History className="w-3.5 h-3.5 flex-shrink-0" /> Op. History
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-purple-300 text-purple-600 rounded text-[11px] font-medium hover:bg-purple-50">
                <BarChart2 className="w-3.5 h-3.5 flex-shrink-0" /> View WIP
              </button>
              <button className="flex items-center gap-1.5 px-2 py-1.5 border border-gray-300 text-gray-600 rounded text-[11px] font-medium hover:bg-gray-50">
                <FileText className="w-3.5 h-3.5 flex-shrink-0" /> Print Routing
              </button> */}
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
