'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  RefreshCw, Play, Pause, CheckCircle, AlertTriangle,
  Plus, Eye, Wrench, FileText, RotateCcw, Monitor,
  StickyNote, MoreHorizontal, ArrowRight, ChevronRight,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface WorkOrder {
  id: string
  wo_number: string
  component_name: string
  component_code: string
  drawing_no: string
  priority: string
  target_completion_date: string
  routing_code: string
  status: string
  work_order_qty: number
  completed_qty: number
  rejected_qty: number
  qc_required: string
}

// Unified operation row — from routing ops OR executions
interface OperationRow {
  id: string
  source: 'routing' | 'execution'
  seq_no: number
  operation_code: string
  operation_name: string
  work_center_code: string
  machine_name: string
  operator_name: string
  planned_start: string
  planned_finish: string
  actual_start: string
  actual_finish: string
  status: string
  progress_pct: number
  completed_qty: number
  rejected_qty: number
}

interface WipSession {
  id: string
  work_order_id: string
  execution_id: string
  operation_no: number
  operation_name: string
  work_center_code: string
  machine_name: string
  operator_name: string
  shift: string
  session_date: string
  operation_started_at: string
  operation_paused_at: string
  session_status: string
  elapsed_seconds: number
  good_qty: number
  rejected_qty: number
  balance_qty: number
  qc_required: boolean
  inspection_status: string
  rework_qty: number
  reject_reason: string
  next_target_qty: number
  next_target_time: string
  last_count_at: string
  last_updated_by: string
  sent_to_qc: boolean
}

interface Material {
  id: string
  material_code: string
  material_name: string
  required_qty: number
  issued_qty: number
  consumed_qty: number
  balance_qty: number
  uom: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null) {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function fmtDateTime(d: string | null) {
  if (!d) return '-'
  return new Date(d).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

function fmtTime(d: string | null) {
  if (!d) return '--:-- --'
  return new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
}

function fmtElapsed(secs: number) {
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function statusBadge(status: string) {
  const map: Record<string, string> = {
    'Completed':   'bg-green-100 text-green-700 border border-green-300',
    'In Progress': 'bg-blue-100 text-blue-700 border border-blue-300',
    'Waiting':     'bg-orange-100 text-orange-700 border border-orange-300',
    'Pending':     'bg-gray-100 text-gray-500 border border-gray-300',
    'On Hold':     'bg-red-100 text-red-700 border border-red-300',
    'Paused':      'bg-yellow-100 text-yellow-700 border border-yellow-300',
  }
  return map[status] ?? 'bg-gray-100 text-gray-500 border border-gray-300'
}

function priorityBadge(p: string) {
  if (p === 'High' || p === 'Critical')
    return 'bg-red-100 text-red-700 font-semibold text-xs px-2 py-0.5 rounded'
  if (p === 'Medium')
    return 'bg-orange-100 text-orange-700 font-semibold text-xs px-2 py-0.5 rounded'
  return 'bg-green-100 text-green-700 font-semibold text-xs px-2 py-0.5 rounded'
}

const SHIFTS = [
  'A (06:00 AM - 02:00 PM)',
  'B (02:00 PM - 10:00 PM)',
  'C (10:00 PM - 06:00 AM)',
]

// ─── Donut Chart ──────────────────────────────────────────────────────────────

function DonutChart({ pct }: { pct: number }) {
  const r = 38
  const circ = 2 * Math.PI * r
  const filled = (Math.min(100, Math.max(0, pct)) / 100) * circ
  return (
    <svg width="100" height="100" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r={r} fill="none" stroke="#e5e7eb" strokeWidth="10" />
      <circle
        cx="50" cy="50" r={r} fill="none"
        stroke="#22c55e" strokeWidth="10"
        strokeDasharray={`${filled} ${circ}`}
        strokeLinecap="round"
        transform="rotate(-90 50 50)"
      />
      <text x="50" y="46" textAnchor="middle" fontSize="14" fontWeight="700" fill="#111827">{pct}%</text>
      <text x="50" y="61" textAnchor="middle" fontSize="8" fill="#6b7280">Progress</text>
    </svg>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function WIPProductionScreen() {
  const router = useRouter()

  // ── Filter state ─────────────────────────────────────────────────────────────
  const [workOrders, setWorkOrders]         = useState<WorkOrder[]>([])
  const [selectedWOId, setSelectedWOId]     = useState('')
  const [selectedWO, setSelectedWO]         = useState<WorkOrder | null>(null)
  const [operations, setOperations]         = useState<OperationRow[]>([])
  const [selectedOpId, setSelectedOpId]     = useState('')
  const [selectedOp, setSelectedOp]         = useState<OperationRow | null>(null)
  const [selectedWC, setSelectedWC]         = useState('')
  const [selectedMachine, setSelectedMachine] = useState('')
  const [selectedShift, setSelectedShift]   = useState(SHIFTS[0])
  const [selectedDate, setSelectedDate]     = useState(new Date().toISOString().split('T')[0])

  // ── Session state ─────────────────────────────────────────────────────────────
  const [session, setSession]               = useState<WipSession | null>(null)
  const [allSessions, setAllSessions]       = useState<WipSession[]>([])
  const [goodQty, setGoodQty]               = useState(0)
  const [rejectedQty, setRejectedQty]       = useState(0)
  const [materials, setMaterials]           = useState<Material[]>([])
  const [saving, setSaving]                 = useState(false)
  const [loadingOps, setLoadingOps]         = useState(false)

  // ── Timer ──────────────────────────────────────────────────────────────────
  const [elapsed, setElapsed]               = useState(0)
  const [timerRunning, setTimerRunning]     = useState(false)
  const timerRef                            = useRef<NodeJS.Timeout | null>(null)

  // ── 1. Fetch Work Orders on mount ─────────────────────────────────────────
  useEffect(() => {
    fetch('/api/work-orders')
      .then(r => r.ok ? r.json() : null)
      .then(json => { if (json?.workOrders) setWorkOrders(json.workOrders) })
      .catch(() => {})
  }, [])

  // ── 2. When WO selected — fetch operations + sessions + materials ─────────
  useEffect(() => {
    if (!selectedWOId) {
      setSelectedWO(null); setOperations([]); setSelectedOpId('')
      setSelectedOp(null); setSession(null); setAllSessions([])
      setMaterials([]); setElapsed(0); setTimerRunning(false)
      return
    }

    const wo = workOrders.find(w => w.id === selectedWOId) ?? null
    setSelectedWO(wo)
    setSelectedOpId('')
    setSelectedOp(null)
    setSession(null)
    setAllSessions([])
    setMaterials([])
    setElapsed(0)
    setTimerRunning(false)

    setLoadingOps(true)

    // Fetch executions first; if empty fall back to routing ops
    fetch(`/api/work-orders/operation-executions?work_order_id=${selectedWOId}`)
      .then(r => r.ok ? r.json() : { executions: [] })
      .then(async (json) => {
        const execs: OperationRow[] = (json.executions ?? []).map((e: any) => ({
          id: e.id,
          source: 'execution' as const,
          seq_no: e.seq_no ?? 0,
          operation_code: e.operation_code ?? '',
          operation_name: e.operation_name ?? '',
          work_center_code: e.work_center_code ?? '',
          machine_name: e.machine_name ?? '',
          operator_name: e.operator_name ?? '',
          planned_start: e.planned_start ?? '',
          planned_finish: e.planned_finish ?? '',
          actual_start: e.actual_start ?? '',
          actual_finish: e.actual_finish ?? '',
          status: e.status ?? 'Pending',
          progress_pct: e.progress_pct ?? 0,
          completed_qty: e.completed_qty ?? 0,
          rejected_qty: e.rejected_qty ?? 0,
        }))

        if (execs.length > 0) {
          setOperations(execs)
        } else {
          // Fall back: load from routing operations table
          const rRes = await fetch(`/api/work-orders/routing-operations?work_order_id=${selectedWOId}`)
          const rJson = rRes.ok ? await rRes.json() : { operations: [] }
          const routing: OperationRow[] = (rJson.operations ?? []).map((r: any) => ({
            id: r.id,
            source: 'routing' as const,
            seq_no: r.seq_no ?? 0,
            operation_code: r.operation_code ?? '',
            operation_name: r.operation_name ?? '',
            work_center_code: r.work_center_code ?? '',
            machine_name: r.machine_name ?? '',
            operator_name: '',
            planned_start: '',
            planned_finish: '',
            actual_start: '',
            actual_finish: '',
            status: 'Pending',
            progress_pct: 0,
            completed_qty: 0,
            rejected_qty: 0,
          }))
          setOperations(routing)
        }
        setLoadingOps(false)
      })
      .catch(() => setLoadingOps(false))

    // Fetch all sessions for this WO today
    fetch(`/api/wip/sessions?work_order_id=${selectedWOId}&session_date=${selectedDate}`)
      .then(r => r.ok ? r.json() : { sessions: [] })
      .then(json => {
        const sessions: WipSession[] = json.sessions ?? []
        setAllSessions(sessions)
        // If there's an active/paused session for today, restore it
        const active = sessions.find(s =>
          s.session_status === 'In Progress' || s.session_status === 'Paused'
        ) ?? sessions[0] ?? null
        if (active) {
          setSession(active)
          setGoodQty(active.good_qty ?? 0)
          setRejectedQty(active.rejected_qty ?? 0)
          setElapsed(active.elapsed_seconds ?? 0)
          setSelectedOpId(active.execution_id ?? '')
          if (active.session_status === 'In Progress') setTimerRunning(true)
        }
      })
      .catch(() => {})

    // Fetch materials for this WO
    fetch(`/api/wip/materials?work_order_id=${selectedWOId}`)
      .then(r => r.ok ? r.json() : { materials: [] })
      .then(json => { setMaterials(json.materials ?? []) })
      .catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWOId, workOrders])

  // ── 3. When operation selected ────────────────────────────────────────────
  useEffect(() => {
    if (!selectedOpId) { setSelectedOp(null); return }
    const op = operations.find(o => o.id === selectedOpId) ?? null
    setSelectedOp(op)
    if (op) {
      setSelectedWC(op.work_center_code ?? '')
      setSelectedMachine(op.machine_name ?? '')
    }
    // If there's a saved session for this specific operation, load it
    if (selectedOpId) {
      const opSession = allSessions.find(s => s.execution_id === selectedOpId) ?? null
      if (opSession) {
        setSession(opSession)
        setGoodQty(opSession.good_qty ?? 0)
        setRejectedQty(opSession.rejected_qty ?? 0)
        setElapsed(opSession.elapsed_seconds ?? 0)
        if (opSession.session_status === 'In Progress') setTimerRunning(true)
        else setTimerRunning(false)
      } else {
        // No session for this specific op yet — clear timer/session
        setSession(null)
        setGoodQty(0)
        setRejectedQty(0)
        setElapsed(0)
        setTimerRunning(false)
      }
    }
  }, [selectedOpId, operations, allSessions])

  // ── 4. Timer ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (timerRunning) {
      timerRef.current = setInterval(() => setElapsed(prev => prev + 1), 1000)
    } else {
      if (timerRef.current) clearInterval(timerRef.current)
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [timerRunning])

  // ── Session Actions ────────────────────────────────────────────────────────

  const handleStart = useCallback(async () => {
    if (!selectedWOId || !selectedOpId) {
      alert('Please select a Work Order and Operation first.')
      return
    }
    setSaving(true)
    const now = new Date().toISOString()
    try {
      if (session && (session.session_status === 'Paused' || session.session_status === 'In Progress')) {
        // Resume existing session
        const r = await fetch(`/api/wip/sessions/${session.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_status: 'In Progress', operation_resumed_at: now }),
        })
        const json = await r.json()
        if (json.session) {
          setSession(json.session)
          setAllSessions(prev => prev.map(s => s.id === json.session.id ? json.session : s))
        }
      } else {
        // Create new session for this operation
        const r = await fetch('/api/wip/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            work_order_id: selectedWOId,
            execution_id: selectedOpId,
            wo_number: selectedWO?.wo_number,
            operation_no: selectedOp?.seq_no,
            operation_name: selectedOp?.operation_name,
            work_center_code: selectedWC || selectedOp?.work_center_code,
            machine_name: selectedMachine || selectedOp?.machine_name,
            shift: selectedShift,
            session_date: selectedDate,
            session_status: 'In Progress',
            operation_started_at: now,
            good_qty: 0,
            rejected_qty: 0,
            balance_qty: selectedWO?.work_order_qty ?? 0,
            qc_required: selectedWO?.qc_required === 'Yes',
          }),
        })
        const json = await r.json()
        if (json.session) {
          setSession(json.session)
          setAllSessions(prev => [json.session, ...prev])
        }
      }
      setTimerRunning(true)
    } finally {
      setSaving(false)
    }
  }, [selectedWOId, selectedOpId, session, selectedWO, selectedOp, selectedWC, selectedMachine, selectedShift, selectedDate])

  const handlePause = useCallback(async () => {
    // Stop timer locally immediately regardless of session state
    setTimerRunning(false)
    if (!session) return
    setSaving(true)
    try {
      const r = await fetch(`/api/wip/sessions/${session.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_status: 'Paused',
          operation_paused_at: new Date().toISOString(),
          elapsed_seconds: elapsed,
        }),
      })
      const json = await r.json()
      if (json.session) {
        setSession(json.session)
        setAllSessions(prev => prev.map(s => s.id === json.session.id ? json.session : s))
      }
    } finally {
      setSaving(false)
    }
  }, [session, elapsed])

  const handleComplete = useCallback(async () => {
    // Stop timer locally immediately regardless of session state
    setTimerRunning(false)
    if (!session) return
    setSaving(true)
    try {
      const r = await fetch(`/api/wip/sessions/${session.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_status: 'Completed',
          operation_completed_at: new Date().toISOString(),
          elapsed_seconds: elapsed,
          good_qty: goodQty,
          rejected_qty: rejectedQty,
          last_count_at: new Date().toISOString(),
        }),
      })
      const json = await r.json()
      if (json.session) {
        setSession(json.session)
        setAllSessions(prev => prev.map(s => s.id === json.session.id ? json.session : s))
      }
    } finally {
      setSaving(false)
    }
  }, [session, elapsed, goodQty, rejectedQty])

  const handleSaveCount = useCallback(async () => {
    if (!selectedWOId || !selectedOpId) {
      alert('Please select a Work Order and Operation first.')
      return
    }
    setSaving(true)
    try {
      let activeSession = session

      // Create a session on-the-fly if none exists yet
      if (!activeSession) {
        const r = await fetch('/api/wip/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            work_order_id:   selectedWOId,
            execution_id:    selectedOpId,
            wo_number:       selectedWO?.wo_number,
            operation_no:    selectedOp?.seq_no,
            operation_name:  selectedOp?.operation_name,
            work_center_code: selectedWC || selectedOp?.work_center_code,
            machine_name:    selectedMachine || selectedOp?.machine_name,
            shift:           selectedShift,
            session_date:    selectedDate,
            session_status:  'Pending',
            good_qty:        goodQty,
            rejected_qty:    rejectedQty,
            balance_qty:     Math.max(0, (selectedWO?.work_order_qty ?? 0) - goodQty - rejectedQty),
            last_count_at:   new Date().toISOString(),
            qc_required:     selectedWO?.qc_required === 'Yes',
          }),
        })
        const json = await r.json()
        if (json.session) {
          activeSession = json.session
          setSession(json.session)
          setAllSessions(prev => [json.session, ...prev])
        }
      } else {
        // Update existing session
        const r = await fetch(`/api/wip/sessions/${activeSession.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            good_qty:     goodQty,
            rejected_qty: rejectedQty,
            balance_qty:  Math.max(0, (selectedWO?.work_order_qty ?? 0) - goodQty - rejectedQty),
            last_count_at: new Date().toISOString(),
          }),
        })
        const json = await r.json()
        if (json.session) {
          setSession(json.session)
          setAllSessions(prev => prev.map(s => s.id === json.session.id ? json.session : s))
        }
      }
    } finally {
      setSaving(false)
    }
  }, [session, goodQty, rejectedQty, selectedWO, selectedWOId, selectedOpId, selectedOp, selectedWC, selectedMachine, selectedShift, selectedDate])

  const handleSendToQC = useCallback(async () => {
    if (!session) return
    setSaving(true)
    try {
      const r = await fetch(`/api/wip/sessions/${session.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sent_to_qc: true, inspection_status: 'Pending' }),
      })
      const json = await r.json()
      if (json.session) {
        setSession(json.session)
        setAllSessions(prev => prev.map(s => s.id === json.session.id ? json.session : s))
      }
    } finally {
      setSaving(false)
    }
  }, [session])

  const handleRefresh = useCallback(() => {
    const cur = selectedWOId
    setSelectedWOId('')
    setTimeout(() => setSelectedWOId(cur), 50)
  }, [selectedWOId])

  // ── Derived values ─────────────────────────────────────────────────────────

  const totalQty      = selectedWO?.work_order_qty ?? 0
  // Aggregate completed/rejected across all sessions for this WO
  const totalGood     = allSessions.reduce((acc, s) => acc + (s.good_qty ?? 0), 0)
  const totalRejected = allSessions.reduce((acc, s) => acc + (s.rejected_qty ?? 0), 0)
  const balQty        = Math.max(0, totalQty - totalGood - totalRejected)
  const progressPct   = totalQty > 0 ? Math.round((totalGood / totalQty) * 100) : 0
  const sessionBalance = Math.max(0, totalQty - goodQty - rejectedQty)

  const sessionStatus = session?.session_status ?? 'Not Started'
  const isRunning     = sessionStatus === 'In Progress'
  const isPaused      = sessionStatus === 'Paused'
  const isDone        = sessionStatus === 'Completed'

  const uniqueWCs      = [...new Set(operations.map(o => o.work_center_code).filter(Boolean))]
  const uniqueMachines = [...new Set(
    (selectedWC
      ? operations.filter(o => o.work_center_code === selectedWC)
      : operations
    ).map(o => o.machine_name).filter(Boolean)
  )]

  // Session map keyed by operation id for history
  const sessionByOpId = allSessions.reduce<Record<string, WipSession>>((acc, s) => {
    if (s.execution_id) acc[s.execution_id] = s
    return acc
  }, {})

  return (
    <div className="min-h-screen bg-gray-50 font-sans">

      {/* ── Header ── */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">WIP / Production Execution</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Live tracking of work order operations and production progress on shop floor.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 rounded text-gray-600 hover:bg-gray-50">
              <span className="text-xs font-bold">?</span> Help
            </button>
            <button className="p-1.5 border border-gray-300 rounded text-gray-600 hover:bg-gray-50">
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Filter Bar ── */}
      <div className="bg-white border-b border-gray-200 px-6 py-3">
        <div className="flex items-end gap-3 flex-wrap">

          {/* Work Order */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Work Order</label>
            <select
              value={selectedWOId}
              onChange={e => setSelectedWOId(e.target.value)}
              className="border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[140px]"
            >
              <option value="">Select WO</option>
              {workOrders.map(wo => (
                <option key={wo.id} value={wo.id}>{wo.wo_number}</option>
              ))}
            </select>
          </div>

          {/* Operation — populated from selected WO's operations */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Operation</label>
            <select
              value={selectedOpId}
              onChange={e => setSelectedOpId(e.target.value)}
              disabled={operations.length === 0}
              className="border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[150px] disabled:opacity-60"
            >
              <option value="">{loadingOps ? 'Loading…' : 'Select Operation'}</option>
              {operations.map(op => (
                <option key={op.id} value={op.id}>{op.operation_name}</option>
              ))}
            </select>
          </div>

          {/* Work Centre — filtered to selected WO */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Work Centre</label>
            <select
              value={selectedWC}
              onChange={e => { setSelectedWC(e.target.value); setSelectedMachine('') }}
              disabled={uniqueWCs.length === 0}
              className="border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[130px] disabled:opacity-60"
            >
              <option value="">All WC</option>
              {uniqueWCs.map(wc => <option key={wc} value={wc}>{wc}</option>)}
            </select>
          </div>

          {/* Machine — filtered to selected WC */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Machine</label>
            <select
              value={selectedMachine}
              onChange={e => setSelectedMachine(e.target.value)}
              disabled={uniqueMachines.length === 0}
              className="border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[120px] disabled:opacity-60"
            >
              <option value="">All Machines</option>
              {uniqueMachines.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          {/* Shift */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Shift</label>
            <select
              value={selectedShift}
              onChange={e => setSelectedShift(e.target.value)}
              className="border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[200px]"
            >
              {SHIFTS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Date */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              className="border border-gray-300 rounded px-2.5 py-1.5 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Refresh */}
          <button
            onClick={handleRefresh}
            className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 transition-colors ml-auto"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="p-6 space-y-4">

        {/* ── Row 1: WO Details | Current Operation | Timer & Status ── */}
        <div className="grid grid-cols-3 gap-4">

          {/* Work Order Details */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Work Order Details</h3>
            {selectedWO ? (
              <>
                <div className="grid grid-cols-4 gap-x-3 gap-y-2 mb-3">
                  <div>
                    <p className="text-xs text-gray-500">WO No.</p>
                    <p className="text-sm font-bold text-blue-600">{selectedWO.wo_number}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Component</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedWO.component_name || '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Drawing No.</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedWO.drawing_no || '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Qty Ordered</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedWO.work_order_qty} Nos</p>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-x-3 gap-y-2">
                  <div>
                    <p className="text-xs text-gray-500">Priority</p>
                    <span className={priorityBadge(selectedWO.priority)}>{selectedWO.priority}</span>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Due Date</p>
                    <p className="text-sm font-semibold text-gray-800">{fmtDate(selectedWO.target_completion_date)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Routing</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedWO.routing_code || '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Status</p>
                    <span className={`text-xs px-2 py-0.5 rounded font-medium ${statusBadge(selectedWO.status)}`}>
                      {selectedWO.status}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-gray-400 italic">Select a work order to view details.</p>
            )}
          </div>

          {/* Current Operation */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Current Operation</h3>
            {selectedOp ? (
              <>
                <div className="grid grid-cols-4 gap-x-3 gap-y-2 mb-3">
                  <div>
                    <p className="text-xs text-gray-500">Operation No.</p>
                    <p className="text-sm font-bold text-gray-800">{selectedOp.seq_no}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Operation</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedOp.operation_name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Work Centre</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedOp.work_center_code || '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Machine</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedOp.machine_name || selectedMachine || '-'}</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-x-3 gap-y-2">
                  <div>
                    <p className="text-xs text-gray-500">Planned Start</p>
                    <p className="text-xs font-semibold text-gray-800">{fmtDateTime(selectedOp.planned_start)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Planned End</p>
                    <p className="text-xs font-semibold text-gray-800">{fmtDateTime(selectedOp.planned_finish)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Operator</p>
                    <p className="text-sm font-semibold text-gray-800">{selectedOp.operator_name || session?.operator_name || '-'}</p>
                  </div>
                  <div className="col-span-3">
                    <p className="text-xs text-gray-500">Status</p>
                    <span className={`text-xs px-2 py-0.5 rounded font-medium ${statusBadge(session?.session_status ?? selectedOp.status)}`}>
                      {session?.session_status ?? selectedOp.status}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-gray-400 italic">
                {selectedWO ? 'Select an operation from the dropdown above.' : 'Select a work order first.'}
              </p>
            )}
          </div>

          {/* Timer & Status */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Timer &amp; Status</h3>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <p className="text-xs text-gray-500 mb-1">Operation Started At</p>
                <p className="text-xl font-bold text-gray-900">
                  {session?.operation_started_at ? fmtTime(session.operation_started_at) : '--:-- --'}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-1">Elapsed Time</p>
                <p className="text-xl font-bold text-gray-900">{fmtElapsed(elapsed)}</p>
              </div>
            </div>
            {/* Status indicator */}
            {selectedOpId && (
              <div className="mb-3">
                <span className={`text-xs px-2 py-1 rounded font-medium ${statusBadge(sessionStatus)}`}>
                  {sessionStatus}
                </span>
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={handlePause}
                disabled={!timerRunning || saving}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-orange-400 text-orange-600 text-sm rounded hover:bg-orange-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Pause className="w-3.5 h-3.5" /> Pause
              </button>
              <button
                onClick={handleStart}
                disabled={saving || timerRunning}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-blue-400 text-blue-600 text-sm rounded hover:bg-blue-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Play className="w-3.5 h-3.5" /> {isPaused ? 'Resume' : 'Start'}
              </button>
              <button
                onClick={handleComplete}
                disabled={(!timerRunning && !isPaused) || isDone || saving}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-green-400 text-green-600 text-sm rounded hover:bg-green-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <CheckCircle className="w-3.5 h-3.5" /> Complete
              </button>
            </div>
            {!selectedOpId && selectedWOId && (
              <p className="text-xs text-amber-600 mt-2 text-center">
                Select an operation above to start tracking.
              </p>
            )}
          </div>
        </div>

        {/* ── Row 2: Production Summary | Production Count ── */}
        <div className="grid grid-cols-2 gap-4">

          {/* Production Summary */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Production Summary</h3>
            <div className="flex items-center gap-6">
              <DonutChart pct={progressPct} />
              <div className="flex-1">
                <div className="grid grid-cols-4 gap-3 mb-3">
                  {[
                    { label: 'Required Qty',  val: `${totalQty} Nos`,      color: 'text-gray-800' },
                    { label: 'Completed Qty', val: `${totalGood} Nos`,     color: 'text-gray-800' },
                    { label: 'Rejected Qty',  val: `${totalRejected} Nos`, color: 'text-red-600'  },
                    { label: 'Balance Qty',   val: `${balQty} Nos`,        color: 'text-gray-800' },
                  ].map(item => (
                    <div key={item.label}>
                      <p className="text-xs text-gray-500">{item.label}</p>
                      <p className={`text-sm font-bold ${item.color}`}>{item.val}</p>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <div>
                    <div className="flex justify-between text-xs text-gray-500 mb-0.5">
                      <span>Good Quantity</span>
                      <span className="font-semibold text-green-600">{totalGood} Nos</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-green-500 rounded-full transition-all"
                        style={{ width: `${totalQty > 0 ? (totalGood / totalQty) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-gray-500 mb-0.5">
                      <span>Rejected Quantity</span>
                      <span className="font-semibold text-red-600">{totalRejected} Nos</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-red-400 rounded-full transition-all"
                        style={{ width: `${totalQty > 0 ? (totalRejected / totalQty) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Production Count */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Production Count</h3>
            <div className="grid grid-cols-3 gap-4 mb-4">
              {/* Good Qty */}
              <div>
                <p className="text-xs text-gray-500 mb-1">Good Quantity</p>
                <div className="flex items-center gap-2">
                  <input
                    type="number" min={0} value={goodQty}
                    onChange={e => setGoodQty(Number(e.target.value))}
                    className="w-16 border border-gray-300 rounded px-2 py-1 text-sm text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <span className="text-xs text-gray-500">Nos</span>
                  <button
                    onClick={() => setGoodQty(g => g + 1)}
                    className="w-7 h-7 bg-green-500 text-white rounded flex items-center justify-center hover:bg-green-600"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {/* Rejected Qty */}
              <div>
                <p className="text-xs text-gray-500 mb-1">Rejected Quantity</p>
                <div className="flex items-center gap-2">
                  <input
                    type="number" min={0} value={rejectedQty}
                    onChange={e => setRejectedQty(Number(e.target.value))}
                    className="w-16 border border-gray-300 rounded px-2 py-1 text-sm text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <span className="text-xs text-gray-500">Nos</span>
                  <button
                    onClick={() => setRejectedQty(r => r + 1)}
                    className="w-7 h-7 bg-red-500 text-white rounded flex items-center justify-center hover:bg-red-600"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {/* Balance */}
              <div>
                <p className="text-xs text-gray-500 mb-1">Balance Quantity</p>
                <p className="text-lg font-bold text-gray-800">
                  {sessionBalance} <span className="text-sm font-normal">Nos</span>
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-sm border-t border-gray-100 pt-3">
              <div>
                <p className="text-xs text-gray-500">Last Count At</p>
                <p className="font-semibold text-gray-800">{session?.last_count_at ? fmtTime(session.last_count_at) : '-'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Last Updated By</p>
                <p className="font-semibold text-gray-800">{session?.last_updated_by || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Next Target</p>
                <p className="font-semibold text-gray-800">
                  {session?.next_target_qty
                    ? `${session.next_target_qty} Nos by ${session.next_target_time || '-'}`
                    : '-'}
                </p>
              </div>
            </div>
            <div className="flex justify-between items-center mt-3">
              <button
                onClick={handleSaveCount}
                disabled={!selectedWOId || !selectedOpId || saving}
                className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? 'Saving...' : 'Save Count'}
              </button>
              <button
                disabled={!session}
                className="flex items-center gap-1.5 px-4 py-1.5 border border-blue-400 text-blue-600 text-sm rounded hover:bg-blue-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Eye className="w-3.5 h-3.5" /> View Count History
              </button>
            </div>
          </div>
        </div>

        {/* ── Row 3: Material Consumption | Operation Sequence | Quality & Rejection ── */}
        <div className="grid grid-cols-3 gap-4">

          {/* Material Consumption */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Material Consumption</h3>
            {materials.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-100">
                      {['Material Code', 'Material Name', 'Required', 'Issued', 'Consumed', 'Balance', 'UOM'].map(h => (
                        <th key={h} className="pb-2 text-left font-semibold text-gray-500 pr-2 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {materials.map(m => (
                      <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="py-1.5 pr-2 font-medium text-blue-600">{m.material_code}</td>
                        <td className="py-1.5 pr-2 text-gray-700">{m.material_name}</td>
                        <td className="py-1.5 pr-2 text-gray-700">{m.required_qty}</td>
                        <td className="py-1.5 pr-2 text-gray-700">{m.issued_qty}</td>
                        <td className="py-1.5 pr-2 text-gray-700">{m.consumed_qty}</td>
                        <td className="py-1.5 pr-2 text-gray-700">{m.balance_qty}</td>
                        <td className="py-1.5 text-gray-500">{m.uom}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-gray-400 italic mb-3">No materials recorded for this work order.</p>
            )}
            <div className="flex gap-2 mt-3">
              <button className="flex items-center gap-1 px-3 py-1.5 border border-blue-400 text-blue-600 text-xs rounded hover:bg-blue-50 transition-colors">
                <Plus className="w-3 h-3" /> Issue Material
              </button>
              <button className="flex items-center gap-1 px-3 py-1.5 border border-green-400 text-green-600 text-xs rounded hover:bg-green-50 transition-colors">
                <Plus className="w-3 h-3" /> Add Consumption
              </button>
            </div>
          </div>

          {/* Operation Sequence (Routing) */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">
              Operation Sequence (Routing)
            </h3>
            {operations.length > 0 ? (
              <div className="space-y-0">
                {operations.map((op, idx) => {
                  const opSession = sessionByOpId[op.id]
                  const opStatus  = opSession?.session_status ?? op.status
                  const isActive  = op.id === selectedOpId
                  const dotColor =
                    opStatus === 'Completed'   ? 'bg-green-500' :
                    opStatus === 'In Progress' ? 'bg-blue-600'  :
                    opStatus === 'Waiting'     ? 'bg-orange-500' :
                    opStatus === 'Paused'      ? 'bg-yellow-500' : 'bg-gray-300'
                  return (
                    <div
                      key={op.id}
                      className={`flex items-start gap-2 cursor-pointer rounded px-1 py-0.5 ${isActive ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                      onClick={() => setSelectedOpId(op.id)}
                    >
                      <div className="flex flex-col items-center">
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${isActive ? 'ring-2 ring-blue-400 ring-offset-1' : ''} ${dotColor}`}>
                          {op.seq_no}
                        </div>
                        {idx < operations.length - 1 && <div className="w-0.5 h-4 bg-gray-200 my-0.5" />}
                      </div>
                      <div className="flex-1 flex items-center justify-between pb-1 pt-0.5">
                        <div>
                          <p className="text-xs font-semibold text-gray-800">{op.operation_name}</p>
                          <p className="text-xs text-gray-500">{op.work_center_code}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-gray-400">{op.operation_code}</p>
                          <span className={`text-xs px-1.5 py-0.5 rounded ${statusBadge(opStatus)}`}>{opStatus}</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-xs text-gray-400 italic">
                {selectedWO ? 'No operations found for this work order.' : 'Select a work order first.'}
              </p>
            )}
            <button
              onClick={() => selectedWO && router.push(`/dashboard/work-orders/${selectedWOId}/routing-operations/create`)}
              disabled={!selectedWO}
              className="flex items-center gap-1 mt-3 px-3 py-1.5 border border-blue-400 text-blue-600 text-xs rounded hover:bg-blue-50 disabled:opacity-40 transition-colors"
            >
              <ArrowRight className="w-3 h-3" /> View Full Routing
            </button>
          </div>

          {/* Quality & Rejection */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Quality &amp; Rejection</h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">QC Required</span>
                <span className={`text-xs font-semibold ${selectedWO?.qc_required === 'Yes' ? 'text-green-600' : 'text-gray-500'}`}>
                  {selectedWO ? (selectedWO.qc_required === 'Yes' ? 'Yes' : 'No') : '-'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">Inspection Status</span>
                <span className={`text-xs font-semibold ${
                  session?.inspection_status === 'Pending' ? 'text-orange-500' :
                  session?.inspection_status === 'Pass'    ? 'text-green-600' :
                  session?.inspection_status === 'Fail'    ? 'text-red-600'   : 'text-gray-400'
                }`}>
                  {session?.inspection_status || '-'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">Rework Quantity</span>
                <span className="text-xs font-semibold text-gray-700">{session?.rework_qty ?? 0} Nos</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">Reject Reason</span>
                <span className="text-xs text-gray-700">{session?.reject_reason || '-'}</span>
              </div>
            </div>
            <button
              onClick={handleSendToQC}
              disabled={!session || !!session.sent_to_qc || saving}
              className="mt-4 w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 text-white text-xs rounded hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              {session?.sent_to_qc ? 'Sent to QC' : 'Send To QC'}
            </button>
          </div>
        </div>

        {/* ── Row 4: Operation History + Quick Actions ── */}
        <div className="grid grid-cols-4 gap-4">

          {/* Operation History */}
          <div className="col-span-3 bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Operation History</h3>
            {operations.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-100">
                      {[
                        'Operation', 'Work Centre', 'Machine',
                        'Planned Start', 'Planned End',
                        'Actual Start', 'Actual End',
                        'Status', 'Completed Qty', 'Rejected Qty',
                      ].map(h => (
                        <th key={h} className="pb-2 text-left font-semibold text-gray-500 pr-3 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {operations.map(op => {
                      const opSess    = sessionByOpId[op.id]
                      const opStatus  = opSess?.session_status ?? op.status
                      const goodCount = opSess?.good_qty ?? 0
                      const rejCount  = opSess?.rejected_qty ?? 0
                      const actStart  = opSess?.operation_started_at ?? op.actual_start
                      const actFinish = opSess?.session_status === 'Completed'
                        ? (opSess as any).operation_completed_at ?? op.actual_finish
                        : op.actual_finish
                      return (
                        <tr
                          key={op.id}
                          className={`border-b border-gray-50 hover:bg-gray-50 cursor-pointer ${op.id === selectedOpId ? 'bg-blue-50' : ''}`}
                          onClick={() => setSelectedOpId(op.id)}
                        >
                          <td className="py-2 pr-3 font-medium text-blue-600">{op.operation_name}</td>
                          <td className="py-2 pr-3 text-gray-700">{op.work_center_code}</td>
                          <td className="py-2 pr-3 text-gray-700">{op.machine_name || '-'}</td>
                          <td className="py-2 pr-3 text-gray-600 whitespace-nowrap">{fmtDateTime(op.planned_start)}</td>
                          <td className="py-2 pr-3 text-gray-600 whitespace-nowrap">{fmtDateTime(op.planned_finish)}</td>
                          <td className="py-2 pr-3 text-gray-600 whitespace-nowrap">{fmtDateTime(actStart)}</td>
                          <td className="py-2 pr-3 text-gray-600 whitespace-nowrap">{fmtDateTime(actFinish)}</td>
                          <td className="py-2 pr-3">
                            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${statusBadge(opStatus)}`}>
                              {opStatus}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-gray-700">{goodCount}</td>
                          <td className="py-2 text-gray-700">{rejCount}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-gray-400 italic">Select a work order to view operation history.</p>
            )}
          </div>

          {/* Quick Actions */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-3">Quick Actions</h3>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Start Operation',    icon: <Play className="w-5 h-5" />,           color: 'text-green-600',  action: handleStart },
                { label: 'Pause Operation',    icon: <Pause className="w-5 h-5" />,          color: 'text-orange-500', action: handlePause },
                { label: 'Complete Operation', icon: <CheckCircle className="w-5 h-5" />,    color: 'text-green-700',  action: handleComplete },
                { label: 'Report Breakdown',   icon: <AlertTriangle className="w-5 h-5" />,  color: 'text-red-500',    action: () => {} },
                { label: 'Create Rework',      icon: <RotateCcw className="w-5 h-5" />,      color: 'text-blue-500',   action: () => {} },
                { label: 'View Drawing',       icon: <FileText className="w-5 h-5" />,       color: 'text-blue-600',   action: () => {} },
                { label: 'View Work Centre',   icon: <Monitor className="w-5 h-5" />,        color: 'text-purple-500', action: () => {} },
                { label: 'View Notes',         icon: <StickyNote className="w-5 h-5" />,     color: 'text-yellow-600', action: () => {} },
                { label: 'More Actions',       icon: <MoreHorizontal className="w-5 h-5" />, color: 'text-gray-500',   action: () => {} },
              ].map(a => (
                <button
                  key={a.label}
                  onClick={a.action}
                  className="flex flex-col items-center gap-1 p-2 rounded-lg hover:bg-gray-50 transition-colors border border-gray-100"
                >
                  <span className={a.color}>{a.icon}</span>
                  <span className="text-xs text-gray-600 text-center leading-tight">{a.label}</span>
                </button>
              ))}
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
