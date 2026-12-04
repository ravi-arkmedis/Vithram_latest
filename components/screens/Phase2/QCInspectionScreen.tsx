'use client'

import React, { useState, useCallback, useEffect, useRef } from 'react'
import useSWR from 'swr'
import {
  CheckCircle2, XCircle, Clock, RefreshCw, Search,
  ChevronDown, AlertTriangle, Eye, ShieldCheck, Wrench,
} from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface QCLine {
  id: string
  item_code: string | null
  item_name: string | null
  uom: string | null
  received_qty: number
  qc_required: boolean | null
  inspection_status: string
  accepted_qty: number
  rejected_qty: number
  awaiting_qty?: number
  qc_remarks: string | null
  stock_received_qty: number
  ready_qty?: number
  used_downstream?: boolean
  ready_next_qty?: number | null
  rework_qty?: number
  non_reusable_qty?: number
  lock_reason?: 'STOCK' | 'REWORK_SENT' | 'NEXT_OPERATION' | 'NEXT_PROCESS' | null
  /** Raw Material line already processed through ordinary QC / stock: shown read-only for reconciliation. */
  rm_exception?: boolean
}

interface LineEdit {
  accepted: string
  rejected: string
  rework: string
  nonReusable: string
  remarks: string
  correction?: string
}

/** Why a saved result is locked, worded for the source that used the line. */
function usedByText(l: QCLine): string {
  if (l.lock_reason === 'STOCK' || Number(l.stock_received_qty) > 0) {
    return `${Number(l.stock_received_qty)} already received into stock`
  }
  if (l.lock_reason === 'REWORK_SENT') return 'already sent for rework'
  if (l.lock_reason === 'NEXT_OPERATION') return 'its output was already sent to the next operation'
  return 'already used downstream'
}

interface WIPSession {
  id: string
  record_type: 'WO' | 'JO' | 'PO'
  wo_number: string
  work_order_id: string | null
  operation_no: number | null
  operation_name: string
  work_center_code: string | null
  machine_name: string | null
  operator_name: string | null
  shift: string | null
  session_date: string
  good_qty: number
  rejected_qty: number
  balance_qty: number
  inspection_status: string | null
  rework_qty: number
  reject_reason: string | null
  sent_to_qc: boolean
  qc_required: boolean
  updated_at: string
  grn_number?: string
  received_qty?: number
  supplier_name?: string | null
  line_flow?: boolean
  qc_state?: 'Pending QC' | 'QC Done'
  source_reference_no?: string | null
  item_count?: number
  first_item_code?: string | null
  first_item_name?: string | null
  qc_uom_mixed?: boolean
  qc_uom?: string | null
  awaiting_qty?: number
  inspector_name?: string | null
  invoice_number?: string | null
  invoice_date?: string | null
  vehicle_no?: string | null
  dc_number?: string | null
  source_type?: string | null
  destination?: string | null
  received_by_name?: string | null
  receipt_remarks?: string | null
  trace?: {
    jo_number: string | null
    wo_number: string | null
    process: string | null
    missing: string[]
    destination?: string
    next_process_used?: boolean
    destination_note?: string | null
    rework_reference?: string | null
    resolved?: boolean
    output_mode?: 'FINAL' | 'NEXT_PROCESS' | null
    next_operation?: string | null
    stores_note?: string | null
  } | null
  rework_reference?: string | null
  jo_output_mode?: 'FINAL' | 'NEXT_PROCESS' | null
  qc_blocked?: boolean
  qc_blocked_reasons?: string[]
  lines?: QCLine[]
  work_order: {
    wo_number: string
    component_code: string
    component_name: string
    drawing_no: string | null
    work_order_qty: number
    completed_qty: number
    rejected_qty: number
    qc_status: string | null
    priority: string | null
    due_date: string | null
  } | null
}

const TYPE_LABEL: Record<string, string> = { WO: 'Work Order', JO: 'Job Order', PO: 'Purchase Order' }
const TYPE_BADGE: Record<string, string> = {
  WO: 'bg-blue-100 text-blue-700 border border-blue-300',
  JO: 'bg-purple-100 text-purple-700 border border-purple-300',
  PO: 'bg-teal-100 text-teal-700 border border-teal-300',
}

interface Kpis {
  total: number
  pending: number
  passed: number
  failed: number
  rework: number
}

const STATUS_BADGE: Record<string, string> = {
  Pending: 'bg-yellow-100 text-yellow-700 border border-yellow-300',
  Pass:    'bg-green-100  text-green-700  border border-green-300',
  Fail:    'bg-red-100    text-red-700    border border-red-300',
  'Pending QC': 'bg-yellow-100 text-yellow-700 border border-yellow-300',
  'QC Done':    'bg-green-100  text-green-700  border border-green-300',
}

const STATUS_FILTERS = ['All', 'Pending QC', 'QC Done'] as const

function statusLabel(s: string | null) {
  if (!s || s === 'Pending') return 'Pending'
  return s
}

/** List status shown on every entry: Pending QC or QC Done (never a document-level Pass/Fail). */
function qcStateOf(s: WIPSession): 'Pending QC' | 'QC Done' {
  if (s.qc_state) return s.qc_state
  return !s.inspection_status || s.inspection_status === 'Pending' ? 'Pending QC' : 'QC Done'
}

function qtyText(n: number, uom?: string | null) {
  return `${Number(n)}${uom ? ` ${uom}` : ''}`
}

export default function QCInspectionScreen() {
  const [filterStatus, setFilterStatus] = useState('All')
  const [filterType, setFilterType]     = useState('All')
  const [search, setSearch]             = useState('')
  const [selected, setSelected]         = useState<WIPSession | null>(null)
  const [saving, setSaving]             = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [reworkQty, setReworkQty]       = useState(0)
  const [acceptedQty, setAcceptedQty]   = useState(0)
  const [rejectedQty, setRejectedQty]   = useState(0)
  const [lineEdits, setLineEdits]       = useState<Record<string, LineEdit>>({})
  const [inspectorName, setInspectorName] = useState('')
  const [lineMsg, setLineMsg]           = useState<{ ok: boolean; text: string } | null>(null)

  const qp = new URLSearchParams()
  if (filterType !== 'All') qp.set('type', filterType)
  const qs = qp.toString()

  const { data, error, mutate, isLoading } = useSWR<{ sessions: WIPSession[]; kpis: Kpis; can_edit_qc?: boolean }>(
    `/api/qc${qs ? `?${qs}` : ''}`,
    fetcher,
    { refreshInterval: 30000 }
  )
  // The server enforces this too; the screen only mirrors it so view-only users see read-only fields.
  const canEditQc = data?.can_edit_qc !== false

  const searched = (data?.sessions ?? []).filter(s => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return (
      s.wo_number?.toLowerCase().includes(q) ||
      s.grn_number?.toLowerCase().includes(q) ||
      s.source_reference_no?.toLowerCase().includes(q) ||
      s.work_order?.component_name?.toLowerCase().includes(q) ||
      s.operation_name?.toLowerCase().includes(q) ||
      s.work_center_code?.toLowerCase().includes(q) ||
      s.supplier_name?.toLowerCase().includes(q) ||
      (s.lines ?? []).some(
        l => l.item_name?.toLowerCase().includes(q) || l.item_code?.toLowerCase().includes(q),
      )
    )
  })
  const sessions = searched.filter(s => filterStatus === 'All' || qcStateOf(s) === filterStatus)

  // Summary cards count GRN documents (PO/JO receipts) for the selected source type and search;
  // they ignore the status filter so the three cards always add up.
  const grnEntries = searched.filter(s => s.record_type !== 'WO')
  const grnPending = grnEntries.filter(s => qcStateOf(s) === 'Pending QC').length
  const grnDone = grnEntries.length - grnPending

  const initLineEdits = (session: WIPSession) => {
    const edits: Record<string, LineEdit> = {}
    for (const l of session.lines ?? []) {
      const recorded =
        l.qc_required === true &&
        (l.inspection_status !== 'Pending' || Number(l.accepted_qty) > 0 || Number(l.rejected_qty) > 0)
      edits[l.id] = {
        accepted: recorded ? String(l.accepted_qty) : '',
        rejected: recorded ? String(l.rejected_qty) : '',
        rework: recorded ? String(l.rework_qty ?? 0) : '',
        nonReusable: recorded ? String(l.non_reusable_qty ?? 0) : '',
        remarks: l.qc_remarks ?? '',
        correction: '',
      }
    }
    setLineEdits(edits)
    setInspectorName(session.inspector_name ?? '')
  }

  const handleSaveLineQc = useCallback(async () => {
    if (!selected?.lines) return
    setLineMsg(null)
    if (!canEditQc) {
      setLineMsg({ ok: false, text: 'You are not authorised to record QC results.' })
      return
    }
    if (selected.qc_blocked) {
      setLineMsg({
        ok: false,
        text: `This receipt cannot be inspected until its source links are resolved. ${(selected.qc_blocked_reasons ?? []).join(' ')}`.trim(),
      })
      return
    }
    if (!inspectorName.trim()) {
      setLineMsg({ ok: false, text: 'Inspector Name is required.' })
      return
    }
    const isJo = selected.record_type === 'JO'
    const entered = selected.lines
      .filter(l => l.qc_required === true && l.rm_exception !== true)
      .filter(l => {
        const e = lineEdits[l.id]
        return e && (e.accepted.trim() !== '' || e.rejected.trim() !== '')
      })
    for (const l of entered) {
      const e = lineEdits[l.id]
      if (e.accepted.trim() === '' || e.rejected.trim() === '') {
        setLineMsg({ ok: false, text: `Enter both Accepted Qty and Rejected Qty for ${l.item_code ?? 'the item'}.` })
        return
      }
      if (Number(e.rejected) > Number(l.rejected_qty) && e.remarks.trim() === '') {
        setLineMsg({ ok: false, text: `QC Remarks are required for the rejected quantity of ${l.item_code ?? 'the item'}.` })
        return
      }
      if (isJo && Number(e.rejected) > 0) {
        if (e.rework.trim() === '' || e.nonReusable.trim() === '') {
          setLineMsg({ ok: false, text: `Enter Rework Qty and Non-reusable Qty for ${l.item_code ?? 'the item'} - together they must equal the Rejected Qty.` })
          return
        }
        if (Math.round((Number(e.rework) + Number(e.nonReusable)) * 1000) !== Math.round(Number(e.rejected) * 1000)) {
          setLineMsg({
            ok: false,
            text: `${l.item_code ?? 'The item'}: Rework Qty (${Number(e.rework)}) + Non-reusable Qty (${Number(e.nonReusable)}) must equal the Rejected Qty (${Number(e.rejected)}).`,
          })
          return
        }
      }
      const reduces =
        Number(e.accepted) < Number(l.accepted_qty) ||
        Number(e.rejected) < Number(l.rejected_qty) ||
        (isJo &&
          (Number(e.rework || 0) < Number(l.rework_qty ?? 0) || Number(e.nonReusable || 0) < Number(l.non_reusable_qty ?? 0)))
      if (reduces && l.used_downstream) {
        setLineMsg({
          ok: false,
          text: `${l.item_code ?? 'This item'}: ${usedByText(l)}, so its saved Accepted / Rejected results and rejection breakup cannot be reduced or reclassified.`,
        })
        return
      }
      if (reduces && (e.correction ?? '').trim() === '') {
        setLineMsg({ ok: false, text: `A Correction Reason is required to change the saved result of ${l.item_code ?? 'the item'}.` })
        return
      }
    }
    // Only Items whose result actually changed are saved; untouched Items are left exactly as they are.
    const lines = entered
      .filter(l => {
        const e = lineEdits[l.id]
        return (
          Number(e.accepted) !== Number(l.accepted_qty) ||
          Number(e.rejected) !== Number(l.rejected_qty) ||
          (isJo &&
            (Number(e.rework || 0) !== Number(l.rework_qty ?? 0) ||
              Number(e.nonReusable || 0) !== Number(l.non_reusable_qty ?? 0))) ||
          e.remarks.trim() !== (l.qc_remarks ?? '').trim()
        )
      })
      .map(l => ({
        id: l.id,
        accepted_qty: lineEdits[l.id].accepted,
        rejected_qty: lineEdits[l.id].rejected,
        qc_remarks: lineEdits[l.id].remarks,
        correction_reason: lineEdits[l.id].correction ?? '',
        expected_accepted: l.accepted_qty,
        expected_rejected: l.rejected_qty,
        ...(isJo
          ? {
              rework_qty: lineEdits[l.id].rework,
              non_reusable_qty: lineEdits[l.id].nonReusable,
              expected_rework: l.rework_qty ?? 0,
              expected_non_reusable: l.non_reusable_qty ?? 0,
            }
          : {}),
      }))
    if (lines.length === 0) {
      setLineMsg({
        ok: false,
        text: entered.length > 0 ? 'No QC changes to save.' : 'Enter Accepted Qty and Rejected Qty for at least one item.',
      })
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/qc', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selected.id,
          record_type: selected.record_type,
          action: 'save_line_qc',
          inspector_name: inspectorName,
          lines,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.session) {
        setLineMsg({ ok: false, text: json.error ?? 'Could not save QC results.' })
        return
      }
      setSelected(json.session)
      initLineEdits(json.session)
      setLineMsg({
        ok: true,
        text:
          json.session.qc_state === 'Pending QC'
            ? 'QC results saved. Some quantity is still awaiting inspection, so this GRN remains Pending QC.'
  : 'QC results saved. Stores can now add the cleared quantities from the GRN screen.',
  })
  if (json.debit_note_warning) setLineMsg({ ok: false, text: json.debit_note_warning })
  mutate()
    } catch {
      setLineMsg({ ok: false, text: 'Could not reach the server. Please try again.' })
    } finally {
      setSaving(false)
    }
  }, [selected, lineEdits, inspectorName, canEditQc, mutate])

  const handleSelect = (session: WIPSession) => {
    setLineMsg(null)
    initLineEdits(session)
    setSelected(session)
    setRejectReason(session.reject_reason ?? '')
    setReworkQty(Number(session.rework_qty) ?? 0)
    const received = Number(session.received_qty ?? session.good_qty ?? 0)
    setAcceptedQty(received - Number(session.rejected_qty ?? 0))
    setRejectedQty(Number(session.rejected_qty ?? 0))
  }

  // Deep link from the Inventory Pending QC panel: /dashboard/quality-inspection?open=<GRN id>.
  // Only selects the receipt for viewing; nothing is saved and no quantity is changed.
  const deepLinkHandled = useRef(false)
  useEffect(() => {
    if (deepLinkHandled.current || !data?.sessions) return
    deepLinkHandled.current = true
    const params = new URLSearchParams(window.location.search)
    const openId = params.get('open')
    if (!openId) return
    const target = data.sessions.find(s => s.id === openId)
    if (target) handleSelect(target)
    params.delete('open')
    const rest = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const handleAction = useCallback(async (inspection_status: 'Pass' | 'Fail') => {
    if (!selected) return
    setSaving(true)
    try {
      const isReceipt = selected.record_type === 'JO' || selected.record_type === 'PO'
      const received = Number(selected.received_qty ?? 0)
      const body = isReceipt
        ? {
            id: selected.id,
            record_type: selected.record_type,
            inspection_status,
            accepted_qty: inspection_status === 'Pass' ? acceptedQty : 0,
            rejected_qty: inspection_status === 'Fail' ? received : rejectedQty,
            reject_reason: inspection_status === 'Fail' ? rejectReason : null,
          }
        : {
            id: selected.id,
            inspection_status,
            rework_qty:    inspection_status === 'Fail' ? reworkQty : 0,
            reject_reason: inspection_status === 'Fail' ? rejectReason : null,
          }

      const res = await fetch('/api/qc', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (json.session) {
        setSelected((prev) => (prev ? { ...prev, ...json.session } : json.session))
        mutate()
      }
    } finally {
      setSaving(false)
    }
  }, [selected, reworkQty, rejectReason, acceptedQty, rejectedQty, mutate])

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* ── Header ── */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">QC Inspection</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Review and approve or reject Work Orders, Job Orders and Purchase Order receipts sent for
              quality inspection. Decisions sync back to their source records and Inventory Levels.
            </p>
          </div>
          <button
            onClick={() => mutate()}
            className="flex items-center gap-2 px-3 py-2 border border-gray-300 rounded text-sm text-gray-600 hover:bg-gray-50"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-3 gap-3 mt-4">
          {[
            { label: 'Total GRNs',  value: grnEntries.length, icon: <ShieldCheck className="w-5 h-5 text-blue-500" />,   color: 'text-blue-600'   },
            { label: 'Pending QC',  value: grnPending,        icon: <Clock className="w-5 h-5 text-yellow-500" />,       color: 'text-yellow-600' },
            { label: 'QC Done',     value: grnDone,           icon: <CheckCircle2 className="w-5 h-5 text-green-500" />, color: 'text-green-600'  },
          ].map(k => (
            <div key={k.label} className="bg-white border border-gray-200 rounded-lg p-3 flex items-center gap-3">
              {k.icon}
              <div>
                <div className={`text-xl font-bold ${k.color}`}>{k.value}</div>
                <div className="text-xs text-gray-500">{k.label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Body ── */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left — list */}
        <div className="flex flex-col w-[55%] border-r border-gray-200 bg-white overflow-hidden">
          {/* Filter bar */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
            <div className="flex-1 relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search GRN/WO/JO/PO, item, supplier / vendor..."
                className="w-full pl-8 pr-3 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            </div>
            <div className="relative">
              <select
                value={filterType}
                onChange={e => setFilterType(e.target.value)}
                className="appearance-none pl-2 pr-7 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white"
              >
                <option value="All">All Types</option>
                <option value="WO">Work Orders</option>
                <option value="JO">Job Orders</option>
                <option value="PO">Purchase Orders</option>
              </select>
              <ChevronDown className="w-3 h-3 absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </div>
            <div className="relative">
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="appearance-none pl-2 pr-7 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white"
              >
                {STATUS_FILTERS.map(s => <option key={s}>{s}</option>)}
              </select>
              <ChevronDown className="w-3 h-3 absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* Table */}
          <div className="flex-1 overflow-y-auto">
            {isLoading && (
              <div className="flex items-center justify-center h-32 text-gray-400 text-sm">Loading...</div>
            )}
            {!isLoading && sessions.length === 0 && (
              <div className="flex flex-col items-center justify-center h-32 text-gray-400 text-sm gap-2">
                <ShieldCheck className="w-8 h-8 text-gray-300" />
                No items sent to QC yet
              </div>
            )}
            {sessions.map(s => {
              const isSelected = selected?.id === s.id
              const isGrn = s.record_type !== 'WO'
              const st = isGrn ? qcStateOf(s) : statusLabel(s.inspection_status)
              const itemName = s.line_flow
                ? (s.first_item_name ?? s.first_item_code ?? '—')
                : (s.work_order?.component_name ?? '—')
              const extraItems = s.line_flow ? Math.max(0, (s.item_count ?? 1) - 1) : 0
              return (
                <div
                  key={s.id}
                  onClick={() => handleSelect(s)}
                  className={`px-4 py-3 border-b border-gray-100 cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50 border-l-2 border-l-blue-500' : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${TYPE_BADGE[s.record_type] ?? TYPE_BADGE.WO}`}>
                        {s.record_type}
                      </span>
                      <span className="font-semibold text-blue-600 text-sm">{s.wo_number}</span>
                      {isGrn && (
                        <>
                          <span className="text-gray-400 text-xs">•</span>
                          <span className="text-xs text-gray-600">
                            {s.record_type === 'JO' ? 'JO' : 'PO'}: {s.source_reference_no ?? '—'}
                          </span>
                        </>
                      )}
                      {!isGrn && (
                        <>
                          <span className="text-gray-400 text-xs">•</span>
                          <span className="text-xs text-gray-600">{s.work_order?.component_name ?? '—'}</span>
                        </>
                      )}
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_BADGE[st] ?? STATUS_BADGE.Pending}`}>
                      {st}
                    </span>
                  </div>
                  {isGrn && (
                    <div className="text-xs text-gray-700 mb-1">
                      <span className="font-medium">{itemName}</span>
                      {extraItems > 0 && (
                        <span className="text-gray-500"> +{extraItems} more item{extraItems > 1 ? 's' : ''}</span>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-4 text-xs text-gray-500">
                    {!isGrn && <span>{s.operation_name ?? '—'}</span>}
                    <span>{isGrn ? (s.supplier_name ?? '—') : (s.work_center_code ?? '—')}</span>
                    {!isGrn ? (
                      <>
                        <span className="ml-auto">Good: <strong className="text-green-600">{Number(s.good_qty)}</strong></span>
                        <span>Rej: <strong className="text-red-500">{Number(s.rejected_qty)}</strong></span>
                      </>
                    ) : s.qc_uom_mixed ? (
                      <span className="ml-auto text-gray-400">Quantities shown per item when opened</span>
                    ) : (
                      <>
                        <span className="ml-auto">
                          Accepted Qty: <strong className="text-green-600">{qtyText(s.good_qty, s.line_flow ? s.qc_uom : null)}</strong>
                        </span>
                        <span>
                          Rejected Qty: <strong className="text-red-500">{qtyText(s.rejected_qty, s.line_flow ? s.qc_uom : null)}</strong>
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Right — detail panel */}
        <div className="flex-1 overflow-y-auto p-6">
          {!selected ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-3">
              <Eye className="w-10 h-10 text-gray-300" />
              <p className="text-sm">Select an item from the list to review</p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Info */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <h2 className="text-base font-bold text-gray-800">Inspection Details</h2>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${TYPE_BADGE[selected.record_type] ?? TYPE_BADGE.WO}`}>
                    {TYPE_LABEL[selected.record_type] ?? 'Work Order'}
                  </span>
                </div>
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 grid grid-cols-2 gap-3 text-sm">
                  {(selected.record_type === 'WO'
                    ? [
                        ['Work Order',      selected.wo_number],
                        ['Component',       selected.work_order?.component_name ?? '—'],
                        ['Component Code',  selected.work_order?.component_code ?? '—'],
                        ['Drawing No.',     selected.work_order?.drawing_no ?? '—'],
                        ['Operation',       selected.operation_name ?? '—'],
                        ['Work Centre',     selected.work_center_code ?? '—'],
                        ['Machine',         selected.machine_name ?? '—'],
                        ['Operator',        selected.operator_name ?? '—'],
                        ['Shift',           selected.shift ?? '—'],
                        ['Session Date',    selected.session_date ?? '—'],
                        ['Priority',        selected.work_order?.priority ?? '—'],
                        ['Due Date',        selected.work_order?.due_date ?? '—'],
                      ]
                    : [
                        ['GRN No.',          selected.grn_number ?? selected.wo_number],
                        ['GRN Date',         selected.session_date ?? '—'],
                        ['Source Type',      selected.source_type ?? selected.record_type],
                        [selected.record_type === 'JO' ? 'Job Order No.' : 'Purchase Order No.', selected.source_reference_no ?? selected.work_order?.drawing_no ?? '—'],
                        ['Supplier / Vendor', selected.supplier_name ?? '—'],
                        ...(selected.record_type === 'JO'
                          ? [
                              ['Work Order No.', selected.trace?.wo_number ?? '—'],
                              ['Process',        selected.trace?.process ?? '—'],
                              ...(selected.rework_reference ? [['Rework Reference', selected.rework_reference]] : []),
                            ]
                          : []),
                        ['Invoice Number',   selected.invoice_number ?? '—'],
                        ['Invoice Date',     selected.invoice_date ?? '—'],
                        ['Vehicle No.',      selected.vehicle_no ?? '—'],
                        ['DC Number',        selected.dc_number ?? '—'],
                        ...(selected.record_type === 'JO' ? [] : [['Destination', selected.destination ?? '—']]),
                        ['Received By',      selected.received_by_name ?? '—'],
                        // Older GRNs without Item lines have no Item area, so keep their component here (Purchase Orders only).
                        ...(!selected.line_flow && selected.record_type !== 'JO'
                          ? [
                              ['Component',      selected.work_order?.component_name ?? '—'],
                              ['Component Code', selected.work_order?.component_code ?? '—'],
                            ]
                          : []),
                      ]
                  ).map(([label, val]) => (
                    <div key={label}>
                      <div className="text-xs text-gray-500">{label}</div>
                      <div className="font-medium text-gray-800">{val}</div>
                    </div>
                  ))}
                  {selected.record_type !== 'WO' && (
                    <div className="col-span-2">
                      <div className="text-xs text-gray-500">Receipt Remarks</div>
                      <div className="font-medium text-gray-800 whitespace-pre-wrap">{selected.receipt_remarks?.trim() || '—'}</div>
                    </div>
                  )}
                </div>
                {selected.record_type === 'JO' && selected.jo_output_mode === 'NEXT_PROCESS' && (
                  <div className="mt-2 text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded p-2">
                    This is an intermediate operation. Accepted quantity becomes Ready for Next Process
                    {selected.trace?.next_operation ? ` (${selected.trace.next_operation})` : ''} and is not added to Stores.
                  </div>
                )}
                {selected.record_type === 'JO' && selected.trace?.stores_note && (
                  <div className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                    {selected.trace.stores_note}
                  </div>
                )}
                {selected.record_type === 'JO' && (selected.qc_blocked_reasons ?? []).length > 0 && (
                  <div className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2 space-y-0.5">
                    <p className="font-semibold">QC cannot be saved until these source links are resolved:</p>
                    {(selected.qc_blocked_reasons ?? []).map(m => (
                      <p key={m}>{m}</p>
                    ))}
                  </div>
                )}
              </div>

              {/* Production / Receipt Counts */}
              {!selected.line_flow && selected.record_type !== 'JO' && (
                <div className="bg-white border border-gray-200 rounded-lg p-4">
                  <h3 className="text-sm font-semibold text-gray-700 mb-3">
                    {selected.record_type === 'WO' ? 'Production Counts' : 'Receipt Quantities'}
                  </h3>
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div className="bg-green-50 rounded-lg p-3">
                      <div className="text-2xl font-bold text-green-600">
                        {Number(selected.good_qty)}{selected.line_flow && selected.qc_uom ? ` ${selected.qc_uom}` : ''}
                      </div>
                      <div className="text-xs text-gray-500 mt-1">{selected.record_type === 'WO' ? 'Good Qty' : 'Accepted Qty'}</div>
                    </div>
                    <div className="bg-red-50 rounded-lg p-3">
                      <div className="text-2xl font-bold text-red-500">
                        {Number(selected.rejected_qty)}{selected.line_flow && selected.qc_uom ? ` ${selected.qc_uom}` : ''}
                      </div>
                      <div className="text-xs text-gray-500 mt-1">Rejected Qty</div>
                    </div>
                    {selected.line_flow ? (
                      <div className="bg-yellow-50 rounded-lg p-3">
                        <div className="text-2xl font-bold text-yellow-600">
                          {Number(selected.awaiting_qty ?? 0)}{selected.qc_uom ? ` ${selected.qc_uom}` : ''}
                        </div>
                        <div className="text-xs text-gray-500 mt-1">Awaiting QC Qty</div>
                      </div>
                    ) : (
                      <div className="bg-gray-50 rounded-lg p-3">
                        <div className="text-2xl font-bold text-gray-700">{Number(selected.balance_qty)}</div>
                        <div className="text-xs text-gray-500 mt-1">Balance Qty</div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Current status */}
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-600">Current Inspection Status:</span>
                {(() => {
                  const label = selected.record_type === 'WO' ? statusLabel(selected.inspection_status) : qcStateOf(selected)
                  return (
                    <span className={`text-sm px-2 py-0.5 rounded-full font-medium ${STATUS_BADGE[label] ?? STATUS_BADGE.Pending}`}>
                      {label}
                    </span>
                  )
                })()}
              </div>

              {/* Fail / accept-reject fields */}
              {selected.line_flow ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Inspector Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={inspectorName}
                      disabled={!canEditQc}
                      onChange={e => setInspectorName(e.target.value)}
                      placeholder="Name of the inspector"
                      className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-100"
                    />
                  </div>

                  <div className="space-y-2">
                    {(selected.lines ?? []).map(l => {
                      const edit = lineEdits[l.id] ?? { accepted: '', rejected: '', rework: '', nonReusable: '', remarks: '', correction: '' }
                      const isJoReceipt = selected.record_type === 'JO'
                      const intermediate = selected.jo_output_mode === 'NEXT_PROCESS'
                      const needsQc = l.qc_required === true
                      const usedDownstream = l.used_downstream === true || l.stock_received_qty > 0
                      const fullyInspected = Number(l.awaiting_qty ?? 1) === 0
                      const locked = usedDownstream && fullyInspected
                      const sum = (Number(edit.accepted) || 0) + (Number(edit.rejected) || 0)
                      const overReceived = needsQc && sum > l.received_qty
                      const remaining = Math.round((l.received_qty - sum) * 1000) / 1000
                      const bothEntered = edit.accepted.trim() !== '' && edit.rejected.trim() !== ''
                      const rmException = l.rm_exception === true
                      const readOnly = locked || rmException || !canEditQc || selected.qc_blocked === true
                      const reducesSaved =
                        bothEntered &&
                        (Number(edit.accepted) < Number(l.accepted_qty) ||
                          Number(edit.rejected) < Number(l.rejected_qty) ||
                          (isJoReceipt &&
                            (Number(edit.rework || 0) < Number(l.rework_qty ?? 0) ||
                              Number(edit.nonReusable || 0) < Number(l.non_reusable_qty ?? 0))))
                      const breakupNeeded = isJoReceipt && bothEntered && Number(edit.rejected) > 0
                      const breakupSum = Math.round(((Number(edit.rework) || 0) + (Number(edit.nonReusable) || 0)) * 1000) / 1000
                      const breakupMismatch =
                        breakupNeeded &&
                        (edit.rework.trim() === '' || edit.nonReusable.trim() === '' || breakupSum !== Math.round(Number(edit.rejected) * 1000) / 1000)
                      const correctionMissing = reducesSaved && !usedDownstream && (edit.correction ?? '').trim() === ''
                      const pendingQc = bothEntered
                        ? Math.max(0, remaining)
                        : Math.max(0, Number(l.awaiting_qty ?? l.received_qty))
                      const lineStatus: 'Pending QC' | 'QC Done' =
                        bothEntered ? (!overReceived && remaining === 0 ? 'QC Done' : 'Pending QC') : (Number(l.awaiting_qty ?? 1) === 0 ? 'QC Done' : 'Pending QC')
                      const rejectedIncreased = bothEntered && Number(edit.rejected) > Number(l.rejected_qty)
                      const remarkMissing = rejectedIncreased && edit.remarks.trim() === ''
                      const unsaved =
                        bothEntered &&
                        (Number(edit.accepted) !== Number(l.accepted_qty) ||
                          Number(edit.rejected) !== Number(l.rejected_qty) ||
                          (isJoReceipt &&
                            (Number(edit.rework || 0) !== Number(l.rework_qty ?? 0) ||
                              Number(edit.nonReusable || 0) !== Number(l.non_reusable_qty ?? 0))) ||
                          edit.remarks.trim() !== (l.qc_remarks ?? '').trim())
                      return (
                        <div key={l.id} className="border border-gray-200 rounded-lg p-3 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0 text-sm font-semibold text-gray-800">
                              {l.item_code ?? '—'}{l.item_name ? ` — ${l.item_name}` : ''}
                            </p>
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${
                                !needsQc ? 'bg-gray-100 text-gray-600' : STATUS_BADGE[lineStatus]
                              }`}
                            >
                              {!needsQc ? 'QC Not Required' : lineStatus}
                            </span>
                          </div>
                          {rmException && (
                            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                              Reconciliation exception: this Raw Material line was already processed through ordinary QC / stock
                              ({Number(l.stock_received_qty)} received into stock). It is read-only here. Its testing is not converted
                              automatically and no further stock can be posted from this path. A developer must reconcile it against
                              Raw Material Testing and Stock History.
                            </div>
                          )}
                          <div className="grid grid-cols-4 gap-3 text-sm">
                            <div>
                              <div className="text-xs text-gray-500">Item Code</div>
                              <div className="font-medium text-gray-800 break-words">{l.item_code ?? '—'}</div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-500">UOM</div>
                              <div className="font-medium text-gray-800">{l.uom ?? '—'}</div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-500">Received Qty</div>
                              <div className="font-medium text-gray-800">{l.received_qty}</div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-500">QC Required</div>
                              <div className="font-medium text-gray-800">{needsQc ? 'Yes' : 'No'}</div>
                            </div>
                          </div>

                          {needsQc ? (
                            <>
                              <div className="grid grid-cols-3 gap-3">
                                <div>
                                  <label className="block text-xs font-semibold text-gray-600 mb-1">Accepted Qty</label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    disabled={readOnly}
                                    value={edit.accepted}
                                    onChange={e =>
                                      setLineEdits(p => ({ ...p, [l.id]: { ...edit, accepted: e.target.value } }))
                                    }
                                    className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-gray-600 mb-1">Rejected Qty</label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    disabled={readOnly}
                                    value={edit.rejected}
                                    onChange={e =>
                                      setLineEdits(p => ({ ...p, [l.id]: { ...edit, rejected: e.target.value } }))
                                    }
                                    className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-gray-600 mb-1">Pending QC Qty</label>
                                  <div className="w-full border border-gray-200 bg-gray-50 rounded px-2 py-1.5 text-sm text-gray-700">
                                    {overReceived ? '—' : pendingQc}
                                  </div>
                                </div>
                              </div>
                              {isJoReceipt && (
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                                      Rework Qty{breakupNeeded ? <span className="text-red-500"> *</span> : null}
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      step="any"
                                      disabled={readOnly}
                                      value={edit.rework}
                                      onChange={e =>
                                        setLineEdits(p => ({ ...p, [l.id]: { ...edit, rework: e.target.value } }))
                                      }
                                      className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-100"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                                      Non-reusable Qty{breakupNeeded ? <span className="text-red-500"> *</span> : null}
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      step="any"
                                      disabled={readOnly}
                                      value={edit.nonReusable}
                                      onChange={e =>
                                        setLineEdits(p => ({ ...p, [l.id]: { ...edit, nonReusable: e.target.value } }))
                                      }
                                      className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-100"
                                    />
                                  </div>
                                  {breakupMismatch && !readOnly && (
                                    <p className="col-span-2 text-xs text-red-600">
                                      Rework Qty + Non-reusable Qty must equal the Rejected Qty ({Number(edit.rejected) || 0}).
                                    </p>
                                  )}
                                </div>
                              )}
                              <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">
                                  QC Remarks{rejectedIncreased ? <span className="text-red-500"> *</span> : null}
                                </label>
                                <textarea
                                  rows={2}
                                  disabled={readOnly}
                                  value={edit.remarks}
                                  onChange={e =>
                                    setLineEdits(p => ({ ...p, [l.id]: { ...edit, remarks: e.target.value } }))
                                  }
                                  placeholder={rejectedIncreased ? 'Required: reason for the rejected quantity' : 'Optional'}
                                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-100"
                                />
                              </div>
                              {remarkMissing && (
                                <p className="text-xs text-red-600">QC Remarks are required for a rejected quantity.</p>
                              )}
                              {reducesSaved && !usedDownstream && !readOnly && (
                                <div>
                                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                                    Correction Reason <span className="text-red-500">*</span>
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={edit.correction ?? ''}
                                    onChange={e =>
                                      setLineEdits(p => ({ ...p, [l.id]: { ...edit, correction: e.target.value } }))
                                    }
                                    placeholder="Required: why the saved result is being changed"
                                    className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                                  />
                                  {correctionMissing && (
                                    <p className="text-xs text-red-600 mt-1">A Correction Reason is required to change a saved result.</p>
                                  )}
                                </div>
                              )}
                              {reducesSaved && usedDownstream && (
                                <p className="text-xs text-red-600">
                                  This quantity was {usedByText(l)}, so the saved result cannot be reduced.
                                </p>
                              )}
                              {isJoReceipt && intermediate ? (
                                <div className="grid grid-cols-2 gap-3 text-sm">
                                  <div>
                                    <div className="text-xs text-gray-500">Ready for Next Process</div>
                                    <div className="font-medium text-gray-800">{Number(l.ready_next_qty ?? 0)}</div>
                                  </div>
                                  <div>
                                    <div className="text-xs text-gray-500">Rework / Non-reusable</div>
                                    <div className="font-medium text-gray-800">
                                      {Number(l.rework_qty ?? 0)} / {Number(l.non_reusable_qty ?? 0)}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="grid grid-cols-2 gap-3 text-sm">
                                  <div>
                                    <div className="text-xs text-gray-500">Received into Stock Qty</div>
                                    <div className="font-medium text-gray-800">{l.stock_received_qty}</div>
                                  </div>
                                  <div>
                                    <div className="text-xs text-gray-500">Ready to Add</div>
                                    <div className="font-medium text-gray-800">{Number(l.ready_qty ?? 0)}</div>
                                  </div>
                                </div>
                              )}
                              {unsaved && !overReceived && (
                                <p className="text-xs text-blue-700">Unsaved change - click Save QC Results.</p>
                              )}
                              {overReceived && (
                                <p className="text-xs text-red-600">
                                  Accepted + Rejected ({sum}) is more than the received quantity ({l.received_qty}).
                                </p>
                              )}
                              {!readOnly && !overReceived && bothEntered && remaining > 0 && (
                                <p className="text-xs text-yellow-700">
                                  Pending QC: {remaining} {l.uom ?? ''} - this item stays Pending QC until the full received quantity is classified.
                                </p>
                              )}
                              {locked && (
                                <p className="text-xs text-gray-500">
                                  {`This quantity is ${usedByText(l)} - QC result is locked.`}
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-gray-500">
                              This item does not need quality inspection and is cleared for Stores directly.
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {lineMsg && (
                    <p className={`text-sm ${lineMsg.ok ? 'text-green-700' : 'text-red-600'}`}>{lineMsg.text}</p>
                  )}
                  <button
                    onClick={handleSaveLineQc}
                    disabled={saving || !canEditQc}
                    className="w-full flex items-center justify-center gap-2 py-2.5 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {saving ? 'Saving...' : 'Save QC Results'}
                  </button>
                  {!canEditQc && (
                    <p className="text-xs text-amber-700">You have view-only access to QC Inspection.</p>
                  )}
                  <p className="text-xs text-gray-500">
                    {selected.record_type === 'JO' &&
                    (selected.jo_output_mode === 'NEXT_PROCESS' || (selected.trace?.destination && selected.trace.destination !== 'STORES'))
                      ? 'Saving QC results does not change inventory. This Job Order output is not added to Stores from this receipt.'
                      : (
                        <>
                          Saving QC results does not change inventory. Stores adds the cleared quantities with
                          {' '}<strong>Receive into Stock</strong> on the GRN screen.
                        </>
                      )}
                  </p>
                </div>
              ) : selected.record_type === 'WO' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Rework Qty</label>
                    <input
                      type="number"
                      min={0}
                      value={reworkQty}
                      onChange={e => setReworkQty(Number(e.target.value))}
                      className="w-32 border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Reject Reason (if failing)</label>
                    <textarea
                      value={rejectReason}
                      onChange={e => setRejectReason(e.target.value)}
                      rows={2}
                      placeholder="Describe the defect or reason for rejection..."
                      className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                    />
                  </div>
                </div>
              ) : selected.record_type === 'JO' ? (
                <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  This Job Order receipt has no Item lines to inspect, so it cannot be approved or rejected as a whole.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Accepted Qty (on Approve)</label>
                      <input
                        type="number"
                        min={0}
                        max={selected.received_qty ?? undefined}
                        value={acceptedQty}
                        onChange={e => setAcceptedQty(Number(e.target.value))}
                        className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Rejected Qty (on Approve)</label>
                      <input
                        type="number"
                        min={0}
                        max={selected.received_qty ?? undefined}
                        value={rejectedQty}
                        onChange={e => setRejectedQty(Number(e.target.value))}
                        className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">
                    On <strong>Reject / Fail</strong>, the full received quantity ({Number(selected.received_qty ?? 0)}) is recorded as rejected.
                    On <strong>Approve / Pass</strong>, only the Accepted Qty above is added to Inventory Levels.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Reject Reason (if failing)</label>
                    <textarea
                      value={rejectReason}
                      onChange={e => setRejectReason(e.target.value)}
                      rows={2}
                      placeholder="Describe the defect or reason for rejection..."
                      className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                    />
                  </div>
                </div>
              )}

              {/* Action buttons */}
              {!selected.line_flow && selected.record_type !== 'JO' && (
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => handleAction('Pass')}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-green-600 text-white rounded-lg font-semibold text-sm hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Approve / Pass'}
                </button>
                <button
                  onClick={() => handleAction('Fail')}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 text-white rounded-lg font-semibold text-sm hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <XCircle className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Reject / Fail'}
                </button>
              </div>
              )}

              {selected.inspection_status === 'Fail' && selected.reject_reason && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-red-700">
                    <strong>Reject reason:</strong> {selected.reject_reason}
                    {Number(selected.rework_qty) > 0 && (
                      <span className="ml-2">(Rework: {selected.rework_qty} Nos)</span>
                    )}
                  </div>
                </div>
              )}

              {/* Rework WO created banner */}
              {selected.record_type === 'WO' && selected.inspection_status === 'Fail' && Number(selected.rework_qty) > 0 && (
                <div className="bg-orange-50 border border-orange-300 rounded-lg p-3 flex items-start gap-2">
                  <Wrench className="w-4 h-4 text-orange-500 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-orange-800">
                    <strong>Rework order created</strong> — {Number(selected.rework_qty)} {selected.work_order?.component_name ?? 'items'} queued for rework at{' '}
                    <strong>{selected.work_center_code ?? 'same work centre'}</strong>.
                    Work order status set to <strong>Rework</strong>. Track progress in the Rework module.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
