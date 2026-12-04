'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import {
  Printer, FileText, MoreHorizontal, CheckCircle2,
  Truck, MapPin, Download, Paperclip, Mail, MessageCircle,
  ShoppingCart, ChevronDown, XCircle, Package, RefreshCw,
  Hash, ClipboardList, AlignLeft, Clock, Plus, Trash2, Pencil, Save, X,
} from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

// The 5 high-level progress steps shown in the sidebar
const PROGRESS_STEPS = [
  'Ready for Dispatch',
  'Dispatched',
  'In Transit',
  'Delivered',
  'Closed',
]

// Full status flow for the next-step Quick Action
const STATUS_FLOW: Record<string, string> = {
  'Draft':              'Ready for Dispatch',
  'Ready for Dispatch': 'Packing',
  'Packing':            'Dispatch Documents',
  'Dispatch Documents': 'Transport',
  'Transport':          'Dispatched',
  'Dispatched':         'In Transit',
  'In Transit':         'Delivered',
  'Delivered':          'Closed',
}

const STATUS_NEXT_LABEL: Record<string, string> = {
  'Draft':              'Mark Ready for Dispatch',
  'Ready for Dispatch': 'Mark Packing',
  'Packing':            'Mark Documents Ready',
  'Dispatch Documents': 'Mark Transport Ready',
  'Transport':          'Mark as Dispatched',
  'Dispatched':         'Mark In Transit',
  'In Transit':         'Mark Delivered',
  'Delivered':          'Mark Closed',
}

// Status button strip — the direct-click statuses available
const ALL_STATUSES = [
  'Ready for Dispatch',
  'Dispatched',
  'In Transit',
  'Delivered',
  'Closed',
  'Cancelled',
]

const STATUS_COLORS: Record<string, string> = {
  'Draft':              'bg-gray-100 text-gray-600',
  'Ready for Dispatch': 'bg-blue-100 text-blue-700',
  'Packing':            'bg-cyan-100 text-cyan-700',
  'Dispatch Documents': 'bg-indigo-100 text-indigo-700',
  'Transport':          'bg-purple-100 text-purple-700',
  'Dispatched':         'bg-amber-100 text-amber-700',
  'In Transit':         'bg-orange-100 text-orange-700',
  'Delivered':          'bg-green-100 text-green-700',
  'Closed':             'bg-gray-200 text-gray-600',
  'Cancelled':          'bg-red-100 text-red-600',
}

function progressIdxOf(status: string): number {
  const s = (status ?? '').toLowerCase()
  if (s === 'ready for dispatch' || s === 'packing' || s === 'dispatch documents' || s === 'transport') return 0
  if (s === 'dispatched')  return 1
  if (s === 'in transit')  return 2
  if (s === 'delivered')   return 3
  if (s === 'closed')      return 4
  return -1
}

function fmtDate(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
function fmtDateTime(d: string | null | undefined) {
  if (!d) return null
  const dt = new Date(d)
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ', ' + dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

type Props = { dispatchId: string; onBack: () => void }

export default function DispatchOrderDetail({ dispatchId, onBack }: Props) {
  const [tab, setTab] = useState<'details' | 'packing' | 'transport' | 'documents' | 'serials' | 'notes' | 'history'>('details')
  const [advancing, setAdvancing] = useState(false)
  const [actionMsg, setActionMsg] = useState<{ text: string; ok: boolean }>({ text: '', ok: true })

  // ── Sub-form states ──────────────────────────────────────────────────────────
  // Accessories
  const [showAddAccessory, setShowAddAccessory]   = useState(false)
  const [editAccessoryId, setEditAccessoryId]     = useState<string | null>(null)
  const [accessoryForm, setAccessoryForm]         = useState({ item_description: '', serial_no: '', batch_lot_no: '', quantity: '1', uom: 'Nos', status: 'Included' })
  const [savingAccessory, setSavingAccessory]     = useState(false)

  // Serial Numbers
  const [showAddSerial, setShowAddSerial]         = useState(false)
  const [editSerialId, setEditSerialId]           = useState<string | null>(null)
  const [serialForm, setSerialForm]               = useState({ serial_no: '', product: '', test_report_no: '', qc_status: 'Approved', item_status: 'Dispatched' })
  const [savingSerial, setSavingSerial]           = useState(false)

  // Documents
  const [showAddDocument, setShowAddDocument]     = useState(false)
  const [documentForm, setDocumentForm]           = useState({ document_name: '', document_type: '', file_url: '', file_size_kb: '' })
  const [savingDocument, setSavingDocument]       = useState(false)

  // Packing
  const [editingPacking, setEditingPacking]       = useState(false)
  const [packingForm, setPackingForm]             = useState<any>({})
  const [savingPacking, setSavingPacking]         = useState(false)

  // Transport
  const [editingTransport, setEditingTransport]   = useState(false)
  const [transportForm, setTransportForm]         = useState<any>({})
  const [savingTransport, setSavingTransport]     = useState(false)

  // Notes
  const [editingNotes, setEditingNotes]           = useState(false)
  const [notesForm, setNotesForm]                 = useState({ remarks: '', special_instructions: '' })
  const [savingNotes, setSavingNotes]             = useState(false)

  const { data, mutate, isLoading } = useSWR(`/api/dispatch/${dispatchId}`, fetcher, { refreshInterval: 30000 })

  // Also fetch linked customer order for prefill
  const order: any         = data?.order       ?? {}
  const accessories: any[] = data?.accessories ?? []
  const serials: any[]     = data?.serials     ?? []
  const documents: any[]   = data?.documents   ?? []
  const timeline: any[]    = data?.timeline    ?? []

  const { data: coData } = useSWR(
    order?.order_id ? `/api/orders/${order.order_id}` : null,
    fetcher
  )
  const customerOrder: any = coData?.order ?? {}

  const activeStepIdx = progressIdxOf(order.status ?? '')

  const progressEntries = PROGRESS_STEPS.map(step => {
    const found = timeline.find((t: any) => t.status?.toLowerCase() === step.toLowerCase())
    return { step, at: found?.occurred_at ?? null, by: found?.performed_by ?? null }
  })

  // ── Flash message helper ────────────────────────────────────────────────────
  function flash(text: string, ok = true) {
    setActionMsg({ text, ok })
    setTimeout(() => setActionMsg({ text: '', ok: true }), 3500)
  }

  // ── Status change ───────────────────────────────────────────────────────────
  async function doAction(newStatus: string) {
    setAdvancing(true)
    try {
      const r = await fetch(`/api/dispatch/${dispatchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      if (!r.ok) { flash((await r.json()).error ?? 'Error', false); return }
      mutate()
      flash(`Status updated to: ${newStatus}`)
    } finally { setAdvancing(false) }
  }

  // ── PATCH dispatch_orders fields (packing / transport / notes) ──────────────
  async function patchOrder(fields: Record<string, unknown>) {
    const r = await fetch(`/api/dispatch/${dispatchId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    })
    if (!r.ok) throw new Error((await r.json()).error ?? 'Error')
    mutate()
  }

  // ── Accessory handlers ──────────────────────────────────────────────────────
  function openAddAccessory() {
    setEditAccessoryId(null)
    setAccessoryForm({ item_description: '', serial_no: '', batch_lot_no: '', quantity: '1', uom: 'Nos', status: 'Included' })
    setShowAddAccessory(true)
  }
  function openEditAccessory(a: any) {
    setEditAccessoryId(a.id)
    setAccessoryForm({ item_description: a.item_description, serial_no: a.serial_no ?? '', batch_lot_no: a.batch_lot_no ?? '', quantity: String(a.quantity ?? 1), uom: a.uom ?? 'Nos', status: a.status ?? 'Included' })
    setShowAddAccessory(true)
  }
  async function saveAccessory() {
    if (!accessoryForm.item_description.trim()) return
    setSavingAccessory(true)
    try {
      const body = editAccessoryId
        ? { id: editAccessoryId, ...accessoryForm, quantity: Number(accessoryForm.quantity) }
        : { dispatch_order_id: dispatchId, ...accessoryForm, quantity: Number(accessoryForm.quantity) }
      const r = await fetch('/api/dispatch/accessories', {
        method: editAccessoryId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!r.ok) { flash((await r.json()).error ?? 'Error', false); return }
      mutate()
      setShowAddAccessory(false)
      flash(editAccessoryId ? 'Accessory updated' : 'Accessory added')
    } finally { setSavingAccessory(false) }
  }
  async function deleteAccessory(id: string) {
    if (!confirm('Delete this accessory?')) return
    const r = await fetch(`/api/dispatch/accessories?id=${id}`, { method: 'DELETE' })
    if (!r.ok) { flash((await r.json()).error ?? 'Error', false); return }
    mutate(); flash('Accessory deleted')
  }

  // ── Serial Number handlers ──────────────────────────────────────────────────
  function openAddSerial() {
    setEditSerialId(null)
    setSerialForm({ serial_no: '', product: '', test_report_no: '', qc_status: 'Approved', item_status: 'Dispatched' })
    setShowAddSerial(true)
  }
  function openEditSerial(s: any) {
    setEditSerialId(s.id)
    setSerialForm({ serial_no: s.serial_no, product: s.product ?? '', test_report_no: s.test_report_no ?? '', qc_status: s.qc_status ?? 'Approved', item_status: s.item_status ?? 'Dispatched' })
    setShowAddSerial(true)
  }
  async function saveSerial() {
    if (!serialForm.serial_no.trim()) return
    setSavingSerial(true)
    try {
      const body = editSerialId
        ? { id: editSerialId, ...serialForm }
        : { dispatch_order_id: dispatchId, ...serialForm }
      const r = await fetch('/api/dispatch/serials', {
        method: editSerialId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!r.ok) { flash((await r.json()).error ?? 'Error', false); return }
      mutate()
      setShowAddSerial(false)
      flash(editSerialId ? 'Serial updated' : 'Serial added')
    } finally { setSavingSerial(false) }
  }
  async function deleteSerial(id: string) {
    if (!confirm('Delete this serial number?')) return
    const r = await fetch(`/api/dispatch/serials?id=${id}`, { method: 'DELETE' })
    if (!r.ok) { flash((await r.json()).error ?? 'Error', false); return }
    mutate(); flash('Serial deleted')
  }

  // ── Document handlers ───────────────────────────────────────────────────────
  function openAddDocument() {
    setDocumentForm({ document_name: '', document_type: '', file_url: '', file_size_kb: '' })
    setShowAddDocument(true)
  }
  async function saveDocument() {
    if (!documentForm.document_name.trim()) return
    setSavingDocument(true)
    try {
      const r = await fetch('/api/dispatch/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dispatch_order_id: dispatchId,
          ...documentForm,
          file_size_kb: documentForm.file_size_kb ? Number(documentForm.file_size_kb) : null,
        }),
      })
      if (!r.ok) { flash((await r.json()).error ?? 'Error', false); return }
      mutate()
      setShowAddDocument(false)
      flash('Document added')
    } finally { setSavingDocument(false) }
  }
  async function deleteDocument(id: string) {
    if (!confirm('Delete this document?')) return
    const r = await fetch(`/api/dispatch/documents?id=${id}`, { method: 'DELETE' })
    if (!r.ok) { flash((await r.json()).error ?? 'Error', false); return }
    mutate(); flash('Document deleted')
  }

  // ── Packing save ─────────────────────────────────────────────────────────────
  function openEditPacking() {
    setPackingForm({
      total_packages:   order.total_packages   ?? customerOrder.total_packages   ?? '',
      total_weight_kg:  order.total_weight_kg  ?? customerOrder.total_weight_kg  ?? '',
      total_volume_cbm: order.total_volume_cbm ?? customerOrder.total_volume_cbm ?? '',
      packing_list_no:  order.packing_list_no  ?? customerOrder.packing_list_no  ?? '',
      freight_type:     order.freight_type     ?? customerOrder.freight_type     ?? '',
      insurance:        order.insurance        ?? false,
    })
    setEditingPacking(true)
  }
  async function savePacking() {
    setSavingPacking(true)
    try {
      await patchOrder({ ...packingForm, total_packages: packingForm.total_packages ? Number(packingForm.total_packages) : null, total_weight_kg: packingForm.total_weight_kg ? Number(packingForm.total_weight_kg) : null, total_volume_cbm: packingForm.total_volume_cbm ? Number(packingForm.total_volume_cbm) : null })
      setEditingPacking(false)
      flash('Packing details saved')
    } catch (e: any) { flash(e.message, false) }
    finally { setSavingPacking(false) }
  }

  // ── Transport save ───────────────────────────────────────────────────────────
  function openEditTransport() {
    setTransportForm({
      transporter_name:       order.transporter_name       ?? customerOrder.transporter_name       ?? '',
      transport_mode:         order.transport_mode         ?? customerOrder.transport_mode         ?? '',
      vehicle_number:         order.vehicle_number         ?? '',
      driver_name:            order.driver_name            ?? '',
      driver_phone:           order.driver_phone           ?? '',
      awb_lr_number:          order.awb_lr_number          ?? order.lr_number                      ?? '',
      lr_date:                order.lr_date                ?? '',
      dispatch_from:          order.dispatch_from          ?? '',
      expected_delivery_date: order.expected_delivery_date ?? customerOrder.delivery_date          ?? '',
      delivery_terms:         order.delivery_terms         ?? customerOrder.delivery_terms         ?? '',
      payment_terms:          order.payment_terms          ?? customerOrder.payment_terms          ?? '',
      eway_bill_number:       order.eway_bill_number        ?? '',
    })
    setEditingTransport(true)
  }
  async function saveTransport() {
    setSavingTransport(true)
    try {
      await patchOrder(transportForm)
      setEditingTransport(false)
      flash('Transport details saved')
    } catch (e: any) { flash(e.message, false) }
    finally { setSavingTransport(false) }
  }

  // ── Notes save ───────────────────────────────────────────────────────────────
  function openEditNotes() {
    setNotesForm({ remarks: order.remarks ?? '', special_instructions: order.special_instructions ?? '' })
    setEditingNotes(true)
  }
  async function saveNotes() {
    setSavingNotes(true)
    try {
      await patchOrder({ remarks: notesForm.remarks, special_instructions: notesForm.special_instructions })
      setEditingNotes(false)
      flash('Notes saved')
    } catch (e: any) { flash(e.message, false) }
    finally { setSavingNotes(false) }
  }

  // ── Loading state ────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <RefreshCw className="w-5 h-5 animate-spin text-gray-400" />
        <span className="ml-2 text-sm text-gray-400">Loading...</span>
      </div>
    )
  }

  const TABS = [
    { id: 'details',   label: 'Dispatch Details',  icon: <ClipboardList className="w-3.5 h-3.5" /> },
    { id: 'packing',   label: 'Packing',           icon: <Package className="w-3.5 h-3.5" /> },
    { id: 'transport', label: 'Transport',          icon: <Truck className="w-3.5 h-3.5" /> },
    { id: 'documents', label: 'Documents',          icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'serials',   label: 'Serial Numbers',     icon: <Hash className="w-3.5 h-3.5" /> },
    { id: 'notes',     label: 'Notes',              icon: <AlignLeft className="w-3.5 h-3.5" /> },
    { id: 'history',   label: 'History',            icon: <Clock className="w-3.5 h-3.5" /> },
  ] as const

  const WORKFLOW_STEPS = [
    { label: 'Order Received' },
    { label: 'Assembly Completed' },
    { label: 'Testing & QC Approved' },
    { label: 'Ready for Dispatch' },
    { label: 'Dispatched' },
    { label: 'In Transit' },
    { label: 'Delivered' },
    { label: 'Closed' },
  ]
  const wfStatusMap: Record<string, number> = {
    'Draft': 3, 'Ready for Dispatch': 3, 'Packing': 3, 'Dispatch Documents': 3, 'Transport': 3,
    'Dispatched': 4, 'In Transit': 5, 'Delivered': 6, 'Closed': 7,
  }
  const wfIdx    = wfStatusMap[order.status ?? ''] ?? 0
  const nextStatus = STATUS_FLOW[order.status ?? '']
  const nextLabel  = STATUS_NEXT_LABEL[order.status ?? '']
  const canCancel  = ['Draft', 'Ready for Dispatch', 'Packing', 'Dispatch Documents', 'Transport'].includes(order.status ?? '')

  // ── Reusable field input ──────────────────────────────────────────────────────
  function Field({ label, value, onChange, type = 'text', as }: { label: string; value: string | boolean; onChange: (v: any) => void; type?: string; as?: 'select'; }) {
    if (type === 'checkbox') {
      return (
        <div className="flex items-center gap-2">
          <input type="checkbox" id={label} checked={!!value} onChange={e => onChange(e.target.checked)} className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600" />
          <label htmlFor={label} className="text-xs text-gray-700">{label}</label>
        </div>
      )
    }
    return (
      <div>
        <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5 block">{label}</label>
        <input
          type={type}
          value={value as string}
          onChange={e => onChange(e.target.value)}
          className="w-full border border-gray-200 rounded-md px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400"
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-[#f5f6fa]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>

      {/* ── Top header bar ── */}
      <div className="bg-white border-b border-gray-200 px-6 pt-4 pb-3 flex-shrink-0">
        <div className="flex items-start gap-6">
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-gray-800 mb-3">Dispatch Order Overview</h2>
            <div className="grid grid-cols-4 gap-x-10 gap-y-3 text-sm">
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Dispatch Note No</p>
                <p className="text-sm font-bold text-blue-600">{order.do_number ?? '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Product / Pump Model</p>
                <p className="text-sm font-semibold text-gray-800">{order.pump_model ?? order.component_name ?? '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Dispatch Date</p>
                <p className="text-sm font-semibold text-gray-800">{fmtDate(order.dispatch_date)}</p>
              </div>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] font-medium text-gray-400 mb-0.5">Status</p>
                  <span className={`inline-block px-2.5 py-0.5 rounded text-xs font-semibold ${STATUS_COLORS[order.status ?? ''] ?? 'bg-gray-100 text-gray-600'}`}>
                    {order.status ?? 'Draft'}
                  </span>
                </div>
                <div className="w-24 h-16 rounded bg-gray-50 border border-gray-100 flex items-center justify-center ml-3 flex-shrink-0">
                  <Package className="w-9 h-9 text-gray-300" />
                </div>
              </div>

              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Customer Order No</p>
                <p className="text-sm font-bold text-blue-600">{order.customer_order_no ?? order.order_number ?? '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Quantity</p>
                <p className="text-sm font-semibold text-gray-800">{order.dispatch_qty ?? 0} {order.uom ?? 'Nos'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Requested Delivery Date</p>
                <p className="text-sm font-semibold text-gray-800">{fmtDate(order.expected_delivery_date)}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Overall Status</p>
                <span className={`inline-block px-2.5 py-0.5 rounded text-xs font-semibold ${
                  ['Delivered', 'Closed'].includes(order.status) ? 'bg-green-100 text-green-700' :
                  ['Dispatched', 'In Transit'].includes(order.status) ? 'bg-amber-100 text-amber-700' :
                  'bg-gray-100 text-gray-500'
                }`}>
                  {['Delivered', 'Closed'].includes(order.status) ? 'Dispatched' :
                   ['Dispatched', 'In Transit'].includes(order.status) ? 'In Transit' : 'Pending'}
                </span>
              </div>

              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Customer</p>
                <p className="text-sm font-semibold text-gray-800">{order.customer_name ?? '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">UOM</p>
                <p className="text-sm font-semibold text-gray-800">{order.uom ?? 'Nos'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Delivery Terms</p>
                <p className="text-sm font-semibold text-gray-800">{order.delivery_terms ?? '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Transporter</p>
                <p className="text-sm font-semibold text-gray-800">{order.transporter_name ?? '—'}</p>
              </div>

              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Consignee</p>
                <p className="text-sm font-semibold text-gray-800">{order.consignee_name ?? order.customer_name ?? '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Serial No(s)</p>
                <p className="text-sm font-semibold text-gray-800">{order.serial_no ?? (serials.map((s: any) => s.serial_no).join(', ') || '—')}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">Payment Terms</p>
                <p className="text-sm font-semibold text-gray-800">{order.payment_terms ?? '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-gray-400 mb-0.5">LR / AWB No</p>
                <p className="text-sm font-semibold text-gray-800">{order.awb_lr_number ?? order.lr_number ?? '—'}</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 pt-7">
            <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded-md text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors">
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded-md text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors">
              <FileText className="w-3.5 h-3.5" /> Documents <ChevronDown className="w-3 h-3 ml-0.5" />
            </button>
            <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded-md text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors">
              <MoreHorizontal className="w-3.5 h-3.5" /> More
            </button>
          </div>
        </div>
      </div>

      {/* ── Body: tabs + sidebar ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── Left: Tabs ── */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">

          {/* Tab bar */}
          <div className="bg-white border-b border-gray-200 px-6 flex-shrink-0">
            <div className="flex">
              {TABS.map(t => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-1.5 px-4 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    tab === t.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">

            {/* Flash message */}
            {actionMsg.text && (
              <div className={`px-4 py-2 rounded-lg text-xs font-medium border ${
                actionMsg.ok ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'
              }`}>
                {actionMsg.text}
              </div>
            )}

            {/* ── DISPATCH DETAILS TAB ── */}
            {tab === 'details' && (
              <>
                {/* Items to be Dispatched */}
                <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100">
                    <h3 className="text-sm font-semibold text-gray-800">Items to be Dispatched</h3>
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        {['#', 'Item Description', 'Serial No', 'Batch / Lot No', 'Quantity', 'UOM', 'Status'].map(h => (
                          <th key={h} className="px-4 py-2.5 text-left font-semibold text-gray-500 text-[11px]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-gray-50 hover:bg-gray-50/60">
                        <td className="px-4 py-2.5 text-gray-400">1</td>
                        <td className="px-4 py-2.5 font-medium text-gray-800">{order.pump_model ?? order.component_name ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-600">{order.serial_no ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-600">{order.packing_list_no ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-700 font-medium">{order.dispatch_qty ?? 0}</td>
                        <td className="px-4 py-2.5 text-gray-600">{order.uom ?? 'Nos'}</td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-green-100 text-green-700">Ready</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Accessories / Components — with full CRUD */}
                <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-gray-800">Accessories / Components</h3>
                    <button onClick={openAddAccessory} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors">
                      <Plus className="w-3.5 h-3.5" /> Add Accessory
                    </button>
                  </div>

                  {/* Add / Edit form */}
                  {showAddAccessory && (
                    <div className="px-4 py-4 bg-blue-50 border-b border-blue-100">
                      <p className="text-xs font-semibold text-blue-700 mb-3">{editAccessoryId ? 'Edit Accessory' : 'Add Accessory'}</p>
                      <div className="grid grid-cols-3 gap-3 mb-3">
                        <div className="col-span-2">
                          <Field label="Item Description *" value={accessoryForm.item_description} onChange={v => setAccessoryForm(f => ({ ...f, item_description: v }))} />
                        </div>
                        <Field label="Serial No" value={accessoryForm.serial_no} onChange={v => setAccessoryForm(f => ({ ...f, serial_no: v }))} />
                        <Field label="Batch / Lot No" value={accessoryForm.batch_lot_no} onChange={v => setAccessoryForm(f => ({ ...f, batch_lot_no: v }))} />
                        <Field label="Quantity" value={accessoryForm.quantity} onChange={v => setAccessoryForm(f => ({ ...f, quantity: v }))} type="number" />
                        <Field label="UOM" value={accessoryForm.uom} onChange={v => setAccessoryForm(f => ({ ...f, uom: v }))} />
                        <div>
                          <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5 block">Status</label>
                          <select value={accessoryForm.status} onChange={e => setAccessoryForm(f => ({ ...f, status: e.target.value }))}
                            className="w-full border border-gray-200 rounded-md px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400">
                            <option>Included</option><option>Missing</option><option>Damaged</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={saveAccessory} disabled={savingAccessory || !accessoryForm.item_description.trim()}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                          <Save className="w-3.5 h-3.5" /> {savingAccessory ? 'Saving…' : 'Save'}
                        </button>
                        <button onClick={() => setShowAddAccessory(false)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        {['#', 'Item Description', 'Serial No', 'Batch / Lot No', 'Qty', 'UOM', 'Status', ''].map(h => (
                          <th key={h} className="px-4 py-2.5 text-left font-semibold text-gray-500 text-[11px]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {accessories.length === 0 ? (
                        <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">No accessories added yet</td></tr>
                      ) : accessories.map((a: any, i: number) => (
                        <tr key={a.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                          <td className="px-4 py-2.5 text-gray-400">{i + 1}</td>
                          <td className="px-4 py-2.5 font-medium text-gray-800">{a.item_description}</td>
                          <td className="px-4 py-2.5 text-gray-600">{a.serial_no ?? '—'}</td>
                          <td className="px-4 py-2.5 text-gray-600">{a.batch_lot_no ?? '—'}</td>
                          <td className="px-4 py-2.5 text-gray-700 font-medium">{a.quantity}</td>
                          <td className="px-4 py-2.5 text-gray-600">{a.uom}</td>
                          <td className="px-4 py-2.5">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              a.status === 'Included' ? 'bg-green-100 text-green-700' :
                              a.status === 'Missing'  ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-600'
                            }`}>{a.status}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1">
                              <button onClick={() => openEditAccessory(a)} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-blue-600 transition-colors">
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button onClick={() => deleteAccessory(a.id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors">
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Dispatch Summary + Special Instructions */}
                <div className="grid grid-cols-2 gap-5">
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <h3 className="text-sm font-semibold text-gray-800 mb-3">Dispatch Summary</h3>
                    <div className="space-y-1.5 text-xs">
                      {[
                        ['Total Packages', order.total_packages ?? '—'],
                        ['Freight Type',   order.freight_type   ?? '—'],
                        ['Total Weight',   order.total_weight_kg   ? `${order.total_weight_kg} Kg`  : '—'],
                        ['Insurance',      order.insurance         ? 'Yes' : 'No'],
                        ['Total Volume',   order.total_volume_cbm  ? `${order.total_volume_cbm} CBM` : '—'],
                        ['Invoice Value',  order.invoice_value     ? `₹ ${Number(order.invoice_value).toLocaleString('en-IN')}` : '—'],
                      ].map(([k, v]) => (
                        <div key={String(k)} className="flex items-center justify-between py-1 border-b border-gray-50 last:border-0">
                          <span className="text-gray-500">{k}</span>
                          <span className="font-semibold text-gray-800">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <h3 className="text-sm font-semibold text-gray-800 mb-3">Special Instructions</h3>
                    {order.special_instructions ? (
                      <>
                        <p className="text-xs text-gray-600 leading-relaxed">{order.special_instructions}</p>
                        <div className="mt-3 flex items-center justify-between text-[10px] text-gray-400">
                          <span>Added By <span className="font-medium text-gray-600">{order.added_by ?? '—'}</span></span>
                          <span>Added On <span className="font-medium text-gray-600">{order.special_instructions_added_on ? fmtDateTime(order.special_instructions_added_on) : '—'}</span></span>
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-gray-400">No special instructions — add them in the Notes tab</p>
                    )}
                  </div>
                </div>

                {/* Timeline + Docs + Serials summary */}
                <div className="grid grid-cols-3 gap-5">
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <h3 className="text-sm font-semibold text-gray-800 mb-3">Timeline / Activity Log</h3>
                    <div className="space-y-0">
                      {PROGRESS_STEPS.map((step, i) => {
                        const entry   = progressEntries[i]
                        const isDone  = i <= activeStepIdx && activeStepIdx >= 0
                        const isLast  = i === PROGRESS_STEPS.length - 1
                        return (
                          <div key={step} className="flex gap-2.5">
                            <div className="flex flex-col items-center">
                              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${isDone ? 'bg-blue-600 border-blue-600' : 'bg-white border-gray-300'}`}>
                                {isDone && <CheckCircle2 className="w-3 h-3 text-white" />}
                              </div>
                              {!isLast && <div className={`w-0.5 my-1 ${isDone ? 'bg-blue-600' : 'bg-gray-200'}`} style={{ minHeight: '18px' }} />}
                            </div>
                            <div className="pb-3 flex-1 min-w-0">
                              <p className={`text-xs font-semibold ${isDone ? 'text-gray-800' : 'text-gray-400'}`}>{step}</p>
                              {entry?.at ? (
                                <p className="text-[10px] text-gray-400 mt-0.5">{fmtDateTime(entry.at)}{entry.by ? ` by ${entry.by}` : ''}</p>
                              ) : <p className="text-[10px] text-gray-300 mt-0.5">—</p>}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <h3 className="text-sm font-semibold text-gray-800 mb-3">Linked Documents</h3>
                    {documents.length === 0 ? (
                      <p className="text-xs text-gray-400">No documents attached</p>
                    ) : (
                      <div className="space-y-2.5">
                        {documents.slice(0, 6).map((doc: any) => (
                          <div key={doc.id} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-7 h-7 rounded bg-red-50 border border-red-100 flex items-center justify-center flex-shrink-0">
                                <FileText className="w-3.5 h-3.5 text-red-500" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-gray-700 truncate">{doc.document_name}</p>
                                {doc.file_size_kb && <p className="text-[10px] text-gray-400">{doc.file_size_kb} KB</p>}
                              </div>
                            </div>
                            <a href={doc.file_url ?? '#'} download className="p-1 rounded hover:bg-gray-100 text-gray-400 flex-shrink-0">
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <h3 className="text-sm font-semibold text-gray-800 mb-3">Serial Numbers in this Dispatch</h3>
                    {serials.length === 0 ? (
                      <p className="text-xs text-gray-400">No serial numbers recorded</p>
                    ) : (
                      <table className="w-full text-[11px]">
                        <thead>
                          <tr className="border-b border-gray-100">
                            {['Serial No', 'Product', 'QC Status', 'Item Status'].map(h => (
                              <th key={h} className="pb-1.5 text-left text-[10px] font-semibold text-gray-400 pr-2">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {serials.map((s: any) => (
                            <tr key={s.id} className="border-b border-gray-50">
                              <td className="py-1.5 pr-2 font-mono text-blue-600">{s.serial_no}</td>
                              <td className="py-1.5 pr-2 text-gray-700">{s.product ?? '—'}</td>
                              <td className="py-1.5 pr-2">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${s.qc_status === 'Approved' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-600'}`}>{s.qc_status}</span>
                              </td>
                              <td className="py-1.5">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${s.item_status === 'Dispatched' ? 'bg-blue-100 text-blue-700' : s.item_status === 'Delivered' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{s.item_status}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* ── PACKING TAB ── */}
            {tab === 'packing' && (
              <div className="bg-white border border-gray-200 rounded-lg p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-gray-800">Packing Details</h3>
                  {!editingPacking ? (
                    <button onClick={openEditPacking} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                  ) : (
                    <div className="flex gap-2">
                      <button onClick={savePacking} disabled={savingPacking} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                        <Save className="w-3.5 h-3.5" /> {savingPacking ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => setEditingPacking(false)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  )}
                </div>
                {!editingPacking ? (
                  <div className="grid grid-cols-3 gap-6 text-sm">
                    {[
                      ['Total Packages',  order.total_packages   ?? customerOrder.total_packages   ?? '—'],
                      ['Total Weight',    order.total_weight_kg  ? `${order.total_weight_kg} Kg`  : customerOrder.total_weight_kg ? `${customerOrder.total_weight_kg} Kg` : '—'],
                      ['Total Volume',    order.total_volume_cbm ? `${order.total_volume_cbm} CBM` : customerOrder.total_volume_cbm ? `${customerOrder.total_volume_cbm} CBM` : '—'],
                      ['Packing List No', order.packing_list_no  ?? customerOrder.packing_list_no  ?? '—'],
                      ['Freight Type',    order.freight_type     ?? customerOrder.freight_type     ?? '—'],
                      ['Insurance',       order.insurance        ? 'Yes' : 'No'],
                    ].map(([k, v]) => (
                      <div key={String(k)}>
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{k}</p>
                        <p className="text-gray-800 font-semibold">{v}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-4">
                    <Field label="Total Packages"  value={packingForm.total_packages}   onChange={v => setPackingForm((f: any) => ({ ...f, total_packages: v }))}   type="number" />
                    <Field label="Total Weight (Kg)" value={packingForm.total_weight_kg} onChange={v => setPackingForm((f: any) => ({ ...f, total_weight_kg: v }))} type="number" />
                    <Field label="Total Volume (CBM)" value={packingForm.total_volume_cbm} onChange={v => setPackingForm((f: any) => ({ ...f, total_volume_cbm: v }))} type="number" />
                    <Field label="Packing List No" value={packingForm.packing_list_no}  onChange={v => setPackingForm((f: any) => ({ ...f, packing_list_no: v }))} />
                    <Field label="Freight Type"    value={packingForm.freight_type}     onChange={v => setPackingForm((f: any) => ({ ...f, freight_type: v }))} />
                    <div className="flex items-end pb-1">
                      <Field label="Insurance" value={packingForm.insurance} onChange={v => setPackingForm((f: any) => ({ ...f, insurance: v }))} type="checkbox" />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── TRANSPORT TAB ── */}
            {tab === 'transport' && (
              <div className="bg-white border border-gray-200 rounded-lg p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-gray-800">Transport Details</h3>
                  {!editingTransport ? (
                    <button onClick={openEditTransport} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                  ) : (
                    <div className="flex gap-2">
                      <button onClick={saveTransport} disabled={savingTransport} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                        <Save className="w-3.5 h-3.5" /> {savingTransport ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => setEditingTransport(false)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  )}
                </div>
                {!editingTransport ? (
                  <div className="grid grid-cols-3 gap-6 text-sm">
                    {[
                      ['Transporter',      order.transporter_name     ?? customerOrder.transporter_name     ?? '—'],
                      ['Transport Mode',   order.transport_mode       ?? customerOrder.transport_mode       ?? '—'],
                      ['Vehicle No',       order.vehicle_number       ?? '—'],
                      ['Driver Name',      order.driver_name          ?? '—'],
                      ['Driver Phone',     order.driver_phone         ?? '—'],
                      ['LR / AWB No',      order.awb_lr_number ?? order.lr_number ?? '—'],
                      ['LR Date',          fmtDate(order.lr_date)],
                      ['Dispatch From',    order.dispatch_from        ?? '—'],
                      ['Exp. Delivery',    fmtDate(order.expected_delivery_date)],
                      ['Delivery Terms',   order.delivery_terms       ?? customerOrder.delivery_terms       ?? '—'],
                      ['Payment Terms',    order.payment_terms        ?? customerOrder.payment_terms        ?? '—'],
                      ['E-Way Bill',       order.eway_bill_number     ?? '—'],
                    ].map(([k, v]) => (
                      <div key={String(k)}>
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{k}</p>
                        <p className="text-gray-800 font-semibold">{v}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-4">
                    <Field label="Transporter"       value={transportForm.transporter_name}       onChange={v => setTransportForm((f: any) => ({ ...f, transporter_name: v }))} />
                    <Field label="Transport Mode"    value={transportForm.transport_mode}         onChange={v => setTransportForm((f: any) => ({ ...f, transport_mode: v }))} />
                    <Field label="Vehicle No"        value={transportForm.vehicle_number}         onChange={v => setTransportForm((f: any) => ({ ...f, vehicle_number: v }))} />
                    <Field label="Driver Name"       value={transportForm.driver_name}            onChange={v => setTransportForm((f: any) => ({ ...f, driver_name: v }))} />
                    <Field label="Driver Phone"      value={transportForm.driver_phone}           onChange={v => setTransportForm((f: any) => ({ ...f, driver_phone: v }))} />
                    <Field label="LR / AWB No"       value={transportForm.awb_lr_number}          onChange={v => setTransportForm((f: any) => ({ ...f, awb_lr_number: v }))} />
                    <Field label="LR Date"           value={transportForm.lr_date}                onChange={v => setTransportForm((f: any) => ({ ...f, lr_date: v }))} type="date" />
                    <Field label="Dispatch From"     value={transportForm.dispatch_from}          onChange={v => setTransportForm((f: any) => ({ ...f, dispatch_from: v }))} />
                    <Field label="Exp. Delivery Date" value={transportForm.expected_delivery_date} onChange={v => setTransportForm((f: any) => ({ ...f, expected_delivery_date: v }))} type="date" />
                    <Field label="Delivery Terms"    value={transportForm.delivery_terms}         onChange={v => setTransportForm((f: any) => ({ ...f, delivery_terms: v }))} />
                    <Field label="Payment Terms"     value={transportForm.payment_terms}          onChange={v => setTransportForm((f: any) => ({ ...f, payment_terms: v }))} />
                    <Field label="E-Way Bill No"     value={transportForm.eway_bill_number}       onChange={v => setTransportForm((f: any) => ({ ...f, eway_bill_number: v }))} />
                  </div>
                )}
              </div>
            )}

            {/* ── DOCUMENTS TAB ── */}
            {tab === 'documents' && (
              <div className="bg-white border border-gray-200 rounded-lg p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-gray-800">Documents</h3>
                  <button onClick={openAddDocument} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors">
                    <Plus className="w-3.5 h-3.5" /> Add Document
                  </button>
                </div>

                {showAddDocument && (
                  <div className="mb-4 p-4 bg-blue-50 rounded-lg border border-blue-100">
                    <p className="text-xs font-semibold text-blue-700 mb-3">Add Document</p>
                    <div className="grid grid-cols-2 gap-3 mb-3">
                      <Field label="Document Name *"  value={documentForm.document_name}  onChange={v => setDocumentForm(f => ({ ...f, document_name: v }))} />
                      <div>
                        <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5 block">Document Type</label>
                        <select value={documentForm.document_type} onChange={e => setDocumentForm(f => ({ ...f, document_type: e.target.value }))}
                          className="w-full border border-gray-200 rounded-md px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400">
                          <option value="">— Select type —</option>
                          <option>Invoice</option><option>Packing List</option><option>Dispatch Note</option>
                          <option>E-Way Bill</option><option>Insurance</option><option>Test Certificate</option><option>Other</option>
                        </select>
                      </div>
                      <Field label="File URL"         value={documentForm.file_url}       onChange={v => setDocumentForm(f => ({ ...f, file_url: v }))} />
                      <Field label="File Size (KB)"   value={documentForm.file_size_kb}   onChange={v => setDocumentForm(f => ({ ...f, file_size_kb: v }))} type="number" />
                    </div>
                    <div className="flex gap-2">
                      <button onClick={saveDocument} disabled={savingDocument || !documentForm.document_name.trim()}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                        <Save className="w-3.5 h-3.5" /> {savingDocument ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => setShowAddDocument(false)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                )}

                {documents.length === 0 ? (
                  <p className="text-sm text-gray-400">No documents attached</p>
                ) : (
                  <div className="space-y-2">
                    {documents.map((doc: any) => (
                      <div key={doc.id} className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-gray-100 hover:bg-gray-50">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded bg-red-50 border border-red-100 flex items-center justify-center flex-shrink-0">
                            <FileText className="w-4 h-4 text-red-500" />
                          </div>
                          <div>
                            <p className="text-xs font-medium text-gray-800">{doc.document_name}</p>
                            <p className="text-[10px] text-gray-400">{doc.document_type}{doc.file_size_kb ? ` · ${doc.file_size_kb} KB` : ''}{doc.uploaded_by ? ` · ${doc.uploaded_by}` : ''}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {doc.file_url && (
                            <a href={doc.file_url} download className="flex items-center gap-1 text-xs text-blue-600 hover:underline mr-2">
                              <Download className="w-3.5 h-3.5" /> Download
                            </a>
                          )}
                          <button onClick={() => deleteDocument(doc.id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── SERIAL NUMBERS TAB ── */}
            {tab === 'serials' && (
              <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-800">Serial Numbers</h3>
                  <button onClick={openAddSerial} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors">
                    <Plus className="w-3.5 h-3.5" /> Add Serial
                  </button>
                </div>

                {showAddSerial && (
                  <div className="px-4 py-4 bg-blue-50 border-b border-blue-100">
                    <p className="text-xs font-semibold text-blue-700 mb-3">{editSerialId ? 'Edit Serial Number' : 'Add Serial Number'}</p>
                    <div className="grid grid-cols-3 gap-3 mb-3">
                      <Field label="Serial No *"      value={serialForm.serial_no}      onChange={v => setSerialForm(f => ({ ...f, serial_no: v }))} />
                      <Field label="Product"          value={serialForm.product}        onChange={v => setSerialForm(f => ({ ...f, product: v }))} />
                      <Field label="Test Report No"   value={serialForm.test_report_no} onChange={v => setSerialForm(f => ({ ...f, test_report_no: v }))} />
                      <div>
                        <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5 block">QC Status</label>
                        <select value={serialForm.qc_status} onChange={e => setSerialForm(f => ({ ...f, qc_status: e.target.value }))}
                          className="w-full border border-gray-200 rounded-md px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400">
                          <option>Approved</option><option>Pending</option><option>Rejected</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5 block">Item Status</label>
                        <select value={serialForm.item_status} onChange={e => setSerialForm(f => ({ ...f, item_status: e.target.value }))}
                          className="w-full border border-gray-200 rounded-md px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400">
                          <option>Dispatched</option><option>In Transit</option><option>Delivered</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={saveSerial} disabled={savingSerial || !serialForm.serial_no.trim()}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                        <Save className="w-3.5 h-3.5" /> {savingSerial ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => setShowAddSerial(false)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                )}

                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      {['Serial No', 'Product', 'Test Report No', 'QC Status', 'Item Status', ''].map(h => (
                        <th key={h} className="px-4 py-2.5 text-left font-semibold text-gray-500 text-[11px]">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {serials.length === 0 ? (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No serial numbers recorded yet</td></tr>
                    ) : serials.map((s: any) => (
                      <tr key={s.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                        <td className="px-4 py-2.5 font-mono text-blue-600">{s.serial_no}</td>
                        <td className="px-4 py-2.5 text-gray-800">{s.product ?? '—'}</td>
                        <td className="px-4 py-2.5 font-mono text-gray-600">{s.test_report_no ?? '—'}</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${s.qc_status === 'Approved' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>{s.qc_status}</span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${s.item_status === 'Dispatched' ? 'bg-blue-100 text-blue-700' : s.item_status === 'Delivered' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{s.item_status}</span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1">
                            <button onClick={() => openEditSerial(s)} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-blue-600 transition-colors">
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button onClick={() => deleteSerial(s.id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* ── NOTES TAB ── */}
            {tab === 'notes' && (
              <div className="bg-white border border-gray-200 rounded-lg p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-gray-800">Notes &amp; Remarks</h3>
                  {!editingNotes ? (
                    <button onClick={openEditNotes} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                  ) : (
                    <div className="flex gap-2">
                      <button onClick={saveNotes} disabled={savingNotes} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                        <Save className="w-3.5 h-3.5" /> {savingNotes ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => setEditingNotes(false)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-colors">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  )}
                </div>
                {!editingNotes ? (
                  <div className="space-y-4">
                    <div>
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">Remarks</p>
                      {order.remarks ? <p className="text-sm text-gray-700 leading-relaxed">{order.remarks}</p> : <p className="text-sm text-gray-400">No remarks added</p>}
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">Special Instructions</p>
                      {order.special_instructions ? <p className="text-sm text-gray-700 leading-relaxed">{order.special_instructions}</p> : <p className="text-sm text-gray-400">No special instructions</p>}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1 block">Remarks</label>
                      <textarea value={notesForm.remarks} onChange={e => setNotesForm(f => ({ ...f, remarks: e.target.value }))} rows={4}
                        className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none" placeholder="Add remarks…" />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1 block">Special Instructions</label>
                      <textarea value={notesForm.special_instructions} onChange={e => setNotesForm(f => ({ ...f, special_instructions: e.target.value }))} rows={4}
                        className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none" placeholder="Add special instructions…" />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── HISTORY TAB ── */}
            {tab === 'history' && (
              <div className="bg-white border border-gray-200 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-gray-800 mb-4">Activity History</h3>
                {timeline.length === 0 ? (
                  <p className="text-sm text-gray-400">No history yet</p>
                ) : (
                  <div className="space-y-3">
                    {timeline.map((t: any, i: number) => (
                      <div key={t.id ?? i} className="flex gap-3">
                        <div className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 flex-shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-gray-800">{t.status}</p>
                          <p className="text-xs text-gray-400">{fmtDateTime(t.occurred_at)}{t.performed_by ? ` · by ${t.performed_by}` : ''}</p>
                          {t.notes && <p className="text-xs text-gray-500 mt-0.5">{t.notes}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Bottom Workflow Stepper ── */}
            <div className="bg-white border border-gray-200 rounded-lg px-5 py-4 flex-shrink-0">
              <div className="flex items-center overflow-x-auto">
                {WORKFLOW_STEPS.map((step, i) => {
                  const isDone   = i <= wfIdx
                  const isActive = i === wfIdx
                  return (
                    <React.Fragment key={step.label}>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {isDone && !isActive ? (
                          <div className="w-5 h-5 rounded-full bg-blue-600 border-2 border-blue-600 flex items-center justify-center">
                            <CheckCircle2 className="w-3 h-3 text-white" />
                          </div>
                        ) : isActive ? (
                          <div className="w-5 h-5 rounded-full bg-blue-600 border-2 border-blue-600 flex items-center justify-center text-white text-[10px] font-bold">
                            {i + 1}
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-white border-2 border-gray-300 flex items-center justify-center text-gray-400 text-[10px] font-bold">
                            {i + 1}
                          </div>
                        )}
                        <span className={`text-[10px] font-medium whitespace-nowrap ${isDone || isActive ? 'text-blue-600' : 'text-gray-400'}`}>{step.label}</span>
                      </div>
                      {i < WORKFLOW_STEPS.length - 1 && (
                        <div className={`flex-1 h-0.5 mx-2 min-w-[16px] ${i < wfIdx ? 'bg-blue-600' : 'bg-gray-200'}`} />
                      )}
                    </React.Fragment>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ── Right Sidebar ── */}
        <div className="w-64 flex-shrink-0 border-l border-gray-200 bg-white overflow-y-auto">
          <div className="p-4 space-y-5">

            {/* Dispatch Progress */}
            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-3">Dispatch Progress</h4>
              <div>
                {progressEntries.map(({ step, at }, i) => {
                  const isDone = i <= activeStepIdx && activeStepIdx >= 0
                  const isLast = i === PROGRESS_STEPS.length - 1
                  return (
                    <div key={step} className="flex gap-2.5">
                      <div className="flex flex-col items-center">
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${isDone ? 'bg-blue-600 border-blue-600' : 'bg-white border-gray-300'}`}>
                          {isDone && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                        {!isLast && <div className={`w-0.5 my-0.5 ${isDone ? 'bg-blue-600' : 'bg-gray-200'}`} style={{ minHeight: '20px' }} />}
                      </div>
                      <div className="pb-3 flex-1 min-w-0">
                        <p className={`text-xs font-semibold leading-tight ${isDone ? 'text-gray-800' : 'text-gray-400'}`}>{step}</p>
                        {at ? <p className="text-[10px] text-gray-400 mt-0.5">{fmtDateTime(at)}</p> : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Status Buttons */}
            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Change Status</h4>
              <div className="space-y-1.5">
                {ALL_STATUSES.map(s => {
                  const isCurrent = order.status === s
                  const isCancel  = s === 'Cancelled'
                  return (
                    <button
                      key={s}
                      onClick={() => !isCurrent && doAction(s)}
                      disabled={isCurrent || advancing}
                      className={`w-full text-left flex items-center justify-between px-3 py-2 rounded-md border text-xs font-semibold transition-colors disabled:cursor-default ${
                        isCurrent
                          ? `${STATUS_COLORS[s] ?? 'bg-blue-100 text-blue-700'} border-transparent`
                          : isCancel
                          ? 'border-red-200 text-red-600 hover:bg-red-50'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <span>{s}</span>
                      {isCurrent && <span className="text-[10px] font-normal opacity-70">current</span>}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Quick Actions */}
            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Quick Actions</h4>
              <div className="space-y-2">
                {nextStatus && nextLabel && (
                  <button
                    onClick={() => doAction(nextStatus)}
                    disabled={advancing}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md border border-green-300 text-green-700 text-xs font-semibold hover:bg-green-50 disabled:opacity-50 transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {nextLabel}
                  </button>
                )}
                <button className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md border border-gray-200 text-gray-600 text-xs font-semibold hover:bg-gray-50 transition-colors">
                  <Printer className="w-3.5 h-3.5" /> Print Dispatch Note
                </button>
                <button className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md border border-gray-200 text-gray-600 text-xs font-semibold hover:bg-gray-50 transition-colors">
                  <FileText className="w-3.5 h-3.5" /> Print Invoice
                </button>
                <button className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md border border-gray-200 text-gray-600 text-xs font-semibold hover:bg-gray-50 transition-colors">
                  <Package className="w-3.5 h-3.5" /> Print Packing List
                </button>
                {canCancel && (
                  <button
                    onClick={() => doAction('Cancelled')}
                    disabled={advancing}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md border border-red-200 bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100 disabled:opacity-50 transition-colors"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel Dispatch
                  </button>
                )}
              </div>
            </div>

            {/* Logistics Info */}
            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Logistics Info</h4>
              <div className="space-y-1.5 text-xs">
                {[
                  ['Transporter',        order.transporter_name ?? '—'],
                  ['Vehicle No',         order.vehicle_number   ?? '—'],
                  ['Driver Name',        order.driver_name      ?? '—'],
                  ['Driver Phone',       order.driver_phone     ?? '—'],
                  ['Dispatch From',      order.dispatch_from    ?? '—'],
                  ['Estimated Delivery', fmtDate(order.expected_delivery_date)],
                ].map(([k, v]) => (
                  <div key={String(k)} className="flex justify-between gap-2">
                    <span className="text-gray-400 flex-shrink-0">{k}</span>
                    <span className="font-semibold text-gray-800 text-right">{v}</span>
                  </div>
                ))}
              </div>
              <button className="mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-blue-200 text-blue-600 text-xs font-semibold hover:bg-blue-50 transition-colors">
                <MapPin className="w-3.5 h-3.5" /> Track Shipment
              </button>
            </div>

            {/* Shipping Address */}
            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Shipping Address</h4>
              <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap">
                {order.shipping_address ?? order.delivery_address ?? customerOrder.shipping_address ?? customerOrder.delivery_address ?? '—'}
              </p>
              {(order.contact_person || order.consignee_name) && (
                <p className="text-xs text-gray-500 mt-1">Contact: {order.contact_person ?? order.consignee_name}</p>
              )}
              {order.contact_phone && <p className="text-xs text-gray-500">Phone: {order.contact_phone}</p>}
            </div>

            {/* Billing Address */}
            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Billing Address</h4>
              <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap">
                {order.billing_address ?? customerOrder.billing_address ?? '—'}
              </p>
              {order.billing_contact_person && <p className="text-xs text-gray-500 mt-1">Contact: {order.billing_contact_person}</p>}
              {order.billing_contact_phone  && <p className="text-xs text-gray-500">Phone: {order.billing_contact_phone}</p>}
            </div>

            {/* Shortcuts */}
            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Shortcuts</h4>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { icon: <Paperclip className="w-4 h-4" />,     label: 'Attachments' },
                  { icon: <Mail className="w-4 h-4" />,          label: 'Email' },
                  { icon: <MessageCircle className="w-4 h-4" />, label: 'WhatsApp' },
                  { icon: <ShoppingCart className="w-4 h-4" />,  label: 'View Sales Order' },
                ].map(s => (
                  <button key={s.label} title={s.label}
                    className="flex flex-col items-center gap-1 p-2 rounded-md border border-gray-100 hover:bg-gray-50 transition-colors text-gray-500">
                    {s.icon}
                    <span className="text-[9px] text-gray-400 text-center leading-tight">{s.label}</span>
                  </button>
                ))}
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  )
}
