'use client'

import React, { useState, useCallback, useRef } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import Link from 'next/link'
import { normCode, parseReceivedQty, grnToday } from '@/lib/grn-receipts'
import type { JoProgress } from '@/lib/grn-jo-progress'
import {
  Plus, Search, RefreshCw, CheckCircle, XCircle, Clock,
  ChevronLeft, ChevronRight, Eye, Edit2, ClipboardList,
} from 'lucide-react'

// ── types ─────────────────────────────────────────────────────────────────────
interface GRN {
  id: string
  grn_number: string
  grn_date: string
  status: string
  source_type: string
  source_reference_no: string | null
  wo_number: string | null
  component_code: string | null
  component_name: string | null
  uom: string | null
  po_jo_qty: number
  received_qty: number
  accepted_qty: number
  rejected_qty: number
  supplier_name: string | null
  inspector_name: string | null
  destination: string | null
  remarks: string | null
  source_id?: string | null
  supplier_code?: string | null
  invoice_number?: string | null
  invoice_date?: string | null
  invoice_amount?: number | string | null
  dc_number?: string | null
  vehicle_no?: string | null
  qc_remarks?: string | null
  rejection_reason?: string | null
  received_by_name?: string | null
  received_at?: string | null
  created_at?: string | null
  amendment_count?: number
  ready_for_stores?: boolean
  source_sending_id?: string | null
  rework_reference?: string | null
  receipt_status?: 'Draft' | 'Created'
  raw_material_only?: boolean
  item_types?: string[]
  grn_type?: string
  jo_return?: string
  readiness?: { label: string; qty: number; uom: string }[]
}

// One actual sending of goods to a vendor that can be returned against (original JO sending or a recorded RW sending).
interface JoSendingInfo {
  sending_id: string
  kind: 'ORIGINAL' | 'RW'
  rework_reference: string | null
  jo_number: string
  wo_number: string | null
  process: string | null
  vendor_name: string | null
  sent_date: string
  sent_qty: number
  due_qty: number
  component_code: string | null
  component_name: string | null
  uom: string | null
  link_error?: string | null
}

// RW sendings already carry the Job Order number in their reference (e.g. JO-2026-00022/RW-01).
const sendingLabel = (s: { jo_number: string; kind: 'ORIGINAL' | 'RW'; rework_reference: string | null }) =>
  s.kind === 'RW' && s.rework_reference ? s.rework_reference : s.jo_number

const STATUS_COLORS: Record<string, string> = {
  'Draft':               'bg-gray-100 text-gray-700',
  'Created':             'bg-indigo-100 text-indigo-700',
  'Inspected':           'bg-blue-100 text-blue-700',
  'Accepted':            'bg-green-100 text-green-700',
  'Partially Accepted':  'bg-yellow-100 text-yellow-800',
  'Rejected':            'bg-red-100 text-red-700',
}

const fetcher = (url: string) => fetch(url).then(r => r.json())

// ── GRN Form Modal ────────────────────────────────────────────────────────────
interface EligiblePO {
  id: string
  po_number: string
  status: string
  row_kind?: string
  supplier_name: string | null
  supplier_code: string | null
}

interface PoItem {
  key: string
  po_source_claim_id?: string | null
  source_label?: string
  item_code: string
  item_name: string
  uom: string
  po_qty: number
  qc_required: boolean | null
  whole_number_only: boolean
  previously_received: number
  remaining: number
  max_receivable?: number
}

interface PreviousGrnRow {
  grn_id: string
  grn_number: string
  grn_date: string | null
  item_code: string
  item_name: string
  uom: string
  received_qty: number
}

interface GrnLineRow {
  id?: string
  po_source_claim_id?: string | null
  inspection_status?: string | null
  accepted_qty?: number | string | null
  rejected_qty?: number | string | null
  qc_remarks?: string | null
  stock_received_qty?: number | string | null
  previously_received?: number | null
  remaining_to_receive?: number | null
  current_stock?: number | string | null
  ready_qty?: number
  heat_receipts?: {
    heat_no: string
    material_qty: number
    uom: string | null
    qc_status: string
    received: boolean
    received_qty: number
    stock_receipt_date: string | null
    recorded_at: string | null
    recorded_by: string | null
  }[]
  item_code: string | null
  item_name: string | null
  uom: string | null
  ordered_qty: number | string | null
  received_qty: number | string | null
  qc_required: boolean | null
  raw_material_testing?: boolean
}

interface AmendmentDetails {
  header?: Record<string, string | number | null>
  lines?: { item_code: string; item_name?: string; received_qty: number | string }[]
}

interface Amendment {
  id: string
  amendment_no: number
  reason: string
  previous_details: AmendmentDetails
  amended_details: AmendmentDetails
  amended_by_name: string | null
  amended_at: string
}

interface GrnDetail {
  grn: GRN & { amendment_count?: number }
  lineItems: GrnLineRow[]
  amendments: Amendment[]
  downstreamLocked: boolean
  stockReceiptEnabled?: boolean
  poReview?: { required: boolean; changes: string[] } | null
  joSource?: JoSendingInfo | null
  joProgress?: JoProgress | null
  joUse?: { qc?: boolean; stock?: boolean; rework?: boolean; next_op?: boolean; used?: boolean } | null
  error?: string
}

// Only the live version of a PO that has been released can be received against.
const RECEIVABLE_PO_STATUSES = ['Released', 'Partially Received']

const REQUIRED_DELIVERY_FIELDS: { key: 'invoice_number' | 'invoice_date' | 'vehicle_no'; label: string }[] = [
  { key: 'invoice_number', label: 'Invoice Number' },
  { key: 'invoice_date',   label: 'Invoice Date' },
  { key: 'vehicle_no',     label: 'Vehicle No.' },
]

const AMENDMENT_HEADER_LABELS: Record<string, string> = {
  grn_date: 'GRN Date', invoice_number: 'Invoice Number', invoice_date: 'Invoice Date',
  invoice_amount: 'Invoice Amount', vehicle_no: 'Vehicle No.', dc_number: 'DC Number',
  destination: 'Destination', remarks: 'Receipt Remarks',
}

type SubmitAction = 'draft' | 'create' | 'amend'
type FormMode = 'new' | 'draft' | 'view' | 'amend'

const fmtQty = (n: number | string | null | undefined) => {
  const v = Number(n)
  return Number.isFinite(v) ? String(Number(v.toFixed(3))) : '0'
}

function sameValue(a: unknown, b: unknown) {
  const x = a ?? ''
  const y = b ?? ''
  if (x !== '' && y !== '' && Number.isFinite(Number(x)) && Number.isFinite(Number(y))) return Number(x) === Number(y)
  return String(x) === String(y)
}

function describeAmendment(a: Amendment): string[] {
  const out: string[] = []
  const prevH = a.previous_details?.header ?? {}
  const newH = a.amended_details?.header ?? {}
  for (const [key, label] of Object.entries(AMENDMENT_HEADER_LABELS)) {
    if (!sameValue(prevH[key], newH[key])) out.push(`${label}: ${prevH[key] ?? '—'} → ${newH[key] ?? '—'}`)
  }
  const prevL = new Map((a.previous_details?.lines ?? []).map(l => [normCode(l.item_code), l]))
  const newL  = new Map((a.amended_details?.lines  ?? []).map(l => [normCode(l.item_code), l]))
  for (const [k, l] of newL) {
    const before = prevL.get(k)
    if (!before) out.push(`${l.item_code}: added, Received Qty ${fmtQty(l.received_qty)}`)
    else if (!sameValue(before.received_qty, l.received_qty))
      out.push(`${l.item_code}: Received Qty ${fmtQty(before.received_qty)} → ${fmtQty(l.received_qty)}`)
  }
  for (const [k, l] of prevL) {
    if (!newL.has(k)) out.push(`${l.item_code}: removed (was ${fmtQty(l.received_qty)})`)
  }
  return out
}

// Most this GRN can receive: PO Qty minus every other created GRN. Differs from the displayed
// "Remaining to Receive" only when amending a GRN that is itself already counted.
const maxReceivable = (item: PoItem) => item.max_receivable ?? item.remaining

function qtyError(item: PoItem, raw: string, enforceRemaining: boolean): string | null {
  const n = parseReceivedQty(raw)
  if (!Number.isFinite(n)) return 'Enter a number'
  if (n < 0) return 'Cannot be negative'
  if (item.whole_number_only && !Number.isInteger(n)) return 'Whole numbers only'
  if (Number(n.toFixed(3)) !== n) return 'Max 3 decimals'
  if (enforceRemaining && n > maxReceivable(item)) return `Max ${fmtQty(maxReceivable(item))}`
  return null
}

function QcBadge({ value }: { value: boolean | null }) {
  const cls = value === true ? 'bg-green-100 text-green-700' : value === false ? 'bg-gray-100 text-gray-600' : 'bg-yellow-50 text-yellow-700'
  return (
    <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${cls}`}>
      {value === true ? 'Yes' : value === false ? 'No' : 'Not set'}
    </span>
  )
}

type QcState = 'na' | 'pending' | 'done' | 'missing' | 'legacy' | 'rmt'

const QC_STATE_LABEL: Record<QcState, { text: string; cls: string }> = {
  rmt:     { text: 'Raw Material Testing', cls: 'bg-blue-100 text-blue-700' },
  na:      { text: 'QC Not Required', cls: 'bg-gray-100 text-gray-600' },
  pending: { text: 'Pending QC',      cls: 'bg-yellow-100 text-yellow-800' },
  done:    { text: 'QC Done',         cls: 'bg-green-100 text-green-700' },
  missing: { text: 'QC flag missing', cls: 'bg-red-100 text-red-700' },
  legacy:  { text: '—',               cls: 'text-gray-400' },
}

function GRNFormModal({
  initial,
  presetPoId,
  onClose,
  onSaved,
}: {
  initial?: GRN
  presetPoId?: string
  onClose: () => void
  onSaved: () => void
}) {
  const { data: detail, mutate: reloadDetail } = useSWR<GrnDetail>(
    initial ? `/api/grn/${initial.id}` : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  // Job Order returns go back to the (refreshed) read-only view after an amendment, or after Cancel in amend mode.
  const [formKey, setFormKey] = useState(0)

  if (initial && !detail?.grn) {
    return (
      <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-2xl px-6 py-8 text-sm text-gray-600 flex flex-col items-center gap-3">
          <p>{detail?.error ?? 'Loading GRN…'}</p>
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded text-sm hover:bg-gray-50">Close</button>
        </div>
      </div>
    )
  }
  return (
    <GRNForm
      key={formKey}
      detail={initial ? detail : undefined}
      presetPoId={presetPoId}
      onClose={onClose}
      onSaved={onSaved}
      onAmended={initial ? async () => { await reloadDetail(); setFormKey(k => k + 1) } : undefined}
      onResetToView={initial ? () => setFormKey(k => k + 1) : undefined}
    />
  )
}

// Opens an earlier saved GRN read-only on top of the current entry. It never saves, amends or receives anything.
function PreviousGrnViewer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: detail } = useSWR<GrnDetail>(`/api/grn/${id}`, fetcher, { revalidateOnFocus: false })
  if (!detail?.grn) {
    return (
      <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-2xl px-6 py-8 text-sm text-gray-600 flex flex-col items-center gap-3">
          <p>{detail?.error ?? 'Loading GRN…'}</p>
          <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-300 rounded text-sm hover:bg-gray-50">Close</button>
        </div>
      </div>
    )
  }
  return <GRNForm detail={detail} previewOnly onClose={onClose} onSaved={() => {}} />
}

function GRNForm({
  detail,
  presetPoId,
  onClose,
  onSaved,
  onAmended,
  onResetToView,
  previewOnly = false,
}: {
  detail?: GrnDetail
  presetPoId?: string
  onClose: () => void
  onSaved: () => void
  onAmended?: () => Promise<void>
  onResetToView?: () => void
  previewOnly?: boolean
}) {
  const initial = detail?.grn
  const [mode, setMode] = useState<FormMode>(() =>
    !initial ? 'new' : initial.status === 'Draft' ? 'draft' : 'view'
  )
  const [form, setForm] = useState(() => ({
    grn_date:            initial?.grn_date ?? grnToday(),
    source_id:           initial?.source_id ?? presetPoId ?? '',
    source_reference_no: initial?.source_reference_no ?? '',
    supplier_name:       initial?.supplier_name ?? '',
    invoice_number:      initial?.invoice_number ?? '',
    invoice_date:        initial?.invoice_date ?? '',
    invoice_amount:      initial?.invoice_amount != null ? String(initial.invoice_amount) : '',
    dc_number:           initial?.dc_number ?? '',
    vehicle_no:          initial?.vehicle_no ?? '',
    remarks:             initial?.remarks ?? '',
  }))
  const [qtys, setQtys] = useState<Record<string, string>>(() => {
    const q: Record<string, string> = {}
    for (const li of detail?.lineItems ?? []) {
      if (li.item_code) q[li.po_source_claim_id || normCode(li.item_code)] = fmtQty(li.received_qty)
    }
    if ((detail?.lineItems ?? []).length === 0 && initial?.component_code && Number(initial.received_qty) > 0) {
      q[normCode(initial.component_code)] = fmtQty(initial.received_qty)
    }
    return q
  })
  // Source Type and the selected sending are chosen once on a new GRN; a PO-launched receipt stays on its PO.
  const [sourceType, setSourceType] = useState<'PO' | 'JO'>(() => (initial?.source_type === 'JO' ? 'JO' : 'PO'))
  const [joSendingId, setJoSendingId] = useState<string>(() => initial?.source_sending_id ?? '')
  const isJo = sourceType === 'JO'
  const [reason,  setReason]  = useState('')
  const [saving,  setSaving]  = useState(false)
  const [error,   setError]   = useState('')
  const [missing, setMissing] = useState<string[]>([])
  const [poReviewAck, setPoReviewAck] = useState(false)
  const [receiving, setReceiving] = useState(false)
  const [receiveMsg, setReceiveMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const submittingRef = useRef(false)
  const receivingRef = useRef(false)
  const requestKeyRef = useRef<string>(crypto.randomUUID())

  const set = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }))

  const isNew      = mode === 'new'
  const editable   = mode !== 'view'
  const qtyLocked  = mode === 'amend' && !!detail?.downstreamLocked

  const progress = detail?.joProgress ?? null
  const progressByLine = new Map((progress?.lines ?? []).map(p => [p.line_id, p]))
  const joUnresolved = isJo && !!progress && !progress.resolved
  const joIntermediate = isJo && !!progress && progress.resolved && progress.output_mode === 'NEXT_PROCESS'

  const readyLines = (detail?.lineItems ?? []).filter(l => l.id && Number(l.ready_qty) > 0)
  const canReceive = !previewOnly && mode === 'view' && !!detail?.stockReceiptEnabled && readyLines.length > 0
    && !joUnresolved && !joIntermediate

  async function receiveIntoStock() {
    if (!initial || receivingRef.current || !canReceive) return
    receivingRef.current = true
    setReceiving(true)
    setReceiveMsg(null)
    try {
      const res = await fetch(`/api/grn/${initial.id}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination: initial.destination || 'Stores',
          expected: readyLines.map(l => ({ line_id: l.id, qty: Number(l.ready_qty) })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setReceiveMsg({ ok: false, text: json.error ?? 'Could not receive into stock. Nothing was added.' })
      } else {
        setReceiveMsg({ ok: true, text: 'Ready quantities were added to inventory.' })
      }
      onSaved()
    } catch {
      setReceiveMsg({ ok: false, text: 'Could not reach the server. Nothing was added - please check and try again.' })
    } finally {
      receivingRef.current = false
      setReceiving(false)
    }
  }

  // The PO is picked once on a new GRN; afterwards the PO, source type and supplier are locked.
  const poLocked = !isNew || !!form.source_id
  const sourceTypeLocked = !isNew || !!presetPoId || (!isJo && !!form.source_id)
  const { data: poData } = useSWR<{ purchaseOrders: EligiblePO[] }>(
    isNew && !isJo ? '/api/purchase-orders?page_size=100' : null,
    fetcher
  )
  const { data: joListData } = useSWR<{ sendings?: JoSendingInfo[]; error?: string }>(
    isNew && isJo ? '/api/grn/jo-sendings' : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  // Older saved receipts have no sending link of their own; their history uses the sending the server resolved.
  const joLoadId = joSendingId || detail?.joSource?.sending_id || ''
  const joUrl = isJo && joLoadId
    ? `/api/grn/jo-sendings?sending_id=${encodeURIComponent(joLoadId)}${initial ? `&exclude_grn_id=${initial.id}` : ''}`
    : null
  const { data: joData, mutate: reloadJo } = useSWR<{ source?: JoSendingInfo; items?: PoItem[]; previous_grns?: PreviousGrnRow[]; error?: string }>(
    joUrl,
    fetcher,
    { revalidateOnFocus: false },
  )
  // Saved receipts show the source recorded with the GRN; a new one shows the freshly loaded sending.
  const joSource: JoSendingInfo | null = joData?.source ?? detail?.joSource ?? null
  const eligiblePOs = (poData?.purchaseOrders ?? []).filter(
    p => (!p.row_kind || p.row_kind === 'active') && RECEIVABLE_PO_STATUSES.includes(p.status)
  )

  const linesUrl = !isJo && form.source_id
    ? `/api/grn/po-lines?po_id=${encodeURIComponent(form.source_id)}${initial ? `&exclude_grn_id=${initial.id}` : ''}`
    : null
  const { data: linesData, mutate: reloadLines } = useSWR<{
    po?: { id: string; po_number: string; status: string; supplier_name: string | null; supplier_code: string | null }
    items?: PoItem[]
    previous_grns?: PreviousGrnRow[]
    source_safety?: { safe: boolean; error: string | null; conflicting_item_codes: string[] }
    error?: string
  }>(
    linesUrl,
    fetcher,
    { revalidateOnFocus: false },
  )
  const poItems = (isJo ? joData?.items : linesData?.items) ?? []
  const itemsData = isJo ? joData : linesData
  const previousGrns: PreviousGrnRow[] = (isJo ? joData?.previous_grns : linesData?.previous_grns) ?? []
  const [previewGrnId, setPreviewGrnId] = useState<string | null>(null)
  const hasSource = isJo ? !!joSendingId : !!form.source_id
  const reloadItems = () => (isJo ? reloadJo() : reloadLines())
  // Supplier and PO reference come from the PO itself, so a PO opened from its details page needs no selection.
  const poRefShown = form.source_reference_no || linesData?.po?.po_number || ''
  const supplierShown = isJo
    ? (joSource?.vendor_name ?? form.supplier_name ?? '')
    : form.supplier_name || linesData?.po?.supplier_name || ''
  const poNotReceivable = !isJo && isNew && !!linesData?.po && !RECEIVABLE_PO_STATUSES.includes(linesData.po.status)
  const reviewPending = mode === 'draft' && !isJo && !!detail?.poReview?.required && !poReviewAck

  function changeSourceType(next: 'PO' | 'JO') {
    if (sourceTypeLocked || next === sourceType) return
    setSourceType(next)
    setJoSendingId('')
    setQtys({})
    setError('')
  }

  function handleSendingSelect(id: string) {
    setJoSendingId(id)
    setQtys({})
    setError('')
  }

  function handlePoSelect(poNumber: string) {
    const po = eligiblePOs.find(p => p.po_number === poNumber)
    if (!po) return
    setQtys({})
    setForm(f => ({
      ...f,
      source_id:           po.id,
      source_reference_no: po.po_number,
      supplier_name:       po.supplier_name ?? '',
    }))
  }

  async function submit(action: SubmitAction) {
    if (submittingRef.current) return
    setError('')
    setMissing([])

    if (isNew && !hasSource) {
      setError(isJo ? 'Select the sending this return is against.' : 'Select the Purchase Order this delivery is against.')
      return
    }
    if (isJo && joData?.error) {
      setError(`${joData.error} Nothing can be received against this sending.`)
      return
    }
    if (isJo && joSource && form.grn_date < joSource.sent_date) {
      setError(`GRN Date cannot be before the Sent Date (${joSource.sent_date}) of the selected sending.`)
      return
    }
    if (!isJo && linesData?.source_safety?.safe === false) {
      setError(linesData.source_safety.error || 'This GRN requires an exact source-claim-aware receipt workflow.')
      return
    }
    if (poNotReceivable) {
      setError('Only the current released Purchase Order can be received against.')
      return
    }
    if (action === 'create' && reviewPending) {
      setError('Review the changed Purchase Order details and confirm before creating the GRN.')
      return
    }
    if (!form.grn_date) {
      setError('GRN Date is required.')
      return
    }
    if (form.grn_date > grnToday()) {
      setError('GRN Date cannot be a future date.')
      return
    }
    if (poItems.length === 0) {
      setError(isJo ? 'The sending details have not loaded yet.' : 'The Purchase Order items have not loaded yet.')
      return
    }

    if (!qtyLocked) {
      for (const item of poItems) {
        const msg = qtyError(item, qtys[item.key] ?? '', action !== 'draft')
        if (msg) {
          setError(`${item.item_code}: ${msg}.`)
          return
        }
      }
    }
    if (action !== 'draft' && !poItems.some(i => parseReceivedQty(qtys[i.key] ?? '') > 0)) {
      setError('Enter a Received Qty greater than zero for at least one item.')
      return
    }
    if (action !== 'draft') {
      const gaps = REQUIRED_DELIVERY_FIELDS.filter(f => !String(form[f.key] ?? '').trim())
      if (gaps.length > 0) {
        setMissing(gaps.map(g => g.key))
        setError(`Required before creating the GRN: ${gaps.map(g => g.label).join(', ')}.`)
        return
      }
    }
    if (action === 'amend' && !reason.trim()) {
      setError('Reason for Amendment is required.')
      return
    }

    submittingRef.current = true
    setSaving(true)
    try {
      const payload = {
        action,
        ...(initial ? { id: initial.id } : {}),
        source_type:    isJo ? 'JO' : 'PO',
        ...(isJo ? { sending_id: joSendingId } : { source_id: form.source_id }),
        grn_date:       form.grn_date,
        invoice_number: form.invoice_number.trim() || null,
        invoice_date:   form.invoice_date || null,
        invoice_amount: form.invoice_amount || null,
        dc_number:      form.dc_number.trim() || null,
        vehicle_no:     form.vehicle_no.trim() || null,
        remarks:        form.remarks.trim() || null,
        lines:          poItems.map(i => ({ item_code: i.item_code, po_source_claim_id: i.po_source_claim_id ?? null, received_qty: qtys[i.key] ?? '' })),
        ...(action === 'create' ? { request_key: requestKeyRef.current } : {}),
        ...(poReviewAck ? { po_review_ack: true } : {}),
        ...(action === 'amend'
          ? { reason: reason.trim(), expected_version: initial?.amendment_count ?? 0 }
          : {}),
      }
      const res = await fetch('/api/grn', {
        method: initial ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) {
        if (Array.isArray(json.missing)) setMissing(json.missing)
        if (json.field === 'invoice_number' || String(json.error ?? '').includes('Duplicate Invoice Number:')) {
          setMissing(['invoice_number'])
        }
        setError(json.error ?? 'Failed to save')
        reloadItems()
        return
      }
      onSaved()
      if (action === 'amend' && isJo && onAmended) {
        await onAmended()
        return
      }
      onClose()
    } catch {
      setError('Could not reach the server. Nothing was changed — please try again.')
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (mode === 'view') return
    submit(mode === 'amend' ? 'amend' : 'create')
  }

  const inputCls = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full focus:outline-none focus:ring-1 focus:ring-blue-400'
  const readOnlyCls = `${inputCls} bg-gray-100 text-gray-600 cursor-not-allowed`
  const fieldCls = (editableField: boolean, key?: string) =>
    !editableField
      ? readOnlyCls
      : key && missing.includes(key)
        ? 'border border-red-500 rounded px-2 py-1.5 text-sm w-full focus:outline-none focus:ring-1 focus:ring-red-400'
        : inputCls
  const labelCls = 'block text-xs font-semibold text-gray-500 mb-1'
  const thCls = 'px-3 py-2 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap'
  const statusLabel = initial ? initial.status : 'Not saved yet'

  const title =
    mode === 'new'   ? 'New Goods Receipt Note'
    : mode === 'draft' ? `Edit Draft GRN — ${initial!.grn_number}`
    : mode === 'amend' ? `Amend GRN — ${initial!.grn_number}`
    : `GRN — ${initial!.grn_number}`

  // Read-only view lists only the lines that were received on this GRN.
  const viewRows = (() => {
    const saved = detail?.lineItems ?? []
    if (saved.length > 0) {
      return saved.map(li => {
        const item = poItems.find(p => p.key === (li.po_source_claim_id ?? normCode(li.item_code)))
        const qc = typeof li.qc_required === 'boolean' ? li.qc_required : null
        const pending = (li.inspection_status ?? 'Pending') === 'Pending'
        const viewPoQty = item?.po_qty ?? (Number(li.ordered_qty) || 0)
        const viewReceived = Number(li.received_qty) || 0
        return {
          lineId: (li.id as string | undefined) ?? '',
          code: li.item_code ?? '—',
          name: li.item_name ?? item?.item_name ?? '—',
          uom: li.uom ?? item?.uom ?? '—',
          poQty: viewPoQty,
          // Both come from the server: earlier-created GRNs only, and the current PO balance.
          previous: li.previously_received ?? item?.previously_received as number | undefined,
          remaining: li.remaining_to_receive ?? item?.remaining as number | undefined,
          received: viewReceived,
          qc,
          qcState: (li.raw_material_testing === true ? 'rmt' : qc === false ? 'na' : qc === true ? (pending ? 'pending' : 'done') : 'missing') as QcState,
          accepted: Number(li.accepted_qty) || 0,
          rejected: Number(li.rejected_qty) || 0,
          remarks: li.qc_remarks ?? '',
          inStock: Number(li.current_stock) || 0,
          stockReceived: Number(li.stock_received_qty) || 0,
          ready: Number(li.ready_qty) || 0,
        }
      })
    }
    if (!initial) return []
    return [{
      lineId: '',
      code: initial.component_code ?? '—', name: initial.component_name ?? '—', uom: initial.uom ?? '—',
      poQty: Number(initial.po_jo_qty) || 0, previous: undefined as number | undefined, remaining: undefined as number | undefined,
      received: Number(initial.received_qty) || 0, qc: null as boolean | null,
      qcState: 'legacy' as QcState,
      accepted: Number(initial.accepted_qty) || 0, rejected: Number(initial.rejected_qty) || 0,
      remarks: initial.qc_remarks ?? '', inStock: 0, stockReceived: 0, ready: 0,
    }]
  })()

  // Job Order receipts: read-only QC breakup and operation-aware readiness (values come from the server).
  const joCols = isJo && mode === 'view'
  const showStockReceivedCol = !joIntermediate
  const viewColSpan = 15 + (joCols ? 4 : 0) - (joCols && !showStockReceivedCol ? 1 : 0)
  const unavailable = <span className="text-amber-700 text-xs">Unavailable</span>
  const optQty = (v: number | null | undefined) => (v === null || v === undefined ? unavailable : fmtQty(v))

  return (
    <>
    <div className={`fixed inset-0 bg-black/40 ${previewOnly ? 'z-[60]' : 'z-50'} flex items-center justify-center p-4`}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-base font-bold text-gray-800">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 text-xl font-bold">&times;</button>
        </div>
        <form onSubmit={handleSubmit} noValidate className="px-6 py-4 space-y-4">
          {error && <p className="text-red-600 text-sm" role="alert">{error}</p>}
          {mode === 'view' && (
            <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded px-3 py-2">
              This GRN has been created and is read-only. Use <strong>Amend GRN</strong> to correct an entry mistake.
              For another delivery, create a new GRN.
            </p>
          )}
          {mode === 'draft' && (
            <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded px-3 py-2">
              Draft — quantities here are not counted against the PO until you click Create GRN.
            </p>
          )}
          {mode === 'draft' && detail?.poReview?.required && (
            <div className="text-sm bg-amber-50 border border-amber-300 rounded px-3 py-2 space-y-2" role="alert">
              <p className="font-semibold text-amber-800">
                The Purchase Order changed after this draft was saved. The details below now show the latest released PO.
              </p>
              <ul className="list-disc pl-5 text-xs text-amber-900 space-y-0.5">
                {detail.poReview.changes.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
              <label className="flex items-center gap-2 text-xs text-amber-900 font-medium">
                <input type="checkbox" checked={poReviewAck} onChange={e => setPoReviewAck(e.target.checked)} />
                I have reviewed these changes and the received quantities below.
              </label>
            </div>
          )}
          {poNotReceivable && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2" role="alert">
              This Purchase Order is {linesData?.po?.status}. Only the current released Purchase Order can be received against.
            </p>
          )}

          {/* Row 1 */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>GRN No.</label>
              <input className={readOnlyCls} readOnly tabIndex={-1}
                value={initial?.grn_number ?? ''} placeholder="Auto-generated on save" />
            </div>
            <div>
              <label className={labelCls}>GRN Date</label>
              <input type="date" className={fieldCls(editable && !(isJo && qtyLocked))} value={form.grn_date}
                readOnly={!editable || (isJo && qtyLocked)}
                title={isJo && qtyLocked ? 'GRN Date can no longer be changed: this receipt is already used.' : undefined}
                max={grnToday()}
                onChange={e => set('grn_date', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <input className={readOnlyCls} readOnly tabIndex={-1} value={statusLabel} />
            </div>
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Source Type</label>
              {sourceTypeLocked ? (
                <input className={readOnlyCls} readOnly tabIndex={-1} value={isJo ? 'JO' : 'PO'} />
              ) : (
                <select className={inputCls} value={sourceType}
                  onChange={e => changeSourceType(e.target.value as 'PO' | 'JO')}>
                  <option value="PO">PO</option>
                  <option value="JO">JO</option>
                </select>
              )}
            </div>
            <div>
              <label className={labelCls}>{isJo ? 'Sending (JO Reference)' : 'PO Reference No.'}</label>
              {isJo ? (
                isNew ? (
                  <select className={inputCls} value={joSendingId}
                    onChange={e => handleSendingSelect(e.target.value)}>
                    <option value="">{joListData ? 'Select sending...' : 'Loading sendings...'}</option>
                    {(joListData?.sendings ?? []).map(s => (
                      <option key={s.sending_id} value={s.sending_id} disabled={!!s.link_error}
                        title={s.link_error ?? undefined}>
                        {sendingLabel(s)} — {s.vendor_name ?? 'Vendor'} — Due {fmtQty(s.due_qty)}
                        {s.link_error ? ` — Blocked: ${s.link_error}` : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input className={readOnlyCls} readOnly tabIndex={-1}
                    value={joSource ? sendingLabel(joSource) : (initial?.source_reference_no ?? '')} />
                )
              ) : poLocked ? (
                <input className={readOnlyCls} readOnly tabIndex={-1} value={poRefShown} />
              ) : (
                <select className={inputCls} value={form.source_reference_no}
                  onChange={e => handlePoSelect(e.target.value)}>
                  <option value="">{poData ? 'Select PO...' : 'Loading POs...'}</option>
                  {eligiblePOs.map(p => <option key={p.id} value={p.po_number}>{p.po_number}</option>)}
                </select>
              )}
            </div>
            <div>
              <label className={labelCls}>Supplier / Vendor</label>
              <input className={readOnlyCls} readOnly tabIndex={-1}
                placeholder={isJo ? 'Filled from the sending' : 'Filled from the PO'} value={supplierShown} />
            </div>
          </div>

          {isJo && joSource && (
            <div className="grid grid-cols-3 gap-4 bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs text-gray-700">
              <div><span className="font-semibold text-gray-500">Job Order: </span>{joSource.jo_number}</div>
              <div><span className="font-semibold text-gray-500">Work Order: </span>{joSource.wo_number ?? '—'}</div>
              <div><span className="font-semibold text-gray-500">Process: </span>{joSource.process ?? '—'}</div>
              <div><span className="font-semibold text-gray-500">Sent Date: </span>{joSource.sent_date}</div>
              <div><span className="font-semibold text-gray-500">Sent Qty: </span>{fmtQty(joSource.sent_qty)}</div>
              <div><span className="font-semibold text-gray-500">Source: </span>{joSource.kind === 'RW' ? `Rework ${joSource.rework_reference ?? ''}` : 'Original sending'}</div>
            </div>
          )}
          {isJo && joData?.error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2" role="alert">{joData.error}</p>
          )}

          {joCols && joUnresolved && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2" role="alert">
              <p className="font-semibold">Receipt progress is unavailable for this return.</p>
              <ul className="list-disc ml-4 mt-1">
                {progress!.reasons.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
              <p className="mt-1">Next-process and stock actions stay blocked until the source can be resolved. Saved receipt and QC history are not changed.</p>
            </div>
          )}
          {joCols && !detail?.joProgress && detail && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2" role="alert">
              Receipt progress could not be loaded. Close and reopen this GRN to refresh.
            </p>
          )}
          {joCols && progress?.resolved && progress.operation && (
            <p className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded px-3 py-2">
              <span className="font-semibold text-gray-500">Operation: </span>{progress.operation}
              {' · '}
              {progress.output_mode === 'NEXT_PROCESS'
                ? <>Intermediate output — goes to <strong>{progress.next_operation}</strong></>
                : <>Final output</>}
            </p>
          )}

          {/* Item lines */}
          <div>
            <p className="text-xs font-semibold text-gray-500 mb-1">
              Items {mode === 'view' ? 'Received' : isJo ? 'in this sending' : 'in this PO'}
            </p>
            <div className="border border-gray-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className={thCls}>Item Code</th>
                    <th className={thCls}>Item Name</th>
                    <th className={thCls}>UOM</th>
                    <th className={`${thCls} text-right`}>{isJo ? 'Sent Qty' : 'PO Quantity'}</th>
                    <th className={`${thCls} text-right`}>Previously Received</th>
                    <th className={`${thCls} text-right`}>Remaining to Receive</th>
                    <th className={`${thCls} text-right`}>Received Qty</th>
                    <th className={thCls}>QC Required</th>
                    {mode === 'view' && (
                      <>
                        <th className={thCls}>QC Status</th>
                        <th className={`${thCls} text-right`}>Accepted Qty</th>
                        <th className={`${thCls} text-right`}>Rejected Qty</th>
                        {joCols && (
                          <>
                            <th className={`${thCls} text-right`}>Pending QC Qty</th>
                            <th className={`${thCls} text-right`}>Rework Qty</th>
                            <th className={`${thCls} text-right`}>Non-reusable Qty</th>
                            <th className={`${thCls} text-right`}>Rework Pending Qty</th>
                          </>
                        )}
                        <th className={thCls}>QC Remarks</th>
                        <th className={`${thCls} text-right`}>{joIntermediate ? 'Ready for Next Process' : 'Ready to Add'}</th>
                        {showStockReceivedCol && <th className={`${thCls} text-right`}>Received into Stock Qty</th>}
                        <th className={`${thCls} text-right`}>Current Stock</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {mode === 'view' ? (
                    viewRows.length === 0 ? (
                      <tr><td colSpan={viewColSpan} className="text-center py-6 text-gray-400 text-sm">No item lines on this GRN.</td></tr>
                    ) : viewRows.map((r, idx) => {
                      const jp = joCols && r.lineId ? progressByLine.get(r.lineId) : undefined
                      // A partly inspected JO line already has saved results: show them instead of "Pending QC".
                      const showSaved = !!jp && r.qcState === 'pending' && jp.accepted_qty !== null
                      return (
                      <tr key={`${r.code}-${idx}`}>
                        <td className="px-3 py-2 whitespace-nowrap font-medium text-gray-800">{r.code}</td>
                        <td className="px-3 py-2 text-gray-700">{r.name}</td>
                        <td className="px-3 py-2 text-gray-600">{r.uom}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtQty(r.poQty)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.previous === undefined ? '—' : fmtQty(r.previous)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.remaining === undefined ? '—' : fmtQty(r.remaining)}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-gray-900">{fmtQty(r.received)}</td>
                        <td className="px-3 py-2"><QcBadge value={r.qc} /></td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${QC_STATE_LABEL[r.qcState].cls}`}>
                            {QC_STATE_LABEL[r.qcState].text}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-green-700">
                          {showSaved ? fmtQty(jp!.accepted_qty as number)
                            : r.qcState === 'pending' ? <span className="text-yellow-700 text-xs">Pending QC</span>
                            : r.qcState === 'na' || r.qcState === 'missing' || r.qcState === 'rmt' ? '—' : fmtQty(r.accepted)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-red-600">
                          {showSaved ? fmtQty((jp!.rejected_qty ?? 0))
                            : r.qcState === 'pending' ? <span className="text-yellow-700 text-xs">Pending QC</span>
                            : r.qcState === 'na' || r.qcState === 'missing' || r.qcState === 'rmt' ? '—' : fmtQty(r.rejected)}
                        </td>
                        {joCols && (
                          <>
                            <td className="px-3 py-2 text-right tabular-nums text-yellow-700">
                              {!jp ? unavailable : jp.qc_state === 'na' ? '—' : optQty(jp.pending_qc_qty)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {!jp ? unavailable : jp.qc_state === 'na' ? '—' : jp.qc_state === 'pending' && !showSaved ? '—' : optQty(jp.rework_qty)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {!jp ? unavailable : jp.qc_state === 'na' ? '—' : jp.qc_state === 'pending' && !showSaved ? '—' : optQty(jp.non_reusable_qty)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold">
                              {!jp ? unavailable : jp.qc_state === 'na' ? '—' : jp.qc_state === 'pending' && !showSaved ? '—' : optQty(jp.rework_pending_qty)}
                            </td>
                          </>
                        )}
                        <td className="px-3 py-2 text-gray-600 max-w-[220px] whitespace-pre-wrap break-words">
                          {r.qcState === 'pending' ? <span className="text-yellow-700 text-xs">Pending QC</span> : r.qcState === 'rmt' ? '—' : (r.remarks || '—')}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-gray-900">
                          {r.qcState === 'legacy' || r.qcState === 'rmt' ? '—'
                            : joCols && joUnresolved ? unavailable
                            : joCols && joIntermediate ? optQty(jp?.ready_next_qty)
                            : fmtQty(r.ready)}
                        </td>
                        {showStockReceivedCol && (
                          <td className="px-3 py-2 text-right tabular-nums">
                            {r.qcState === 'legacy' ? '—' : joCols && joUnresolved ? unavailable : fmtQty(r.stockReceived)}
                          </td>
                        )}
                        <td className="px-3 py-2 text-right tabular-nums">{r.qcState === 'legacy' ? '—' : fmtQty(r.inStock)}</td>
                      </tr>
                      )
                    })
                  ) : !hasSource ? (
                    <tr><td colSpan={8} className="text-center py-6 text-gray-400 text-sm">{isJo ? 'Select a sending to load its component.' : 'Select a Purchase Order to load its items.'}</td></tr>
                  ) : !itemsData ? (
                    <tr><td colSpan={8} className="text-center py-6 text-gray-400 text-sm">Loading items…</td></tr>
                  ) : poItems.length === 0 ? (
                    <tr><td colSpan={8} className="text-center py-6 text-gray-400 text-sm">{itemsData.error ?? (isJo ? 'This sending has no component to receive.' : 'This Purchase Order has no items.')}</td></tr>
                  ) : poItems.map(item => {
                    const raw = qtys[item.key] ?? ''
                    const msg = qtyLocked ? null : qtyError(item, raw, true)
                    return (
                      <tr key={item.key}>
                        <td className="px-3 py-2 whitespace-nowrap font-medium text-gray-800">{item.item_code}{item.source_label && <div className="text-xs text-blue-700 font-normal">{item.source_label}</div>}</td>
                        <td className="px-3 py-2 text-gray-700">{item.item_name}</td>
                        <td className="px-3 py-2 text-gray-600">{item.uom || '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtQty(item.po_qty)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtQty(item.previously_received)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtQty(item.remaining)}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number" step="any" min="0" inputMode="decimal"
                            aria-label={`Received Qty for ${item.item_code}`}
                            className={`w-28 text-right border rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 ${
                              msg ? 'border-red-500 focus:ring-red-400' : 'border-gray-300 focus:ring-blue-400'
                            } ${qtyLocked || (maxReceivable(item) <= 0 && raw === '') ? 'bg-gray-100 text-gray-500 cursor-not-allowed' : ''}`}
                            value={raw}
                            disabled={qtyLocked || (maxReceivable(item) <= 0 && raw === '')}
                            placeholder="0"
                            onChange={e => setQtys(q => ({ ...q, [item.key]: e.target.value }))}
                          />
                          {msg && <p className="text-[11px] text-red-600 mt-0.5">{msg}</p>}
                        </td>
                        <td className="px-3 py-2"><QcBadge value={item.qc_required} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {mode === 'view' && viewRows.some(r => r.qcState === 'missing') && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2 mt-2">
                QC Required is not set in the Item Master for one or more Items. Correct the Item Master before those Items can go into stock.
              </p>
            )}
            {!isJo && linesData?.source_safety?.safe === false && mode !== 'view' && (
              <p role="alert" className="text-sm text-red-800 bg-red-50 border border-red-300 rounded px-3 py-3 mt-2">
                {linesData.source_safety.error}
              </p>
            )}
            {mode !== 'view' && (
              <p className="text-[11px] text-gray-400 mt-1">
                Enter Received Qty only for items delivered now. Blank or zero lines are left out and stay open for a later delivery.
              </p>
            )}
            {qtyLocked && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 mt-2">
                {isJo
                  ? 'This receipt is already used (QC result, stock posting, next-operation sending or rework sending), so Received Qty and GRN Date can no longer be changed.'
                  : 'QC results or stock posting already exist for this GRN, so Items and Received Qty can no longer be changed.'}
                {' '}You can still correct the delivery details.
              </p>
            )}
          </div>

          {/* Previous GRNs: earlier created receipts of the same source (PO, or the exact sending) */}
          {hasSource && itemsData && !itemsData.error && (
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">Previous GRNs</p>
              <div className="border border-gray-200 rounded-lg overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className={thCls}>GRN No.</th>
                      <th className={thCls}>GRN Date</th>
                      <th className={thCls}>Item</th>
                      <th className={`${thCls} text-right`}>Received Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {previousGrns.length === 0 ? (
                      <tr><td colSpan={4} className="text-center py-4 text-gray-400 text-sm">No earlier GRN has been created for this {isJo ? 'sending' : 'Purchase Order'} yet.</td></tr>
                    ) : previousGrns.map((p, idx) => (
                      <tr key={`${p.grn_id}-${p.item_code}-${idx}`}>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <button type="button" onClick={() => setPreviewGrnId(p.grn_id)}
                            className="font-medium text-blue-600 hover:underline">
                            {p.grn_number}
                          </button>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-gray-700">{p.grn_date ?? '—'}</td>
                        <td className="px-3 py-2 text-gray-700">{p.item_code}{p.item_name && p.item_name !== p.item_code ? ` — ${p.item_name}` : ''}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-gray-900">{fmtQty(p.received_qty)} {p.uom}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-gray-400 mt-1">Click a GRN number to view it. Viewing does not change this entry.</p>
            </div>
          )}

          {/* Rework sendings created from this receipt's rejected pieces (outgoing); the header Rework Reference is the incoming one */}
          {joCols && progress && (
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">Rework sendings from this receipt</p>
              <div className="border border-gray-200 rounded-lg px-3 py-2 text-sm">
                {progress.rework_sendings.length === 0 ? (
                  <p className="text-gray-400">No rework sending has drawn quantity from this receipt yet.</p>
                ) : (
                  <ul className="space-y-1">
                    {progress.rework_sendings.map(s => (
                      <li key={s.sending_id} className="flex items-center gap-3">
                        <Link
                          href={`/dashboard/job-order/${s.jo_id}?section=rework&rework=${s.sending_id}`}
                          title="Open this rework sending under its Job Order"
                          className="font-medium text-blue-700 hover:underline"
                        >
                          {s.rework_reference}
                        </Link>
                        <span className="text-xs text-gray-500">Job Order {s.jo_number} · {fmtQty(s.qty_from_receipt)} from this receipt</span>
                      </li>
                    ))}
                  </ul>
                )}
                {progress.rework_sent_unlinked_qty > 0 && (
                  <p className="text-xs text-amber-700 mt-1">
                    {fmtQty(progress.rework_sent_unlinked_qty)} rework is marked as sent on this receipt, but no sending reference is recorded for it.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Delivery details (required to create the GRN) */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Invoice Number <span className="text-red-500">*</span></label>
              <input className={fieldCls(editable, 'invoice_number')} readOnly={!editable} value={form.invoice_number}
                aria-invalid={missing.includes('invoice_number')}
                aria-describedby={missing.includes('invoice_number') && error ? 'grn-invoice-error' : undefined}
                onChange={e => set('invoice_number', e.target.value)} />
              {missing.includes('invoice_number') && error && (
                <p id="grn-invoice-error" className="mt-1 text-xs text-red-700" role="alert">{error}</p>
              )}
            </div>
            <div>
              <label className={labelCls}>Invoice Date <span className="text-red-500">*</span></label>
              <input type="date" className={fieldCls(editable, 'invoice_date')} readOnly={!editable} value={form.invoice_date}
                onChange={e => set('invoice_date', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Vehicle No. <span className="text-red-500">*</span></label>
              <input className={fieldCls(editable, 'vehicle_no')} readOnly={!editable} value={form.vehicle_no}
                onChange={e => set('vehicle_no', e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>DC Number (optional)</label>
              <input className={fieldCls(editable)} readOnly={!editable} value={form.dc_number}
                onChange={e => set('dc_number', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Received By</label>
              <input className={readOnlyCls} readOnly tabIndex={-1}
                placeholder="Recorded when GRN is created" value={initial?.received_by_name ?? ''} />
            </div>
            <div>
              <label className={labelCls}>Recorded On</label>
              <input className={readOnlyCls} readOnly tabIndex={-1}
                placeholder="Recorded when GRN is created"
                value={initial && initial.status !== 'Draft' && (initial.received_at || initial.created_at)
                  ? new Date((initial.received_at || initial.created_at) as string).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
                  : ''} />
            </div>
          </div>

          {/* Inspection */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Inspector Name</label>
              <input className={readOnlyCls} readOnly tabIndex={-1}
                placeholder="Entered by QC" value={initial?.inspector_name ?? ''} />
            </div>
          </div>

          {initial?.rejection_reason ? (
            <div>
              <label className={labelCls}>Rejection Reason</label>
              <textarea className={readOnlyCls} rows={2} readOnly value={initial.rejection_reason} />
            </div>
          ) : null}

          <div>
            <label className={labelCls}>Receipt Remarks</label>
            <textarea className={fieldCls(editable)} rows={2} readOnly={!editable} value={form.remarks}
              placeholder="General note about this delivery"
              onChange={e => set('remarks', e.target.value)} />
          </div>

          {mode === 'amend' && (
            <div>
              <label className={labelCls}>Reason for Amendment <span className="text-red-500">*</span></label>
              <textarea className={inputCls} rows={2} value={reason}
                placeholder="Briefly explain what is being corrected and why"
                onChange={e => setReason(e.target.value)} />
            </div>
          )}

          {mode === 'view' && (detail?.lineItems ?? []).some(l => (l.heat_receipts ?? []).length > 0) && (
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">Raw Material Heat Receipts</p>
              <p className="text-xs text-gray-500 mb-2">
                Heats are received into stock one by one from Stores &gt; Raw Material Receiving. This list is read-only.
              </p>
              <div className="border border-gray-200 rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 text-left text-gray-600">
                      <th className="px-3 py-2 font-semibold">Item</th>
                      <th className="px-3 py-2 font-semibold">Heat Number</th>
                      <th className="px-3 py-2 font-semibold text-right">Material Qty</th>
                      <th className="px-3 py-2 font-semibold">Quality</th>
                      <th className="px-3 py-2 font-semibold">Stock Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(detail?.lineItems ?? []).flatMap(l =>
                      (l.heat_receipts ?? []).map((h, i) => (
                        <tr key={`${l.id}-${h.heat_no}-${i}`}>
                          <td className="px-3 py-2 text-gray-800">{l.item_code ?? '—'}</td>
                          <td className="px-3 py-2 font-medium text-gray-900">{h.heat_no}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{fmtQty(h.material_qty)} {h.uom ?? ''}</td>
                          <td className="px-3 py-2 text-gray-700">{h.qc_status}</td>
                          <td className="px-3 py-2 text-gray-700">
                            {h.received ? (
                              <>
                                Received {fmtQty(h.received_qty)} {h.uom ?? ''}
                                {h.stock_receipt_date ? ` on ${new Date(`${h.stock_receipt_date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
                                {h.recorded_at ? (
                                  <span className="block text-gray-500">
                                    Recorded {new Date(h.recorded_at).toLocaleString('en-IN')}
                                    {h.recorded_by ? ` by ${h.recorded_by}` : ''}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-gray-500">Not received into stock</span>
                            )}
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Amendment history */}
          {mode === 'view' && (detail?.amendments ?? []).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">Amendment History</p>
              <ul className="space-y-2">
                {detail!.amendments.map(a => (
                  <li key={a.id} className="border border-gray-200 rounded-lg px-3 py-2 text-xs text-gray-700">
                    <p className="font-semibold text-gray-800">
                      Amendment {a.amendment_no} — {a.amended_by_name ?? 'Unknown user'},{' '}
                      {new Date(a.amended_at).toLocaleString()}
                    </p>
                    <p className="mt-0.5">Reason: {a.reason}</p>
                    <ul className="mt-1 list-disc pl-5 text-gray-600">
                      {describeAmendment(a).map((line, i) => <li key={i}>{line}</li>)}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {mode === 'view' && receiveMsg && (
            <p role="status" className={`text-sm ${receiveMsg.ok ? 'text-green-700' : 'text-red-600'}`}>{receiveMsg.text}</p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button"
              onClick={() => (mode === 'amend' && isJo && onResetToView ? onResetToView() : onClose())}
              className="px-4 py-2 border border-gray-300 rounded text-sm hover:bg-gray-50">
              {mode === 'view' ? 'Close' : 'Cancel'}
            </button>
            {mode === 'view' && !previewOnly && (
              <button type="button" disabled={!canReceive || receiving} onClick={receiveIntoStock}
                title={canReceive ? 'Add the ready quantities to inventory' : 'No quantity is ready to add to inventory'}
                className="px-5 py-2 bg-green-600 text-white rounded text-sm font-semibold hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed">
                {receiving ? 'Receiving...' : 'Receive into Stock'}
              </button>
            )}
            {(mode === 'new' || mode === 'draft') && (
              <button type="button" disabled={saving || poNotReceivable} onClick={() => submit('draft')}
                className="px-4 py-2 border border-gray-300 rounded text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Draft'}
              </button>
            )}
            {(mode === 'new' || mode === 'draft') && (
              <button type="submit" disabled={saving || poNotReceivable || reviewPending}
                title={reviewPending ? 'Confirm the changed Purchase Order details first' : undefined}
                className="px-5 py-2 bg-blue-600 text-white rounded text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Saving...' : 'Create GRN'}
              </button>
            )}
            {mode === 'view' && !previewOnly && (
              <button type="button" onClick={() => { setError(''); setMode('amend') }}
                className="px-5 py-2 bg-blue-600 text-white rounded text-sm font-semibold hover:bg-blue-700">
                Amend GRN
              </button>
            )}
            {mode === 'amend' && (
              <button type="submit" disabled={saving}
                className="px-5 py-2 bg-blue-600 text-white rounded text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Amendment'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
    {previewGrnId && (
      <PreviousGrnViewer key={previewGrnId} id={previewGrnId} onClose={() => setPreviewGrnId(null)} />
    )}
    </>
  )
}

// ── Main GRN Screen ───────────────────────────────────────────────────────────
export default function GRNScreen({
  filterPoId,
  filterPoRef,
  createForPoId,
  openGrnId,
}: {
  filterPoId?: string
  filterPoRef?: string
  createForPoId?: string
  openGrnId?: string
} = {}) {
  const [poFilter,   setPoFilter]   = useState<string | undefined>(filterPoId)
  const [presetPoId, setPresetPoId] = useState<string | undefined>(createForPoId)
  const [search,     setSearch]     = useState('')
  const [status,     setStatus]     = useState('All')
  const [sourceType, setSourceType] = useState('All')
  const [readyFilter, setReadyFilter] = useState('All')
  const [itemTypeFilter, setItemTypeFilter] = useState('All')
  const [joReturnFilter, setJoReturnFilter] = useState('All')
  const [page,       setPage]       = useState(1)
  const [showForm,   setShowForm]   = useState(!!createForPoId)
  const [editGRN,    setEditGRN]    = useState<GRN | null>(null)

  // Deep link from Stock History: open the saved GRN once, then drop the parameter.
  useSWR<{ grn?: GRN }>(openGrnId ? `/api/grn/${openGrnId}` : null, fetcher, {
    revalidateOnFocus: false,
    onSuccess: d => {
      if (d?.grn?.id) { setEditGRN(d.grn); setShowForm(true) }
      stripUrlParams('open')
    },
  })

  const stripUrlParams = (...keys: string[]) => {
    const params = new URLSearchParams(window.location.search)
    keys.forEach(k => params.delete(k))
    const qs = params.toString()
    window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
  }

  const buildUrl = useCallback(() => {
    const p = new URLSearchParams({ page: String(page), page_size: '20' })
    if (poFilter)                      p.set('po_id',       poFilter)
    if (search)                        p.set('search',      search)
    if (status !== 'All')              p.set('status',      status)
    if (sourceType !== 'All')          p.set('source_type', sourceType)
    if (readyFilter !== 'All')         p.set('readiness', readyFilter)
    if (itemTypeFilter !== 'All')      p.set('item_type', itemTypeFilter)
    if (sourceType === 'JO' && joReturnFilter !== 'All') p.set('jo_return', joReturnFilter)
    return `/api/grn/list-overview?${p}`
  }, [search, status, sourceType, readyFilter, itemTypeFilter, joReturnFilter, page, poFilter])

  const { data, isLoading, mutate } = useSWR<{ grns: GRN[]; total: number; page?: number; itemTypes?: string[]; sourceTypes?: string[]; counts?: { All: number; Draft: number; Created: number } }>(buildUrl(), fetcher, { keepPreviousData: true })

  const grns      = data?.grns ?? []
  const total     = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / 20))
  const displayPage = Math.min(page, totalPages)

  function handleSaved() {
    mutate()
    globalMutate((key: string) => typeof key === 'string' && key.startsWith('/api/grn'), undefined, { revalidate: true })
  }

  const statusCounts = {
    All:     data?.counts?.All     ?? 0,
    Draft:   data?.counts?.Draft   ?? 0,
    Created: data?.counts?.Created ?? 0,
  }

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-400 mb-0.5">Production &rsaquo; Goods Receipt</p>
            <h1 className="text-xl font-bold text-gray-900">Goods Receipt Notes (GRN)</h1>
            <p className="text-xs text-gray-500 mt-0.5">Record and inspect items received from suppliers or returned from vendors</p>
          </div>
          <button
            onClick={() => { setEditGRN(null); setPresetPoId(undefined); setShowForm(true) }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> New GRN
          </button>
        </div>
      </div>

      {poFilter && (
        <div className="px-6 pt-4">
          <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm text-blue-900">
            <span>Showing GRNs (including Drafts) for PO <strong>{filterPoRef ?? ''}</strong></span>
            <button
              onClick={() => { setPoFilter(undefined); setPage(1); stripUrlParams('po_id', 'po_ref') }}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Show all GRNs
            </button>
          </div>
        </div>
      )}

      {/* KPI strip */}
      <div className="px-6 py-4 grid grid-cols-3 gap-3 max-w-xl">
        {([ 'All', 'Draft', 'Created'] as const).map(s => (
          <button
            key={s}
            onClick={() => { setStatus(s); setPage(1) }}
            className={`rounded-lg p-3 text-left border transition-all ${
              status === s ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-blue-300'
            }`}
          >
            <p className="text-lg font-bold text-gray-900">{statusCounts[s]}</p>
            <p className="text-[10px] text-gray-500 leading-tight mt-0.5">{s}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="px-6 pb-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
          <input
            value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search GRN, PO, JO, RW ref, component…"
            title="Search by GRN number, PO number, JO number, incoming Rework (RW) reference, component or supplier"
            className="pl-8 pr-3 py-1.5 border border-gray-300 rounded text-sm w-full focus:outline-none focus:ring-1 focus:ring-blue-400"
          />
        </div>
        <select value={sourceType} onChange={e => { setSourceType(e.target.value); setPage(1) }}
          className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400">
          <option value="All">All Sources</option>
          <option>PO</option>
          <option>JO</option>
          {(data?.sourceTypes?.includes('Direct') ?? true) && <option>Direct</option>}
        </select>
        <select value={itemTypeFilter} onChange={e => { setItemTypeFilter(e.target.value); setPage(1) }}
          aria-label="Item Type filter" className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white">
          <option value="All">All Item Types</option>
          {(data?.itemTypes ?? []).map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        {sourceType === 'JO' && <select value={joReturnFilter} onChange={e => { setJoReturnFilter(e.target.value); setPage(1) }}
          aria-label="JO Return filter" className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white">
          <option value="All">All JO Returns</option><option>Original</option><option>Rework</option><option>Replacement</option>
        </select>}
        <select value={readyFilter} onChange={e => { setReadyFilter(e.target.value); setPage(1) }}
          aria-label="Readiness filter" className="border border-gray-300 rounded text-sm px-2 py-1.5 bg-white">
          {['All', 'Pending QC', 'Pending Raw Material Testing', 'Ready for Next Process', 'Ready for Stores',
            'Rework Pending', 'Non-reusable', 'Rejected', 'Sent to Next Process', 'Received into Stock'].map(x =>
            <option key={x} value={x}>{x === 'All' ? 'All Readiness' : x}</option>)}
        </select>
        <button onClick={() => mutate()} className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-sm hover:bg-gray-50">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Table */}
      <div className="px-6">
        <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['GRN No.','Date','Source','GRN Type','Ref No.','Component','Supplier','PO/JO Qty','Received','Accepted','Rejected','Status','Readiness','Destination','Actions'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr><td colSpan={15} className="text-center py-12 text-gray-400 text-sm">Loading…</td></tr>
              ) : grns.length === 0 ? (
                <tr>
                  <td colSpan={15} className="text-center py-16">
                    <ClipboardList className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                    <p className="text-gray-400 text-sm">No GRN records found.</p>
                    <p className="text-gray-400 text-xs mt-1">Click <strong>New GRN</strong> to record a receipt.</p>
                  </td>
                </tr>
              ) : grns.map(g => (
                <tr key={g.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-3 py-2.5 font-semibold text-blue-600 whitespace-nowrap">{g.grn_number}</td>
                  <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{g.grn_date}</td>
                  <td className="px-3 py-2.5">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700">{g.source_type}</span>
                  </td>
                  <td className="px-3 py-2.5 text-gray-700 min-w-[165px]">
                    <div className="text-xs font-medium">{g.grn_type ?? '—'}</div>
                    {g.source_type === 'JO' && g.jo_return && g.jo_return !== 'Original' &&
                      <span className="inline-block mt-1 px-1.5 rounded bg-amber-100 text-amber-800 text-[10px]">{g.jo_return}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">
                    <div>{g.source_reference_no ?? '—'}</div>
                    {g.source_type === 'JO' && g.rework_reference?.trim() && (
                      <div className="text-[11px] font-medium text-blue-700">{g.rework_reference.trim()}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 max-w-[180px] text-gray-800"><div>{g.component_name ?? '—'}</div>
                    <div className="text-[11px] text-gray-500">{g.item_types?.join(', ') || '—'}</div></td>
                  <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{g.supplier_name ?? '—'}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{g.po_jo_qty}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{g.received_qty}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-green-700 font-medium">{g.raw_material_only ? '—' : g.accepted_qty}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-red-600 font-medium">{g.raw_material_only ? '—' : g.rejected_qty}</td>
                  <td className="px-3 py-2.5">
                    <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${STATUS_COLORS[g.receipt_status ?? (g.status === 'Draft' ? 'Draft' : 'Created')] ?? 'bg-gray-100 text-gray-600'}`}>
                      {g.receipt_status ?? (g.status === 'Draft' ? 'Draft' : 'Created')}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 min-w-[205px]">
                    <div className="flex flex-col items-start gap-1">
                      {(g.readiness ?? []).length ? g.readiness!.map((q, i) =>
                        <span key={`${q.label}-${q.uom}-${i}`} className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-800 whitespace-nowrap">
                          {q.label} · {q.qty} {q.uom}
                        </span>) : <span className="text-xs text-gray-400">—</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{g.destination ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    <button
                      onClick={() => { setEditGRN(g); setShowForm(true) }}
                      className="p-1.5 hover:bg-blue-50 rounded text-blue-500 hover:text-blue-700"
                      title={g.status === 'Draft' ? 'Edit draft' : 'View'}
                      aria-label={g.status === 'Draft' ? 'Edit draft GRN' : 'View GRN'}
                    >
                      {g.status === 'Draft' ? <Edit2 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between py-3">
            <span className="text-xs text-gray-500">Showing {grns.length} of {total}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                className="p-1.5 rounded border border-gray-300 hover:bg-gray-100 disabled:opacity-40">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm text-gray-700">{displayPage} / {totalPages}</span>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={displayPage === totalPages}
                className="p-1.5 rounded border border-gray-300 hover:bg-gray-100 disabled:opacity-40">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Form Modal */}
      {showForm && (
        <GRNFormModal
          initial={editGRN ?? undefined}
          presetPoId={editGRN ? undefined : presetPoId}
          onClose={() => {
            setShowForm(false)
            setEditGRN(null)
            if (presetPoId) { setPresetPoId(undefined); stripUrlParams('new_for_po') }
          }}
          onSaved={handleSaved}
        />
      )}
    </div>
  )
}
