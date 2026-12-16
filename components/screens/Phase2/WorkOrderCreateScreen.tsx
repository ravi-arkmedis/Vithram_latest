'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR, { useSWRConfig } from 'swr'
import { DIRECT_MANUAL_SOURCE, WO_NUMBER_MAX_LENGTH, todayInIst, type WoNumberMode } from '@/lib/work-order-header'
import {
  GitBranch, Play, ChevronDown, Eye, SkipForward,
  MoreHorizontal, Calendar, XCircle, Save,
  Plus, Trash2, AlertCircle, CheckCircle2, Loader2, Search,
  Pencil, FileEdit, PauseCircle, PlayCircle, Ban, Download, ArrowLeft,
} from 'lucide-react'
import { downloadElementAsPdf } from '@/lib/download-pdf'
import { WorkOrderComponentPicker } from './WorkOrderComponentPicker'
import {
  WorkOrderAttachmentsPanel,
  WorkOrderHistoryPanel,
  uploadWoAttachment,
  type AmendAttachmentState,
  type FailedUpload,
  type SavedWorkOrderRef,
  type StagedAmendFile,
} from './WorkOrderAttachmentsHistory'
import { checkWoQtyFormat, computeShortageQty, isEligibleWoComponent, qcRequiredLabel } from '@/lib/work-order-component'
import { computeEstimatedHours, type WoRoutingResolution } from '@/lib/work-order-routing'
import { WorkOrderRawMaterials } from './WorkOrderRawMaterials'
import WorkOrderAdditionalMaterial from './WorkOrderAdditionalMaterial'
import { toPayloadRows, toUiRows, validateMaterialRows, type MaterialUiRow } from '@/lib/work-order-materials'

// ─── Fetcher ──────────────────────────────────────────────────────────────────
const fetcher = (url: string) => fetch(url).then(r => r.json())

// ─── Types ────────────────────────────────────────────────────────────────────
type ActiveTab = 'routing' | 'raw_materials' | 'attachments' | 'history'

interface RoutingOp {
  _id: string   // local-only uuid for list keys
  seq: number
  op_code: string
  op_name: string
  wc_id: string
  wc_code: string
  std_time: string
  setup_time: string
  move_time: string
  inspection: boolean
  status: string
}

interface InventoryItem {
  id: string; item_code: string; item_name: string
  category_name?: string; uom_abbr?: string; uom_name?: string | null
  item_type_name?: string | null
  current_stock?: number; available_stock?: number; reserved_stock?: number
  stock_display?: { available: number | null; reserved: number | null; current: number | null }
  min_level?: number
  qc_status?: string
  status?: string | null
  fulfillment_name?: string | null
  qc_required?: boolean | null
}

interface Order {
  id: string; order_number: string; customer_name: string
  line_items?: any[]
}

interface Profile { id: string; name: string; email: string }
interface WorkCenter { id: string; wc_code: string; wc_name: string }
interface Routing {
  id: string; routing_code: string; component_name: string
  revision?: string; routing_desc?: string
}

// ─── Constants ────────────────────────────────────────────────────────────────
const TABS: { key: ActiveTab; label: string; num: number }[] = [
  { key: 'routing', label: 'Routing Operations', num: 7 },
  { key: 'raw_materials', label: 'Raw Materials', num: 8 },
  { key: 'attachments', label: 'Attachments', num: 9 },
  { key: 'history', label: 'History', num: 10 },
]
const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Critical']
const SOURCE_TYPES = ['Customer Shortage', 'Stock Order', DIRECT_MANUAL_SOURCE]

// ─── Small helpers ────────────────────────────────────────────────────────────
function SectionHeader({ num, title }: { num: number; title: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span className="text-xs font-bold text-blue-600 tracking-wide uppercase">
        {num}. {title}
      </span>
    </div>
  )
}
function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block text-[11px] text-gray-500 mb-0.5">
      {children}{required && <span className="text-red-400 ml-0.5">*</span>}
    </label>
  )
}
function Input({ className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 ${className}`}
      {...props}
    />
  )
}
function Select({ className = '', children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }) {
  return (
    <div className="relative">
      <select
        className={`w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white appearance-none pr-6 focus:outline-none focus:ring-1 focus:ring-blue-400 ${className}`}
        {...props}
      >
        {children}
      </select>
      <ChevronDown size={11} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
    </div>
  )
}
function ReadonlyField({ value, className = '' }: { value: string; className?: string }) {
  return (
    <div className={`bg-gray-50 border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 min-h-[28px] ${className}`}>
      {value}
    </div>
  )
}

// ─── Add Operation Modal ──────────────────────────────────────────────────────
function AddOperationModal({
  workCenters,
  existingOps,
  onAdd,
  onClose,
}: {
  workCenters: WorkCenter[]
  existingOps: RoutingOp[]
  onAdd: (op: RoutingOp) => void
  onClose: () => void
}) {
  const nextSeq = existingOps.length > 0
    ? Math.max(...existingOps.map(o => o.seq)) + 10
    : 10

  const [form, setForm] = useState<Omit<RoutingOp, '_id'>>({
    seq: nextSeq,
    op_code: '',
    op_name: '',
    wc_id: '',
    wc_code: '',
    std_time: '1.00',
    setup_time: '0',
    move_time: '0',
    inspection: false,
    status: 'Pending',
  })
  const [err, setErr] = useState('')

  function handleWcChange(wcId: string) {
    const wc = workCenters.find(w => w.id === wcId)
    setForm(f => ({ ...f, wc_id: wcId, wc_code: wc?.wc_code ?? '' }))
  }

  function handleSubmit() {
    if (!form.op_code.trim()) { setErr('Operation Code is required.'); return }
    if (!form.op_name.trim()) { setErr('Operation Name is required.'); return }
    onAdd({ ...form, _id: crypto.randomUUID() })
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-[560px] p-6">
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm font-bold text-gray-800">Add Routing Operation</span>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><XCircle size={18} /></button>
        </div>
        {err && (
          <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mb-3">
            <AlertCircle size={13} />{err}
          </div>
        )}
        <div className="grid grid-cols-3 gap-3">
          <div>
            <FieldLabel required>Seq</FieldLabel>
            <Input type="number" min={1} value={form.seq}
              onChange={e => setForm(f => ({ ...f, seq: parseInt(e.target.value) || nextSeq }))} />
          </div>
          <div>
            <FieldLabel required>Operation Code</FieldLabel>
            <Input value={form.op_code}
              onChange={e => setForm(f => ({ ...f, op_code: e.target.value }))} placeholder="OP-10" />
          </div>
          <div>
            <FieldLabel required>Operation Name</FieldLabel>
            <Input value={form.op_name}
              onChange={e => setForm(f => ({ ...f, op_name: e.target.value }))} placeholder="Rough Cutting" />
          </div>
          <div className="col-span-3">
            <FieldLabel>Work Centre</FieldLabel>
            <Select value={form.wc_id} onChange={e => handleWcChange(e.target.value)}>
              <option value="">— Select Work Centre —</option>
              {workCenters.map(wc => (
                <option key={wc.id} value={wc.id}>{wc.wc_code} — {wc.wc_name}</option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Std Time (Hrs)</FieldLabel>
            <Input type="number" step="0.01" value={form.std_time}
              onChange={e => setForm(f => ({ ...f, std_time: e.target.value }))} />
          </div>
          <div>
            <FieldLabel>Setup Time (Min)</FieldLabel>
            <Input type="number" min={0} value={form.setup_time}
              onChange={e => setForm(f => ({ ...f, setup_time: e.target.value }))} />
          </div>
          <div>
            <FieldLabel>Move Time (Min)</FieldLabel>
            <Input type="number" min={0} value={form.move_time}
              onChange={e => setForm(f => ({ ...f, move_time: e.target.value }))} />
          </div>
          <div className="flex items-center gap-2 mt-4">
            <input
              id="insp_req"
              type="checkbox"
              checked={form.inspection}
              onChange={e => setForm(f => ({ ...f, inspection: e.target.checked }))}
              className="rounded border-gray-300 text-blue-600 focus:ring-blue-400"
            />
            <label htmlFor="insp_req" className="text-xs text-gray-700 cursor-pointer">Inspection Required</label>
          </div>
          <div>
            <FieldLabel>Status</FieldLabel>
            <Select value={form.status}
              onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
              {['Pending', 'In Progress', 'Completed', 'On Hold'].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 mt-5">
          <button onClick={onClose}
            className="px-4 py-1.5 border border-gray-300 rounded text-xs text-gray-700 hover:bg-gray-50 transition-colors">
            Cancel
          </button>
          <button onClick={handleSubmit}
            className="px-4 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors">
            Add Operation
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────
// With no props this is the Create Work Order screen. With `woId` it shows that saved Work Order:
// read-only by default, as an editable Draft (`edit`), or as an amendment of a Released / On Hold
// work order (`amend`). `version` opens a superseded amendment read-only.
export function WorkOrderCreateScreen({
  woId,
  initialMode,
  version,
}: {
  woId?: string
  initialMode?: 'view' | 'edit' | 'amend'
  version?: number
} = {}) {
  const router = useRouter()
  const { mutate: globalMutate } = useSWRConfig()

  // ── UI state ────────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<ActiveTab>('routing')
  const [savedWo, setSavedWo] = useState<SavedWorkOrderRef | null>(null)
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [failedUploads, setFailedUploads] = useState<FailedUpload[]>([])
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const saveInFlight = useRef(false)

  // ── Remote data ─────────────────────────────────────────────────────────────
  const { data: ordersData } = useSWR<{ orders: Order[] }>('/api/orders', fetcher)
  const { data: itemsData, error: itemsFetchError } = useSWR<{ items: InventoryItem[] }>('/api/inventory/items', fetcher)
  const { data: profilesData } = useSWR<{ profiles: Profile[] }>('/api/profiles', fetcher)

  const orders = ordersData?.orders ?? []
  const items = itemsData?.items ?? []
  const [materialRows, setMaterialRows] = useState<MaterialUiRow[]>([])
  const materialItemsState: 'loading' | 'ready' | 'error' =
    itemsFetchError || (itemsData && !Array.isArray(itemsData.items)) ? 'error' : !itemsData ? 'loading' : 'ready'
  const profiles = profilesData?.profiles ?? []

  // ── Saved work order (view / edit / amend) ──────────────────────────────────
  const isSaved = !!woId
  const [mode, setMode] = useState<'view' | 'edit' | 'amend'>(initialMode ?? 'view')
  const { data: woData, mutate: mutateWo } = useSWR<{ workOrder?: any; meta?: any; error?: string }>(
    woId ? `/api/work-orders/${woId}${version !== undefined ? `?version=${version}` : ''}` : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  const loadedWo = woData?.workOrder
  const meta = woData?.meta
  const caps = meta?.capabilities
  const loadFailed = isSaved && !!woData && !loadedWo
  // Edit / Amend only apply to the current version and only when the server says it is still allowed.
  const effectiveMode: 'create' | 'view' | 'edit' | 'amend' = !isSaved
    ? 'create'
    : !meta?.isCurrent
      ? 'view'
      : mode === 'edit' && caps?.canEdit
        ? 'edit'
        : mode === 'amend' && caps?.canAmend
          ? 'amend'
          : 'view'
  const readOnly = effectiveMode === 'view'
  const isAmend = effectiveMode === 'amend'
  const orderTouched = useRef(false)
  const [amendReason, setAmendReason] = useState('')
  const [amendRemovedIds, setAmendRemovedIds] = useState<string[]>([])
  const [amendAdded, setAmendAdded] = useState<StagedAmendFile[]>([])
  const [actionDialog, setActionDialog] = useState<'hold' | 'cancel' | 'resume' | null>(null)
  const [actionReason, setActionReason] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const pdfRef = useRef<HTMLDivElement>(null)

  // ── Section 1: Work Order Information ───────────────────────────────────────
  const todayStr = todayInIst()
  const [woDate, setWoDate] = useState(todayStr)
  const [priority, setPriority] = useState('Medium')
  const [woNumberMode, setWoNumberMode] = useState<WoNumberMode>('automatic')
  const [manualWoNumber, setManualWoNumber] = useState('')
  const [debouncedWoNumber, setDebouncedWoNumber] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setDebouncedWoNumber(manualWoNumber.trim()), 400)
    return () => clearTimeout(t)
  }, [manualWoNumber])

  const { data: woNumberCheck } = useSWR<{ exists?: boolean }>(
    woNumberMode === 'manual' && debouncedWoNumber
      ? `/api/work-orders/check-number?number=${encodeURIComponent(debouncedWoNumber)}`
      : null,
    fetcher,
  )
  const woNumberClash =
    woNumberMode === 'manual' &&
    !!debouncedWoNumber &&
    debouncedWoNumber === manualWoNumber.trim() &&
    woNumberCheck?.exists === true

  // ── Section 2: Source Information ────────────────────────────���─────────────
  const [sourceType, setSourceType] = useState('Customer Shortage')
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [customerOrderNo, setCustomerOrderNo] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [bomLineNo, setBomLineNo] = useState('')
  const [selectedSourceNeedId,setSelectedSourceNeedId]=useState('')
  const [creationReason, setCreationReason] = useState('')
  const isDirectManual = sourceType === DIRECT_MANUAL_SOURCE
  const isSourceLinked = sourceType==='Stock Order'||sourceType==='Customer Shortage'
  const {data:sourceNeedsData,error:sourceNeedsError}=useSWR<{needs:any[]}>(
   isSourceLinked && (sourceType==='Stock Order'||selectedOrderId)
    ? `/api/work-orders/source-needs?source_type=${encodeURIComponent(sourceType)}${selectedOrderId?`&order_id=${selectedOrderId}`:''}`:null,fetcher)
  const sourceNeeds=sourceNeedsData?.needs||[]
  const selectedSourceNeed=sourceNeeds.find(n=>n.id===selectedSourceNeedId)
  function selectSourceNeed(id:string){
    setSelectedSourceNeedId(id)
    const n=sourceNeeds.find(n=>n.id===id)
    setSelectedItemId(n?.inventory_item_id||'')
    setBomLineNo(n?.bom_line_no||'')
    setWorkOrderQtyText(n?String(n.qty_to_order):'')
    setRequiredQty(n?.qty_to_order||0)
  }

  function handleSourceTypeChange(next: string) {
    // Drop any linked order and typed references when the source family changes,
    // so nothing stale from another source continues to apply.
    setSelectedOrderId('')
    setCustomerOrderNo('')
    setCustomerName('')
    setBomLineNo('')
    setPickerOpen(false)
    setSourceType(next)
    setSelectedSourceNeedId('')
    setSelectedItemId('')
    setWorkOrderQtyText('')
    setBomLineNo('')
  }

  // Auto-fill customer when order is selected (linked-source only)
  useEffect(() => {
    if (sourceType !== 'Customer Shortage') return
    // A saved work order keeps its saved customer values until the order is changed by hand.
    if (isSaved && !orderTouched.current) return
    if (!selectedOrderId) { setCustomerOrderNo(''); setCustomerName(''); return }
    const order = orders.find(o => o.id === selectedOrderId)
    if (order) {
      setCustomerOrderNo(order.order_number)
      setCustomerName(order.customer_name ?? '')
    }
  }, [selectedOrderId, orders, sourceType, isSaved])

  // ── Section 3: Component Information ────────────���─────────────────────────��
  const [selectedItemId, setSelectedItemId] = useState('')
  const [componentCode, setComponentCode] = useState('')
  const [componentName, setComponentName] = useState('')
  const [componentCategory, setComponentCategory] = useState('')
  const [uom, setUom] = useState('Nos')
  const [qcRequired, setQcRequired] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)

  // Auto-fill component fields from the Inventory Item whenever the selection changes,
  // so nothing from a previously selected component stays attached.
  useEffect(() => {
    if (!selectedItemId) return
    const item = items.find(i => i.id === selectedItemId)
    if (!item) return
    const unchangedSaved = isSaved && !!loadedWo && selectedItemId === loadedWo.inventory_item_id
    // Viewing a saved version shows its saved values, never live Inventory.
    if (unchangedSaved && effectiveMode === 'view') return
    // An unchanged component keeps its saved identity; only the stock position is refreshed.
    if (!unchangedSaved) {
      setComponentCode(item.item_code)
      setComponentName(item.item_name)
      setComponentCategory(item.category_name ?? '')
      setUom(item.uom_abbr ?? 'Nos')
      setQcRequired(qcRequiredLabel(item.qc_required))
    }
    // Current Stock and Minimum Level are read-only Inventory values for the selected component.
    setAvailableQty(item.current_stock ?? 0)
    setReservedQty(item.reserved_stock ?? 0)
    // Available Stock comes from Inventory's shared calculation; a missing value is null, never 0.
    setInventoryAvailable(item.stock_display ? item.stock_display.available : null)
    setMinLevel(item.min_level ?? null)
  }, [selectedItemId, items, isSaved, loadedWo, effectiveMode])

  // ── Section 4: Quantity Information ─────────────────────────────────────────
  const [requiredQty, setRequiredQty] = useState<number>(0)
  const [availableQty, setAvailableQty] = useState<number>(0)
  const [reservedQty, setReservedQty] = useState<number>(0)
  // undefined = not loaded (e.g. viewing a saved version); null = Inventory could not provide a valid value.
  const [inventoryAvailable, setInventoryAvailable] = useState<number | null | undefined>(undefined)
  const [minLevel, setMinLevel] = useState<number | null>(null)
  // Work Order Qty is typed manually; kept as text so it can be blank and is never auto-filled.
  const [workOrderQtyText, setWorkOrderQtyText] = useState('')
  const workOrderQty = workOrderQtyText.trim() === '' ? 0 : Number(workOrderQtyText)

  // Shortage Qty = max(0, Minimum Level − Current Stock); null (shown as —) when no Minimum Level is set.
  const shortageQty = !selectedItemId
    ? null
    : isSaved && readOnly && loadedWo
      ? (loadedWo.shortage_qty == null ? null : Number(loadedWo.shortage_qty))
      : computeShortageQty(availableQty, minLevel)

  // ── Section 5: Routing Information ──────────────────────────────────────────
  // The routing is resolved automatically from the selected component (never chosen by hand).
  // The SWR key changes with the component, so a previous component's routing is never kept.
  // A saved work order shows its frozen routing; it only re-resolves from the Routing Master when
  // the component is changed while editing.
  const savedOpsList: any[] = isSaved && loadedWo && Array.isArray(loadedWo.operations) ? loadedWo.operations : []
  const frozenRouting =
    isSaved && !!loadedWo &&
    (readOnly ||
      (selectedItemId === loadedWo.inventory_item_id && !!loadedWo.routing_id && savedOpsList.length > 0))
  // The revision the user picked, tied to the component it was picked for.
  const [routingPick, setRoutingPick] = useState<{ itemId: string; routingId: string }>({ itemId: '', routingId: '' })
  const pickedRoutingId = routingPick.itemId === selectedItemId ? routingPick.routingId : ''
  const { data: routingData, isLoading: routingLoading } = useSWR<WoRoutingResolution & { error?: string | null }>(
    selectedItemId && !frozenRouting
      ? `/api/work-orders/component-routing?inventory_item_id=${encodeURIComponent(selectedItemId)}${pickedRoutingId ? `&routing_id=${encodeURIComponent(pickedRoutingId)}` : ''}`
      : null,
    fetcher,
    { keepPreviousData: true },
  )
  const routingCandidates = !frozenRouting && selectedItemId && routingData && !routingData.error ? routingData.candidates ?? [] : []
  const routingWarning = !frozenRouting && selectedItemId && routingData && !routingData.error ? routingData.warning ?? null : null
  const resolvedRouting: { id: string; routing_code: string; component_name?: string | null; revision?: string | null } | null =
    frozenRouting
      ? (loadedWo?.routing_id
          ? { id: loadedWo.routing_id, routing_code: loadedWo.routing_code, component_name: loadedWo.routing_name, revision: loadedWo.routing_revision }
          : null)
      : selectedItemId && routingData && !routingData.error ? routingData.routing : null
  const routingError = !frozenRouting && selectedItemId && !routingLoading ? (routingData?.error ?? null) : null

  const routingOps: RoutingOp[] = frozenRouting
    ? savedOpsList.map((o, i) => ({
        _id: String(o._id ?? i),
        seq: Number(o.seq) || 0,
        op_code: o.op_code ?? '',
        op_name: o.op_name ?? '',
        wc_id: o.wc_id ?? '',
        wc_code: o.wc_code ?? '',
        std_time: String(o.std_time ?? 0),
        setup_time: String(o.setup_time ?? 0),
        move_time: '0',
        inspection: !!o.inspection,
        status: o.status ?? 'Pending',
      }))
    : resolvedRouting
    ? (routingData?.operations ?? []).map(op => ({
        _id: op.id,
        seq: op.seq_no,
        op_code: op.operation_code,
        op_name: op.operation_name,
        wc_id: op.work_center_id ?? '',
        wc_code: op.work_center_code ?? '',
        std_time: String(op.std_time_min ?? 0),
        setup_time: String(op.setup_time_min ?? 0),
        move_time: '0',
        // QC Required is inherited from the component's Inventory Master, never from the routing operation.
        inspection: qcRequired === 'Yes',
        status: 'Pending',
      }))
    : []

  const routingCode = resolvedRouting?.routing_code ?? ''
  const routingName = resolvedRouting?.component_name ?? ''
  const routingRevision = resolvedRouting?.revision ?? ''
  const totalOps = routingOps.length

  // Estimated Hours = [(WO Qty × total Std Time) + total Setup Time] ÷ 60; one setup per operation.
  // null (shown as —) whenever it cannot be calculated, so it never looks like a real value.
  const savedStdTotal = savedOpsList.reduce((s, o) => s + (Number(o.std_time) || 0), 0)
  const savedSetupTotal = savedOpsList.reduce((s, o) => s + (Number(o.setup_time) || 0), 0)
  const estimatedHours: number | null = frozenRouting
    ? readOnly
      ? (loadedWo?.estimated_hours == null ? null : Number(loadedWo.estimated_hours))
      : computeEstimatedHours(workOrderQty, savedStdTotal, savedSetupTotal, totalOps)
    : resolvedRouting && routingData
      ? computeEstimatedHours(workOrderQty, routingData.total_std_min, routingData.total_setup_min, totalOps)
      : null
  const estimatedHoursText = estimatedHours === null ? '—' : `${estimatedHours.toFixed(2)} Hrs`

  // View Routing opens the exact routing revision read-only in a new tab so unsaved entries stay intact.
  const viewRoutingHref = resolvedRouting
    ? `/dashboard/component-routing-master?routing_id=${encodeURIComponent(resolvedRouting.id)}&readonly=1`
    : null

  // ── Section 6: Planning Details ──────────────────────────────────────────────
  const [planningOwnerId, setPlanningOwnerId] = useState('')
  const [productionOwnerId, setProductionOwnerId] = useState('')
  const [plannedStartDate, setPlannedStartDate] = useState('')
  const [targetCompletionDate, setTargetCompletionDate] = useState('')

  // ── Load a saved work order into the form ───────────────────────────────────
  const hydratedKey = useRef<string | null>(null)
  const hydrateFromSaved = useCallback((wo: any) => {
    orderTouched.current = false
    setWoDate(String(wo.wo_date ?? '').slice(0, 10) || todayInIst())
    setPriority(wo.priority ?? 'Medium')
    setSourceType(wo.source_type ?? 'Customer Shortage')
    setSelectedOrderId(wo.order_id ?? '')
    setCustomerOrderNo(wo.customer_order_no ?? '')
    setCustomerName(wo.customer_name ?? '')
    setBomLineNo(wo.bom_line_no ?? '')
    setSelectedSourceNeedId(wo.source_type==='Stock Order'?(wo.stock_need_id||''):(wo.customer_shortage_need_id||''))
    setCreationReason(wo.creation_reason ?? '')
    setSelectedItemId(wo.inventory_item_id ?? '')
    setComponentCode(wo.component_code ?? '')
    setComponentName(wo.component_name ?? '')
    setComponentCategory(wo.component_category ?? '')
    setUom(wo.uom ?? 'Nos')
    setQcRequired(wo.qc_required ?? '')
    setRequiredQty(Number(wo.required_qty) || 0)
    setAvailableQty(Number(wo.available_qty) || 0)
    setMinLevel(null)
    setWorkOrderQtyText(Number(wo.work_order_qty) > 0 ? String(Number(wo.work_order_qty)) : '')
    setPlanningOwnerId(wo.planning_owner_id ?? '')
    setProductionOwnerId(wo.production_owner_id ?? '')
    setPlannedStartDate(String(wo.planned_start_date ?? '').slice(0, 10))
    setTargetCompletionDate(String(wo.target_completion_date ?? '').slice(0, 10))
    setMaterialRows(toUiRows(wo.raw_materials))
    setAmendReason('')
    setAmendRemovedIds([])
    setAmendAdded([])
  }, [])

  useEffect(() => {
    if (!loadedWo) return
    const key = `${loadedWo.id}:${meta?.viewedAmendmentNo ?? ''}:${loadedWo.updated_at ?? ''}`
    if (hydratedKey.current === key) return
    hydratedKey.current = key
    hydrateFromSaved(loadedWo)
  }, [loadedWo, meta, hydrateFromSaved])

  function cancelEditing() {
    if (loadedWo) hydrateFromSaved(loadedWo)
    setSaveMsg(null)
    setMode('view')
    router.replace(`/dashboard/work-orders/${woId}`)
  }

  async function runAction(action: 'hold' | 'resume' | 'cancel') {
    if (!woId || actionBusy) return
    if (action !== 'resume' && !actionReason.trim()) {
      setSaveMsg({ type: 'error', text: action === 'hold' ? 'Reason for Hold is required.' : 'Reason for Cancellation is required.' })
      return
    }
    setActionBusy(true)
    try {
      const res = await fetch(`/api/work-orders/${woId}/actions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason: actionReason.trim() }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setActionDialog(null)
      setActionReason('')
      setSaveMsg({ type: 'success', text: `Work order ${action === 'hold' ? 'put on hold' : action === 'resume' ? 'resumed' : 'cancelled'}.` })
      await mutateWo()
      globalMutate(`/api/work-orders/${woId}/history`)
    } catch (e: any) {
      setSaveMsg({ type: 'error', text: e.message ?? 'The action could not be completed.' })
      setActionDialog(null)
    } finally {
      setActionBusy(false)
    }
  }

  async function handleDownloadPdf() {
    if (!pdfRef.current || downloading) return
    setDownloading(true)
    try {
      await downloadElementAsPdf(pdfRef.current, `${loadedWo?.wo_number ?? 'work-order'}${meta && !meta.isCurrent ? `-amd-${meta.viewedAmendmentNo}` : ''}.pdf`)
    } catch {
      setSaveMsg({ type: 'error', text: 'The PDF could not be generated. Please try again.' })
    } finally {
      setDownloading(false)
    }
  }

  // ── Save / Release ────────────────────────────────────────────────────────
  async function handleSave(woStatus: string) {
    // Top and bottom action bars share this handler; one in-flight save and one record per screen.
    if (saveInFlight.current) return
    if (effectiveMode === 'view') return
    if (isAmend) {
      // An amendment is always validated with the full Release rules.
      woStatus = 'Released'
      if (!amendReason.trim()) {
        setSaveMsg({ type: 'error', text: 'Reason for Amendment is required.' })
        return
      }
    }
    if (effectiveMode === 'create' && savedWo) {
      setSaveMsg({ type: 'error', text: `Work Order ${savedWo.wo_number} has already been saved. Open it from the Work Orders list instead of saving again.` })
      return
    }
    setSaveMsg(null)
    if (!woDate) { setSaveMsg({ type: 'error', text: 'WO Date is required.' }); return }
    if (woDate > todayInIst()) {
      setSaveMsg({ type: 'error', text: 'WO Date cannot be in the future. Select today or an earlier date.' })
      return
    }
    if (woNumberMode === 'manual') {
      if (!manualWoNumber.trim()) {
        setSaveMsg({ type: 'error', text: 'Enter a Work Order No., or switch to Automatic.' })
        return
      }
      if (woNumberClash) {
        setSaveMsg({ type: 'error', text: `Work Order No. "${manualWoNumber.trim()}" already belongs to another work order. Enter a different number.` })
        return
      }
    }
    if (woStatus === 'Released' && isDirectManual && !creationReason.trim()) {
      setSaveMsg({ type: 'error', text: 'Reason for Creating Work Order is required to release a Direct / Manual work order.' })
      return
    }
    if (woStatus === 'Released' && !selectedItemId) {
      setSaveMsg({ type: 'error', text: 'Select an eligible component Item before releasing the work order.' })
      return
    }
    const qtyFormatError = checkWoQtyFormat(workOrderQty)
    if (qtyFormatError) {
      setSaveMsg({ type: 'error', text: qtyFormatError })
      return
    }
    if (woStatus === 'Released' && !(workOrderQty > 0)) {
      setSaveMsg({ type: 'error', text: 'Work Order Qty must be greater than zero to release a work order.' })
      return
    }
    if (selectedItemId) {
      const chosen = items.find(i => i.id === selectedItemId)
      if (!chosen || !isEligibleWoComponent(chosen)) {
        setSaveMsg({ type: 'error', text: 'The selected component is not an Active Production — In-House / Outsourced Item. Select an eligible Item.' })
        return
      }
    }
    if (woStatus === 'Released') {
      if (!productionOwnerId) {
        setSaveMsg({ type: 'error', text: 'Production Owner is required to release a work order.' })
        return
      }
      if (!plannedStartDate) {
        setSaveMsg({ type: 'error', text: 'Planned Start Date is required to release a work order.' })
        return
      }
      if (!targetCompletionDate) {
        setSaveMsg({ type: 'error', text: 'Target Completion Date is required to release a work order.' })
        return
      }
      if (targetCompletionDate < plannedStartDate) {
        setSaveMsg({ type: 'error', text: 'Target Completion Date must be on or after the Planned Start Date.' })
        return
      }
      if (routingLoading) {
        setSaveMsg({ type: 'error', text: 'The component routing is still loading. Try again in a moment.' })
        return
      }
      if (!resolvedRouting || routingOps.length === 0) {
        setSaveMsg({
          type: 'error',
          text: `${routingError ?? 'No applicable routing could be resolved for the selected component.'} Release is blocked until it is corrected.`,
        })
        return
      }
    }
    // Raw Materials: early feedback with the same rules the server enforces. Rows whose Item is not
    // in the loaded list (e.g. later made inactive) fall back to their saved identity; the server
    // re-checks the Item type against Inventory.
    const materialCheck = validateMaterialRows(
      toPayloadRows(materialRows),
      id => {
        const found = items.find(i => i.id === id)
        if (found) return { item_code: found.item_code, item_name: found.item_name, uom_abbr: found.uom_abbr, uom_name: found.uom_name, item_type_name: found.item_type_name }
        const row = materialRows.find(r => r.inventory_item_id === id)
        return row ? { item_code: row.item_code ?? '', item_name: row.item_name ?? '', uom_abbr: row.uom, item_type_name: 'Raw Material' } : undefined
      },
      woStatus === 'Released',
    )
    if (!materialCheck.ok) {
      setActiveTab('raw_materials')
      setSaveMsg({ type: 'error', text: materialCheck.error })
      return
    }
    saveInFlight.current = true
    setSaving(true)
    try {
      const body = {
        wo_date: woDate, status: woStatus, priority,
        wo_number_mode: woNumberMode,
        manual_wo_number: woNumberMode === 'manual' ? manualWoNumber.trim() : '',
        creation_reason: isDirectManual ? creationReason.trim() : '',
        source_type: sourceType, order_id: isDirectManual || sourceType==='Stock Order' ? null : (selectedOrderId || null),
        customer_shortage_need_id:sourceType==='Customer Shortage'?selectedSourceNeedId:null,
        stock_need_id:sourceType==='Stock Order'?selectedSourceNeedId:null,
        customer_order_no: customerOrderNo.trim(), customer_name: customerName.trim(), bom_line_no: bomLineNo.trim(),
        // Component details are resolved from Inventory on the server; only the Item identity is sent.
        inventory_item_id: selectedItemId || null,
        // Current Stock / Shortage Qty are resolved from Inventory on the server; only the entered quantity is sent.
        required_qty: requiredQty,
        work_order_qty: workOrderQty,
        // Routing, operations and Estimated Hours are resolved and frozen on the server.
        // Only the chosen revision is sent; it is validated against the component's Active revisions.
        routing_id: !frozenRouting && resolvedRouting ? resolvedRouting.id : null,
        planning_owner_id: planningOwnerId || null,
        production_owner_id: productionOwnerId || null,
        planned_start_date: plannedStartDate || null,
        target_completion_date: targetCompletionDate || null,
        // Only Item identity and Planned Qty are sent; names and UOM are resolved from Inventory.
        raw_materials: toPayloadRows(materialRows),
      }
      const url =
        effectiveMode === 'create' ? '/api/work-orders'
        : effectiveMode === 'edit' ? `/api/work-orders/${woId}`
        : `/api/work-orders/${woId}/amend`
      const payload = isAmend
        ? { ...body, reason: amendReason.trim(), removed_file_ids: amendRemovedIds, added_files: amendAdded.map(f => ({ id: f.id, name: f.name })) }
        : body
      const res = await fetch(url, {
        method: effectiveMode === 'edit' ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)

      if (effectiveMode !== 'create') {
        await mutateWo()
        globalMutate(`/api/work-orders/${woId}/history`)
        if (isAmend) {
          setSaveMsg({ type: 'success', text: `Amendment ${json.amendment_no} saved.` })
          setMode('view')
          router.replace(`/dashboard/work-orders/${woId}`)
        } else if (woStatus === 'Released') {
          setSaveMsg({ type: 'success', text: `Work Order ${json.wo_number} released.` })
          setMode('view')
          router.replace(`/dashboard/work-orders/${woId}`)
        } else {
          setSaveMsg({ type: 'success', text: `Draft ${json.wo_number} saved.` })
        }
        return
      }
      setSavedWo({ id: json.workOrder.id, wo_number: json.wo_number, status: json.workOrder.status ?? woStatus })

      // Files chosen before saving are attached now that the work order exists.
      const failures: FailedUpload[] = []
      for (const file of pendingFiles) {
        try {
          await uploadWoAttachment(json.workOrder.id, file, true)
        } catch (e: any) {
          failures.push({ file, error: e?.message ?? `"${file.name}" could not be uploaded.` })
        }
      }
      setPendingFiles([])
      setFailedUploads(failures)

      if (failures.length > 0) {
        setActiveTab('attachments')
        setSaveMsg({
          type: 'error',
          text: `Work Order ${json.wo_number} was created, but ${failures.length} attachment(s) could not be uploaded. Retry them from the Attachments tab.`,
        })
        return
      }
      setSaveMsg({ type: 'success', text: `Work Order ${json.wo_number} created successfully.` })
      if (woStatus === 'Released') {
        router.push('/dashboard/work-orders')
        return
      }
    } catch (e: any) {
      setSaveMsg({ type: 'error', text: e.message ?? 'Failed to create work order.' })
    } finally {
      saveInFlight.current = false
      setSaving(false)
    }
  }

  // ── Saved-mode helpers ────────────────────────────────────────────────────
  const savedBtn = 'flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors disabled:opacity-60'
  const savedOutline = `${savedBtn} border border-gray-300 text-gray-700 bg-white hover:bg-gray-50`
  const profileName = (id?: string | null) => (id ? profiles.find(p => p.id === id)?.name ?? '—' : '—')
  const panelWo: SavedWorkOrderRef | null =
    isSaved && loadedWo ? { id: loadedWo.id, wo_number: loadedWo.wo_number, status: loadedWo.status } : savedWo
  const amendState: AmendAttachmentState | undefined = isAmend
    ? { removedIds: amendRemovedIds, onRemovedChange: setAmendRemovedIds, added: amendAdded, onAddedChange: setAmendAdded }
    : undefined

  const woStatusNorm = String(loadedWo?.status ?? '').trim().toLowerCase()
  const isReleasedStatus = woStatusNorm === 'released'
  const showLifecycleActions = woStatusNorm === 'released' || woStatusNorm === 'on hold'
  const lifecycleBlockedNotes: string[] =
    meta?.isCurrent && showLifecycleActions
      ? [
          !caps?.canAmend ? caps?.amendBlockedReason : null,
          isReleasedStatus && !caps?.canCancel ? caps?.cancelBlockedReason : null,
        ].filter((n): n is string => !!n)
      : []

  function renderSavedActions(variant: 'top' | 'bottom') {
    const iconSize = variant === 'top' ? 13 : 12
    if (effectiveMode === 'edit') {
      return (
        <>
          <button onClick={cancelEditing} disabled={saving} className={savedOutline}>
            <XCircle size={iconSize} /> Cancel
          </button>
          <button onClick={() => handleSave('Draft')} disabled={saving} className={savedOutline}>
            <Save size={iconSize} /> Save Draft
          </button>
          <button
            onClick={() => handleSave('Released')}
            disabled={saving}
            className={`${savedBtn} font-semibold text-white ${variant === 'top' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-green-600 hover:bg-green-700'}`}
          >
            {saving ? <Loader2 size={iconSize} className="animate-spin" /> : <Play size={iconSize} />} Release WO
          </button>
        </>
      )
    }
    if (effectiveMode === 'amend') {
      return (
        <>
          <button onClick={cancelEditing} disabled={saving} className={savedOutline}>
            <XCircle size={iconSize} /> Cancel Amendment
          </button>
          <button
            onClick={() => handleSave('Released')}
            disabled={saving}
            className={`${savedBtn} font-semibold text-white bg-blue-600 hover:bg-blue-700`}
          >
            {saving ? <Loader2 size={iconSize} className="animate-spin" /> : <Save size={iconSize} />} Save Amendment
          </button>
        </>
      )
    }
    return (
      <>
        <Link href="/dashboard/work-orders" className={savedOutline}>
          <ArrowLeft size={iconSize} /> Back to list
        </Link>
        {loadedWo && (
          <button onClick={handleDownloadPdf} disabled={downloading} className={savedOutline}>
            {downloading ? <Loader2 size={iconSize} className="animate-spin" /> : <Download size={iconSize} />} Download PDF
          </button>
        )}
        {meta?.isCurrent && caps?.canEdit && (
          <button onClick={() => { setSaveMsg(null); setMode('edit') }} className={savedOutline}>
            <Pencil size={iconSize} /> Edit Draft
          </button>
        )}
        {meta?.isCurrent && (caps?.canAmend || showLifecycleActions) && (
          <button
            onClick={() => { setSaveMsg(null); setMode('amend') }}
            disabled={!caps?.canAmend}
            title={caps?.canAmend ? undefined : caps?.amendBlockedReason ?? 'Amendment is not available.'}
            className={`${savedOutline} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <FileEdit size={iconSize} /> Amend
          </button>
        )}
        {meta?.isCurrent && caps?.canHold && (
          <button onClick={() => { setActionReason(''); setActionDialog('hold') }} className={savedOutline}>
            <PauseCircle size={iconSize} /> Hold WO
          </button>
        )}
        {meta?.isCurrent && caps?.canResume && (
          <button onClick={() => setActionDialog('resume')} className={savedOutline}>
            <PlayCircle size={iconSize} /> Resume WO
          </button>
        )}
        {meta?.isCurrent && (caps?.canCancel || isReleasedStatus) && (
          <button
            onClick={() => { setActionReason(''); setActionDialog('cancel') }}
            disabled={!caps?.canCancel}
            title={caps?.canCancel ? undefined : caps?.cancelBlockedReason ?? 'Cancel WO is not available.'}
            className={`${savedBtn} border border-red-300 text-red-600 bg-white hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Ban size={iconSize} /> Cancel WO
          </button>
        )}
      </>
    )
  }

  // ── Render ────────────────────────────────────────────────────────────────
  if (isSaved && !woData) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50 text-xs text-gray-500 gap-2">
        <Loader2 size={14} className="animate-spin" /> Loading work order…
      </div>
    )
  }
  if (loadFailed) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 gap-3 text-xs">
        <p role="alert" className="text-red-600">{woData?.error ?? 'This work order could not be loaded.'}</p>
        <Link href="/dashboard/work-orders" className={savedOutline}><ArrowLeft size={12} /> Back to list</Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">
      {/* ── Top Header ────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-3 sticky top-0 z-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-base font-bold text-gray-900">
              {isSaved && loadedWo ? `Work Order ${loadedWo.wo_number}` : 'Work Order'}
              {isSaved && loadedWo && (
                <span className="ml-2 align-middle px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[11px] font-medium">{loadedWo.status}{loadedWo.short_closed === true ? ' - Short Closed' : ''}</span>
              )}
              {isSaved && meta && Number(meta.viewedAmendmentNo) > 0 && (
                <span className="ml-1.5 align-middle text-[11px] font-medium text-gray-500">Amendment {meta.viewedAmendmentNo}</span>
              )}
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {!isSaved
                ? 'Create and manage in-house manufacturing work orders.'
                : effectiveMode === 'edit' ? 'Editing Draft.'
                : effectiveMode === 'amend' ? 'Amending a work order. Saving creates a new amendment and keeps the previous version.'
                : 'Read-only view.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {isSaved ? renderSavedActions('top') : (
              <>
                <button
                  onClick={() => handleSave('Draft')}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-xs text-gray-700 bg-white hover:bg-gray-50 transition-colors font-medium disabled:opacity-60"
                >
                  <Save size={13} />
                  Save Draft
                </button>
                <button
                  onClick={() => handleSave('Released')}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-60"
                >
                  {saving ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                  Release WO
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Version / amendment banners ───────────────────────────────────── */}
      {isSaved && meta && (meta.versions?.length ?? 0) > 1 && (
        <div className="mx-4 mt-3 flex items-center gap-3 text-xs rounded-lg px-4 py-2 border bg-white border-gray-200">
          <label htmlFor="wo-version" className="font-medium text-gray-700">Version</label>
          <select
            id="wo-version"
            value={meta.viewedAmendmentNo}
            onChange={e => {
              const n = Number(e.target.value)
              const current = meta.versions[meta.versions.length - 1].amendment_no
              router.push(n === current ? `/dashboard/work-orders/${woId}` : `/dashboard/work-orders/${woId}?version=${n}`)
            }}
            className="border border-gray-200 rounded px-2 py-1 text-xs bg-white"
          >
            {meta.versions.map((v: any) => (
              <option key={v.amendment_no} value={v.amendment_no}>
                {Number(v.amendment_no) === 0 ? 'Original' : `Amendment ${v.amendment_no}`}{v.superseded_at ? ' (superseded)' : ' (current)'}
              </option>
            ))}
          </select>
          {!meta.isCurrent && (
            <span className="text-amber-700">You are viewing a superseded version. It is read-only.</span>
          )}
        </div>
      )}
      {isSaved && effectiveMode === 'view' && lifecycleBlockedNotes.length > 0 && (
        <div role="note" className="mx-4 mt-3 rounded-lg px-4 py-2 border bg-amber-50 border-amber-200 text-xs text-amber-900">
          {Array.from(new Set(lifecycleBlockedNotes)).map(n => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      {isAmend && (
        <div className="mx-4 mt-3 rounded-lg px-4 py-3 border bg-amber-50 border-amber-200">
          <label htmlFor="wo-amend-reason" className="block text-xs font-semibold text-amber-900 mb-1">
            Reason for Amendment <span className="text-red-500">*</span>
          </label>
          <textarea
            id="wo-amend-reason"
            value={amendReason}
            onChange={e => setAmendReason(e.target.value)}
            rows={2}
            placeholder="Why is this work order being amended?"
            className="w-full border border-amber-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-amber-400"
          />
          <p className="text-[11px] text-amber-800 mt-1">
            The work order number, date and source stay fixed. The previous version is kept and can be viewed from the Version selector.
          </p>
        </div>
      )}

      {/* ── Hold / Resume / Cancel dialog ─────────────────────────────────── */}
      {actionDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm bg-white rounded-lg p-4 shadow-lg">
            <h2 className="text-sm font-semibold text-gray-900 mb-2">
              {actionDialog === 'hold' ? 'Hold Work Order' : actionDialog === 'resume' ? 'Resume Work Order' : 'Cancel Work Order'}
            </h2>
            {actionDialog === 'resume' ? (
              <p className="text-xs text-gray-600 mb-3">Resume this work order and return it to its previous status?</p>
            ) : (
              <>
                <label htmlFor="wo-action-reason" className="block text-xs font-medium text-gray-700 mb-1">
                  {actionDialog === 'hold' ? 'Reason for Hold' : 'Reason for Cancellation'} <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="wo-action-reason"
                  value={actionReason}
                  onChange={e => setActionReason(e.target.value)}
                  rows={3}
                  className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 mb-3"
                />
              </>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setActionDialog(null)} disabled={actionBusy} className={savedOutline}>Close</button>
              <button
                onClick={() => runAction(actionDialog)}
                disabled={actionBusy}
                className={`${savedBtn} font-semibold text-white ${actionDialog === 'cancel' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}
              >
                {actionBusy && <Loader2 size={12} className="animate-spin" />}
                {actionDialog === 'hold' ? 'Hold WO' : actionDialog === 'resume' ? 'Resume WO' : 'Cancel WO'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Status banner ─────────────────────────────────────────────────── */}
      {saveMsg && (
        <div className={`mx-4 mt-3 flex items-center gap-2 text-xs rounded-lg px-4 py-2 border ${saveMsg.type === 'success'
            ? 'bg-green-50 text-green-700 border-green-200'
            : 'bg-red-50 text-red-700 border-red-200'
          }`}>
          {saveMsg.type === 'success' ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
          {saveMsg.text}
        </div>
      )}

      <div className="flex-1 flex gap-4 p-4">
        {/* ── Left / Main column ────────────────────────────���───────────── */}
        <div className="flex-1 flex flex-col gap-3 min-w-0">

          {/* Sections 1–6 are locked as a group while a saved work order is only being viewed */}
          <fieldset disabled={readOnly} className="contents">

          {/* Sections 1 + 2 */}
          <div className="grid grid-cols-2 gap-3">

            {/* 1. Work Order Information */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader num={1} title="Work Order Information" />
              <div className="grid grid-cols-4 gap-3">
                {!isSaved && (
                <div>
                  <FieldLabel>Numbering</FieldLabel>
                  <Select
                    value={woNumberMode}
                    onChange={e => setWoNumberMode(e.target.value as WoNumberMode)}
                  >
                    <option value="automatic">Automatic</option>
                    <option value="manual">Manual</option>
                  </Select>
                </div>
                )}
                <div className={isSaved ? 'col-span-4' : 'col-span-3'}>
                  <FieldLabel required={!isSaved && woNumberMode === 'manual'}>Work Order No.</FieldLabel>
                  {isSaved ? (
                    <ReadonlyField value={loadedWo?.wo_number ?? '—'} />
                  ) : woNumberMode === 'manual' ? (
                    <>
                      <Input
                        value={manualWoNumber}
                        maxLength={WO_NUMBER_MAX_LENGTH}
                        onChange={e => setManualWoNumber(e.target.value)}
                        placeholder="Enter Work Order No."
                        className={woNumberClash ? 'border-red-400 focus:ring-red-400' : ''}
                      />
                      {woNumberClash && (
                        <p className="mt-1 text-[11px] text-red-600">
                          This Work Order No. already belongs to another work order.
                        </p>
                      )}
                    </>
                  ) : (
                    <ReadonlyField value="Auto-generated on save" className="text-gray-400 italic" />
                  )}
                </div>
                <div>
                  <FieldLabel>WO Date</FieldLabel>
                  <div className="relative">
                    <Input
                      type="date"
                      value={woDate}
                      max={todayStr}
                      onChange={e => setWoDate(e.target.value)}
                      disabled={isAmend}
                      className="pr-2"
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel>Status</FieldLabel>
                  <ReadonlyField
                    value={isSaved
                      ? `${loadedWo?.status ?? '—'}${loadedWo?.short_closed === true ? ' - Short Closed' : ''}`
                      : 'Draft'}
                  />
                </div>
                <div>
                  <FieldLabel>Priority</FieldLabel>
                  <Select value={priority} onChange={e => setPriority(e.target.value)}>
                    {PRIORITY_OPTIONS.map(p => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>

            {/* 2. Source Information */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader num={2} title="Source Information" />
              <div className="grid grid-cols-4 gap-3">
                <div className={isDirectManual ? 'col-span-4' : ''}>
                  <FieldLabel>Source Type</FieldLabel>
                  <Select value={sourceType} disabled={isAmend} onChange={e => handleSourceTypeChange(e.target.value)}>
                    {SOURCE_TYPES.map(s => <option key={s}>{s}</option>)}
                  </Select>
                </div>
                {isDirectManual && (
                  <div className="col-span-4">
                    <FieldLabel>Reason for Creating Work Order</FieldLabel>
                    <textarea
                      value={creationReason}
                      onChange={e => setCreationReason(e.target.value)}
                      disabled={isAmend}
                      rows={3}
                      placeholder="Required to release. May be left blank for a draft."
                      className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                    />
                  </div>
                )}
                {sourceType !== 'Stock Order' && (<>
                <div>
                  <FieldLabel>Customer Order No.</FieldLabel>
                  {sourceType === 'Customer Shortage' ? (
                    <Select
                      value={selectedOrderId}
                      disabled={isAmend}
                      onChange={e => { orderTouched.current = true; setSelectedOrderId(e.target.value);selectSourceNeed('') }}
                    >
                      <option value="">— Select Order —</option>
                      {orders.map(o => (
                        <option key={o.id} value={o.id}>{o.order_number + " " + o.customer_name}</option>
                      ))}
                    </Select>
                  ) : (
                    <Input value={customerOrderNo} onChange={e => setCustomerOrderNo(e.target.value)} disabled={isAmend} placeholder="Order No." />
                  )}
                </div>
                <div>
                  <FieldLabel>Customer Name</FieldLabel>
                  {isDirectManual ? (
                    <Input
                      value={customerName}
                      onChange={e => setCustomerName(e.target.value)}
                      disabled={isAmend}
                      placeholder="Customer Name"
                    />
                  ) : (
                    <ReadonlyField value={customerName || '—'} className={customerName ? '' : 'text-gray-400'} />
                  )}
                </div>
                <div>
                  <FieldLabel>BOM Line No.</FieldLabel>
                  {isSourceLinked?<ReadonlyField value={bomLineNo||'Select a need'}/>:<Input value={bomLineNo} onChange={e => setBomLineNo(e.target.value)} placeholder="Optional reference"/>}
                </div>
                </>)}
                {isSourceLinked&&<div className="col-span-4 rounded-lg border border-blue-200 p-3 text-xs space-y-2">
                  <FieldLabel>{sourceType==='Stock Order'?'Confirmed Stock Need No.':'Planning-confirmed Customer Shortage'}</FieldLabel>
                  {readOnly && sourceType === 'Stock Order' ? (
                    <ReadonlyField value={loadedWo?.saved_stock_need_no || '—'} />
                  ) : <Select value={selectedSourceNeedId} disabled={isAmend||readOnly} onChange={e=>selectSourceNeed(e.target.value)}>
                   <option value="">— Explicitly select saved need —</option>
                   {sourceNeeds.map((n:any)=><option value={n.id} key={n.id}>{n.stock_need_no||`OC line ${n.line_no} · BOM ${n.bom_line_no}`} · {n.item_code} — {n.item_name} · {n.qty_to_order} {n.uom}</option>)}
                   {selectedSourceNeedId && !sourceNeeds.some((n:any)=>n.id===selectedSourceNeedId)&&<option value={selectedSourceNeedId}>Saved source (currently unavailable; release will reject if stale)</option>}
                  </Select>}
                  {!readOnly && (sourceNeedsError?<p className="text-red-700">Saved source needs could not be loaded. Do not release.</p>:<p>Selection only sets the component and its full read-only WO Qty. Draft does not claim supply or issue stock.</p>)}
                </div>}
              </div>
            </div>
          </div>

          {/* Sections 3 + 4 */}
          <div className="grid grid-cols-2 gap-3">

            {/* 3. Component Information */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader num={3} title="Component Information" />

              {/* Component picker — popup: production group, then search eligible Items */}
              <div className="mb-3">
                <FieldLabel>{isSourceLinked?'Source-linked Component (read-only)':'Select Component'}</FieldLabel>
                {isSourceLinked ? (
                  <ReadonlyField value={selectedItemId && componentCode ? `${componentCode} — ${componentName}` : 'Select a saved source need above'} />
                ) : (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="w-full flex items-center justify-between gap-2 border border-gray-200 rounded px-2.5 py-1.5 text-xs text-left bg-white hover:bg-gray-50 focus:outline-none focus:ring-1 focus:ring-blue-400"
                >
                  <span className={selectedItemId ? 'text-gray-800' : 'text-gray-400'}>
                    {selectedItemId && componentCode
                      ? `${componentCode} — ${componentName}`
                      : 'Select Component (Production — In-House / Outsourced)'}
                  </span>
                  <Search size={12} className="text-gray-400 flex-shrink-0" />
                </button>
                )}
              </div>

              {/* Read-only master details, always sourced from the Inventory Item */}
              <div className="grid grid-cols-4 gap-2 mb-2">
                <div>
                  <FieldLabel>Component Code</FieldLabel>
                  <Input value={componentCode} readOnly disabled placeholder="—" />
                </div>
                <div className="col-span-2">
                  <FieldLabel>Component Name</FieldLabel>
                  <Input value={componentName} readOnly disabled placeholder="—" />
                </div>
                <div>
                  <FieldLabel>Category</FieldLabel>
                  <Input value={componentCategory} readOnly disabled placeholder="—" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>UOM</FieldLabel>
                  <Input value={selectedItemId ? uom : ''} readOnly disabled placeholder="—" />
                </div>
                <div>
                  <FieldLabel>QC Required</FieldLabel>
                  <Input value={selectedItemId ? qcRequired : ''} readOnly disabled placeholder="—" />
                </div>
              </div>

              <WorkOrderComponentPicker
                open={pickerOpen}
                items={items}
                loading={!itemsData}
                onClose={() => setPickerOpen(false)}
                onSelect={id => { setSelectedItemId(id); setPickerOpen(false) }}
              />
            </div>

            {/* 4. Quantity Information */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader num={4} title="Quantity Information" />
              <div className="grid grid-cols-4 gap-3 mb-3">
                {/* Required Qty input hidden per requirements — requiredQty state retained for save payload */}
                <div>
                  <FieldLabel>Available Stock</FieldLabel>
                  <div className="text-lg font-bold text-green-600 mt-1" aria-readonly="true">
                    {selectedItemId && inventoryAvailable !== undefined ? (
                      inventoryAvailable === null ? (
                        <span className="text-sm font-medium text-gray-400" title="Unavailable">Unavailable</span>
                      ) : (
                        <>
                          {inventoryAvailable} <span className="text-sm font-medium text-gray-400">{uom}</span>
                        </>
                      )
                    ) : '—'}
                  </div>
                </div>
                <div>
                  <FieldLabel>Current Stock</FieldLabel>
                  <div className="text-lg font-bold text-green-600 mt-1" aria-readonly="true">
                    {selectedItemId ? (
                      <>
                        {availableQty} <span className="text-sm font-medium text-gray-400">{uom}</span>
                      </>
                    ) : '—'}
                  </div>
                </div>
                {(!isSourceLinked)&&<div>
                  <FieldLabel>Shortage Qty</FieldLabel>
                  <div
                    className={`text-lg font-bold mt-1 ${shortageQty !== null && shortageQty > 0 ? 'text-red-600' : shortageQty === null ? 'text-gray-400' : 'text-green-600'}`}
                    aria-readonly="true"
                  >
                    {shortageQty === null ? '—' : (
                      <>
                        {shortageQty} <span className="text-sm font-medium text-gray-400">{uom}</span>
                      </>
                    )}
                  </div>
                </div>}
                <div>
                  <FieldLabel required>Work Order Qty</FieldLabel>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number" min={0} step="0.001" inputMode="decimal"
                      value={workOrderQtyText}
                      placeholder="Enter quantity"
                      onChange={e => setWorkOrderQtyText(e.target.value)}
                      readOnly={isSourceLinked}
                      className="w-full border border-gray-200 rounded px-2 py-1 text-sm font-semibold text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400"
                    />
                    {selectedItemId && <span className="text-sm font-medium text-gray-400">{uom}</span>}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-gray-400">
                Available Stock (Current Stock minus Reserved Stock) is read from Inventory for information only; it is not reserved for this Work Order.
              </p>
            </div>
          </div>

          {/* Sections 5 + 6 */}
          <div className="grid grid-cols-2 gap-3">

            {/* 5. Routing Information */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <SectionHeader num={5} title="Routing Information" />
                <a
                  href={viewRoutingHref ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-disabled={!viewRoutingHref}
                  className={`flex items-center gap-1 px-2.5 py-1 border border-blue-600 text-blue-600 rounded text-xs font-medium hover:bg-blue-50 transition-colors -mt-3 ${viewRoutingHref ? '' : 'opacity-40 pointer-events-none'}`}
                >
                  <Eye size={11} />
                  View Routing
                </a>
              </div>
              {!selectedItemId ? (
                <p className="text-[11px] text-gray-500 mb-2">Select a component to load its routing automatically.</p>
              ) : routingLoading ? (
                <p className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-2">
                  <Loader2 size={11} className="animate-spin" /> Loading routing…
                </p>
              ) : routingError ? (
                <p role="alert" className="flex items-start gap-1.5 text-[11px] text-red-600 mb-2">
                  <AlertCircle size={12} className="mt-px shrink-0" /> {routingError}
                </p>
              ) : null}
              {routingCandidates.length > 1 && resolvedRouting && (
                <div className="mb-2">
                  <FieldLabel>Routing Revision to use</FieldLabel>
                  <select
                    value={resolvedRouting.id}
                    onChange={e => setRoutingPick({ itemId: selectedItemId, routingId: e.target.value })}
                    className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs bg-white"
                  >
                    {routingCandidates.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.routing_code}{r.revision ? ` — Rev ${r.revision}` : ''}
                        {r.effective_from ? ` (from ${r.effective_from}${r.effective_to ? ` to ${r.effective_to}` : ''})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {routingWarning && (
                <p role="note" className="flex items-start gap-1.5 text-[11px] text-amber-700 mb-2">
                  <AlertCircle size={12} className="mt-px shrink-0" /> {routingWarning}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2 mb-2">
                <div>
                  <FieldLabel>Routing Code</FieldLabel>
                  <ReadonlyField value={routingCode || '—'} />
                </div>
                <div className="col-span-2">
                  <FieldLabel>Routing Name</FieldLabel>
                  <ReadonlyField value={routingName || '—'} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <FieldLabel>Revision</FieldLabel>
                  <ReadonlyField value={routingRevision || '—'} />
                </div>
                <div>
                  <FieldLabel>Total Operations</FieldLabel>
                  <ReadonlyField value={totalOps.toString()} />
                </div>
                <div>
                  <FieldLabel>Estimated Hours</FieldLabel>
                  <ReadonlyField value={estimatedHoursText} />
                </div>
              </div>
              <p className="text-[11px] text-gray-500 mt-2">Includes one setup per operation.</p>
            </div>

            {/* 6. Planning Details */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader num={6} title="Planning Details" />
              <div className="grid grid-cols-2 gap-3 mb-2">
                <div>
                  <FieldLabel>Planning Owner (Optional)</FieldLabel>
                  <Select value={planningOwnerId} onChange={e => setPlanningOwnerId(e.target.value)}>
                    <option value="">— Select User —</option>
                    {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </div>
                <div>
                  <FieldLabel required>Production Owner</FieldLabel>
                  <Select value={productionOwnerId} onChange={e => setProductionOwnerId(e.target.value)}>
                    <option value="">— Select User —</option>
                    {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                  <p className="text-[11px] text-gray-400 mt-0.5">Responsible for following up this Work Order. Required to release.</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel required>Planned Start Date</FieldLabel>
                  <Input
                    type="date"
                    value={plannedStartDate}
                    onChange={e => setPlannedStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>Target Completion Date</FieldLabel>
                  <Input
                    type="date"
                    value={targetCompletionDate}
                    onChange={e => setTargetCompletionDate(e.target.value)}
                  />
                </div>
              </div>
              <p className="text-[11px] text-gray-400 mt-2">
                Planning dates are manual commitments, not actual start or completion. Both are required to release; the target may equal the start date.
              </p>
            </div>
          </div>

          </fieldset>

          {/* Sections 7–10 */}
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="flex border-b border-gray-200 overflow-x-auto">
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-colors border-b-2 -mb-px ${activeTab === tab.key
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                >
                  {tab.num}. {tab.label}
                </button>
              ))}
            </div>

            <div className="p-4">
              {activeTab === 'routing' && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold text-gray-700">
                      {routingOps.length} operation(s) &middot; {estimatedHours === null ? '— estimated hrs' : `${estimatedHours.toFixed(2)} estimated hrs`}
                      <span className="ml-2 font-normal text-gray-500">Includes one setup per operation.</span>
                    </span>
                  </div>
                  {routingOps.length === 0 ? (
                    <div className="text-xs text-gray-400 py-8 text-center border border-dashed border-gray-200 rounded-lg">
                      {!selectedItemId
                        ? 'Select a component to load its routing operations.'
                        : routingLoading
                          ? 'Loading routing operations…'
                          : routingError ?? 'No routing operations are available for the selected component. Operations load automatically from the selected component\u2019s routing.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-gray-50 border-b border-gray-200">
                            {[
                              { label: 'Seq' },
                              { label: 'Operation Code' },
                              { label: 'Operation Name' },
                              { label: 'Work Centre' },
                              { label: 'Std Time (Min)', help: 'Minutes per piece for this operation (not the total for the Work Order or batch).' },
                              { label: 'Setup Time (Min)', help: 'Minutes per setup for the batch, not per piece. One setup per operation.' },
                              { label: 'QC Required', help: 'Inspection applicability inherited from the component\u2019s Inventory Master. Not a QC result.' },
                              { label: 'Status' },
                            ].map(h => (
                              <th key={h.label} title={h.help} className="px-3 py-2 text-left text-[11px] font-semibold text-gray-600 whitespace-nowrap">
                                {h.label}
                                {h.help && <span className="block text-[10px] font-normal text-gray-400">{h.label === 'Std Time (Min)' ? 'per piece' : h.label === 'Setup Time (Min)' ? 'per setup' : 'from Item'}</span>}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {[...routingOps].sort((a, b) => a.seq - b.seq).map(op => (
                            <tr key={op._id} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="px-3 py-2 text-gray-700 font-medium">{op.seq}</td>
                              <td className="px-3 py-2 font-medium text-blue-600">{op.op_code}</td>
                              <td className="px-3 py-2 text-gray-800">{op.op_name}</td>
                              <td className="px-3 py-2 text-gray-700">{op.wc_code || '—'}</td>
                              <td className="px-3 py-2 text-gray-700">{parseFloat(op.std_time).toFixed(2)}</td>
                              <td className="px-3 py-2 text-gray-700">{op.setup_time}</td>
                              <td className="px-3 py-2 text-gray-700">{op.inspection ? 'Yes' : 'No'}</td>
                              <td className="px-3 py-2">
                                <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-[11px] font-medium">{op.status}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
              {activeTab === 'raw_materials' && (
                <>
                <WorkOrderRawMaterials
                  rows={materialRows}
                  onChange={setMaterialRows}
                  readOnly={readOnly}
                  items={items}
                  itemsState={materialItemsState}
                />
                {isSaved && woId && loadedWo && <WorkOrderAdditionalMaterial key={woId} workOrderId={woId} />}
                </>
              
              )}
  {activeTab === 'attachments' && (
  <WorkOrderAttachmentsPanel
  savedWo={panelWo}
  pending={pendingFiles}
  onPendingChange={setPendingFiles}
  failed={failedUploads}
  onFailedChange={setFailedUploads}
  readOnly={readOnly}
  amend={amendState}
  />
  )}
  {activeTab === 'history' && <WorkOrderHistoryPanel savedWo={panelWo} />}
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div className={`bg-white border border-gray-200 rounded-lg px-4 py-3 flex items-center ${isSaved ? 'justify-end gap-2 flex-wrap' : 'justify-between'}`}>
            {isSaved ? renderSavedActions('bottom') : (
              <>
                <button
                  onClick={() => handleSave('Draft')}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded text-xs text-gray-700 bg-white hover:bg-gray-50 transition-colors font-medium disabled:opacity-60"
                >
                  <Save size={12} />
                  Save Draft
                </button>
                <button
                  onClick={() => handleSave('Released')}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-green-600 text-white hover:bg-green-700 transition-colors disabled:opacity-60"
                >
                  {saving ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                  Release WO
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Off-screen sheet used only for Download PDF */}
      {isSaved && loadedWo && (
        <div
          ref={pdfRef}
          aria-hidden="true"
          className="fixed top-0 -left-[99999px] w-[794px] bg-white p-8 text-[11px] text-gray-900"
        >
          <div className="flex items-start justify-between border-b border-gray-300 pb-2 mb-3">
            <div>
              <div className="text-base font-bold">Work Order {loadedWo.wo_number}</div>
              <div>
                Status: {loadedWo.status}
                {Number(meta?.viewedAmendmentNo) > 0 ? ` · Amendment ${meta.viewedAmendmentNo}` : ''}
                {meta && !meta.isCurrent ? ' · Superseded version' : ''}
              </div>
            </div>
            {String(loadedWo.status).toLowerCase() === 'draft' && (
              <div className="text-sm font-bold text-red-600 border border-red-600 px-2 py-0.5">DRAFT — NOT RELEASED</div>
            )}
          </div>
          <table className="w-full border-collapse mb-3">
            <tbody>
              {[
                ['WO Date', String(loadedWo.wo_date ?? '').slice(0, 10) || '—', 'Priority', loadedWo.priority ?? '—'],
                ['Source Type', loadedWo.source_type ?? '—', 'Customer Order No.', loadedWo.customer_order_no ?? '—'],
                ['Customer', loadedWo.customer_name ?? '—', 'BOM Line No.', loadedWo.bom_line_no ?? '—'],
                ['Component', `${loadedWo.component_code ?? ''} ${loadedWo.component_name ?? ''}`.trim() || '—', 'UOM / QC', `${loadedWo.uom ?? '—'} / ${loadedWo.qc_required ?? '—'}`],
                ['Work Order Qty', loadedWo.work_order_qty != null ? String(loadedWo.work_order_qty) : '—', 'Shortage Qty', loadedWo.shortage_qty != null ? String(loadedWo.shortage_qty) : '—'],
                ['Routing', `${loadedWo.routing_code ?? '—'}${loadedWo.routing_revision ? ` (Rev ${loadedWo.routing_revision})` : ''}`, 'Estimated Hours', loadedWo.estimated_hours != null ? `${Number(loadedWo.estimated_hours).toFixed(2)} Hrs` : '—'],
                ['Planning Owner', profileName(loadedWo.planning_owner_id), 'Production Owner', profileName(loadedWo.production_owner_id)],
                ['Planned Start', String(loadedWo.planned_start_date ?? '').slice(0, 10) || '—', 'Target Completion', String(loadedWo.target_completion_date ?? '').slice(0, 10) || '—'],
              ].map(([a, b, c, d]) => (
                <tr key={a}>
                  <td className="border border-gray-300 px-2 py-1 font-semibold bg-gray-50 w-[18%]">{a}</td>
                  <td className="border border-gray-300 px-2 py-1 w-[32%]">{b}</td>
                  <td className="border border-gray-300 px-2 py-1 font-semibold bg-gray-50 w-[18%]">{c}</td>
                  <td className="border border-gray-300 px-2 py-1 w-[32%]">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="font-semibold mb-1">Routing Operations</div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-gray-50">
                {['Seq', 'Code', 'Operation', 'Work Centre', 'Std (Min)', 'Setup (Min)', 'QC'].map(h => (
                  <th key={h} className="border border-gray-300 px-2 py-1 text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...routingOps].sort((a, b) => a.seq - b.seq).map(op => (
                <tr key={op._id}>
                  <td className="border border-gray-300 px-2 py-1">{op.seq}</td>
                  <td className="border border-gray-300 px-2 py-1">{op.op_code}</td>
                  <td className="border border-gray-300 px-2 py-1">{op.op_name}</td>
                  <td className="border border-gray-300 px-2 py-1">{op.wc_code || '—'}</td>
                  <td className="border border-gray-300 px-2 py-1">{Number(op.std_time).toFixed(2)}</td>
                  <td className="border border-gray-300 px-2 py-1">{op.setup_time}</td>
                  <td className="border border-gray-300 px-2 py-1">{op.inspection ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
