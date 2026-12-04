'use client'

import React, { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  Printer, History,
  Plus, FileText, Trash2, Download, Upload, X, Loader2, Eye, RotateCw, Pencil,
} from 'lucide-react'
import { todayInIst } from '@/lib/work-order-header'
import { JobOrderReworkSection } from './JobOrderReworkSection'
import { JobOrderExecutionSummary } from './JobOrderExecutionSummary'
import { JobOrderWorkOrderPicker } from './JobOrderWorkOrderPicker'

// ─── Fetcher ──────────────────────────────────────────────────────────────────
const fetcher = (url: string) => fetch(url).then(r => r.json())

// ─── Tiny reusable pieces ─────────────────────────────────────────────────────
function SectionHeader({ number, title }: { number: number; title: string }) {
  return (
    <div className="text-blue-600 font-semibold text-xs uppercase tracking-wide mb-3">
      {number}. {title}
    </div>
  )
}
function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-xs text-gray-500 mb-1">{children}</div>
}
function Input({ value, onChange, type = 'text', placeholder = '', className = '', readOnly = false, min, max, disabled = false }: {
  value: string; onChange?: (v: string) => void; type?: string
  placeholder?: string; className?: string; readOnly?: boolean
  min?: string; max?: string; disabled?: boolean
}) {
  return (
    <input
      type={type}
      value={value}
      readOnly={readOnly}
      min={min}
      max={max}
      disabled={disabled}
      placeholder={placeholder}
      onChange={e => onChange?.(e.target.value)}
      className={`w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 ${readOnly ? 'bg-gray-50 cursor-default' : ''} ${className}`}
    />
  )
}
function Select({ value, onChange, options, placeholder = '', disabled = false }: {
  value: string; onChange: (v: string) => void
  options: { label: string; value: string; disabled?: boolean }[]; placeholder?: string; disabled?: boolean
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={e => onChange(e.target.value)}
      className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50"
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  )
}
function ConditionBadge({ condition }: { condition: string }) {
  const c = condition === 'Good' ? 'bg-green-100 text-green-700 border-green-200'
    : condition === 'Damaged'    ? 'bg-red-100 text-red-700 border-red-200'
    :                              'bg-orange-100 text-orange-700 border-orange-200'
  return <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${c}`}>{condition}</span>
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface MaterialRow {
  _key: string
  inventory_item_id: string
  material_code: string
  description: string
  heat_batch_no: string
  qty: number
  uom: string
  issue_date: string
  inherited?: boolean
  condition: string
  editing: boolean
}
interface AttachmentRow {
  id: string          // temp key or DB id
  name: string
  size: string
  filePath?: string
  signedUrl?: string
  downloadUrl?: string
  error?: string      // set when the upload failed; the file is not saved
  uploading?: boolean
  fileSize?: number
  mimeType?: string
  linked?: boolean    // true once a job_order_attachments row exists for this file
}

// ─── Main Component ───────────────────────────────────────────────────────────
export function JobOrderCreateScreen({ jobOrderId }: { jobOrderId?: string } = {}) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const printRef = useRef<HTMLDivElement>(null)
  const isEdit = Boolean(jobOrderId)
  const hydratedRef = useRef(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  // ── Remote data ──────────────────────────────────────────────────────────
  const { data: woData }    = useSWR('/api/work-orders', fetcher)
  const { data: ordersData }= useSWR('/api/orders', fetcher)
  const { data: itemsData } = useSWR('/api/inventory/items', fetcher)
  // After the first Draft save on the create screen we keep working on that same JO
  const [createdJoId, setCreatedJoId] = useState<string | null>(null)
  const activeJoId = jobOrderId ?? createdJoId
  const { data: joData, mutate: mutateJo } = useSWR(activeJoId ? `/api/job-orders/${activeJoId}` : null, fetcher)
  const { data: partiesData } = useSWR('/api/admin/supplier-vendors', fetcher)

  const workOrders: any[] = woData?.workOrders   ?? []
  const orders:     any[] = ordersData?.orders    ?? []
  const invItems:   any[] = itemsData?.items      ?? []
  const vendors:    any[] = (partiesData?.parties ?? []).filter(
    (p: any) => p.party_type === 'vendor' && p.status === 'active' && p.approval_status === 'approved',
  )

  // ── Section 1 ────────────────────────────────────────────────────────────
  const [joDate,    setJoDate]    = useState(todayInIst())
  const [status,    setStatus]    = useState('Draft')
  const [derivedStatus, setDerivedStatus] = useState<string | null>(null)
  const [priority,  setPriority]  = useState('Medium')
  const [sentDate,  setSentDate]  = useState('')
  const isDraft = status.trim().toLowerCase() === 'draft'
  // A saved JO opens read-only. Only a saved Draft in Edit mode (or the unsaved create form) can be typed into.
  const [editing,  setEditing]  = useState(false)
  const [hydrated, setHydrated] = useState(!isEdit)
  const [justSaved, setJustSaved] = useState(false)
  const fieldsEditable = isDraft && (!isEdit || editing)

  // ── Section 2 ────────────────────────────────────────────────────────────
  const [workOrderId,  setWorkOrderId]  = useState('')
  // Customer Order No., BOM Line No. and Source Type are owned by the parent Work Order (display only)
  const [customerOrderNo, setCustomerOrderNo] = useState('')
  const [bomLineNo,    setBomLineNo]    = useState('')
  const [sourceType,   setSourceType]   = useState('')
  // Real connection to the Work Order's own routing operation (set when entering from Work Order Operations)
  const [woOperationId, setWoOperationId] = useState('')

  // JO Date calendar bounds: from the linked Work Order's actual Release date up to today
  const { data: releaseDateData } = useSWR(
    workOrderId && isDraft ? `/api/job-orders/wo-release-date?work_order_id=${workOrderId}` : null,
    fetcher,
  )
  const historyEvents: any[] = joData?.history ?? []
  const noteEvents: any[] = joData?.notes ?? []
  const today = todayInIst()
  const joDateMin: string | undefined = workOrderId
    ? (releaseDateData?.releaseDate ?? (releaseDateData ? today : undefined))
    : today

  // derived from selected order / work order
  const selectedWO    = workOrders.find((w: any) => w.id === workOrderId)

  // when a Work Order is linked, pull Order / BOM Line / Source Type and
  // component details from it — these fields are then read-only in the UI
  function handleWorkOrderSelect(id: string) {
    setWorkOrderId(id)
    setWoOperationId('')
    setReplacementLineId(''); setReplacementChoiceIds([])
    setLaterQty({}); setLaterSourceJoId('')
    setOpCode(''); setOpName(''); setVendorWC(''); setOpDesc('')
    if (!id) { setCustomerOrderNo(''); setBomLineNo(''); setSourceType(''); return }
    const wo = workOrders.find((w: any) => w.id === id)
    if (!wo) return
    const woOrder = orders.find((o: any) => o.id === wo.order_id)
    setCustomerOrderNo(wo.customer_order_no ?? woOrder?.order_number ?? '')
    setBomLineNo(wo.bom_line_no ?? '')
    setSourceType(wo.source_type ?? '')
    setInvItemId(wo.inventory_item_id ?? '')
    setCompCode(wo.component_code ?? '')
    setCompName(wo.component_name ?? '')
    setCompCategory(wo.component_category ?? '')
    setUom(wo.uom ?? '')
    setDrawings([{ _key: crypto.randomUUID(), drawing_no: wo.drawing_no ?? '', revision_no: wo.revision_no ?? '' }])
    // JO Qty defaults to the linked WO's own quantity (component info box)
    const woQty = wo.work_order_qty ?? wo.required_qty
    if (woQty != null && woQty !== '') setJoQty(String(woQty))
  }

  // Direct replacement JO: chosen on the unsaved create form only; after the first save the link is fixed.
  const [replacementLineId, setReplacementLineId] = useState('')
  const [replacementChoiceIds, setReplacementChoiceIds] = useState<string[]>([])
  const isReplacementJo = Boolean(replacementLineId)
  const replacementPickable = Boolean(workOrderId) && fieldsEditable && !activeJoId
  const { data: needsData } = useSWR(
    replacementPickable ? `/api/job-orders/replacement-needs?work_order_id=${workOrderId}` : null,
    fetcher,
  )
  const replacementNeeds: any[] = needsData?.needs ?? []
  const replacementNeedOptions = replacementNeeds.map((n: any) => ({
    label: `${n.grn_number ?? 'GRN'} - ${n.component_code ?? ''} - ${n.non_reusable_qty} ${n.uom ?? ''}${n.existing_jo_id ? ` - Draft already exists (${n.existing_jo_number ?? 'JO'})` : ''}`,
    value: n.grn_line_item_id as string,
    disabled: Boolean(n.existing_jo_id),
  }))
  const savedReplacement: any = joData?.replacement ?? null

  // A replacement JO always uses the first routing operation and carries the non-reusable QC quantity.
  function handleReplacementSelect(lineId: string) {
    setReplacementLineId(lineId)
    setReplacementChoiceIds([])
    if (lineId) { setLaterQty({}); setLaterSourceJoId('') }
    const need = replacementNeeds.find((n: any) => n.grn_line_item_id === lineId)
    if (!lineId || !need) {
      const wo = workOrders.find((w: any) => w.id === workOrderId)
      const woQty = wo?.work_order_qty ?? wo?.required_qty
      if (woQty != null && woQty !== '') setJoQty(String(woQty))
      setWoOperationId(''); setOpCode(''); setOpName(''); setVendorWC(''); setOpDesc('')
      return
    }
    setJoQty(String(need.non_reusable_qty))
    const first = woRoutingOps[0]
    if (first) {
      setWoOperationId(first.id)
      setOpCode(first.operation_code ?? '')
      setOpName(first.operation_name ?? '')
      setVendorWC(first.work_center_code ?? '')
      setOpDesc(first.remarks ?? '')
    }
  }

  // ─��� Section 3 ─────────────���──────────────────��───────────────────────────
  const [invItemId,      setInvItemId]      = useState('')
  const [compCode,       setCompCode]       = useState('')
  const [compName,       setCompName]       = useState('')
  const [compCategory,   setCompCategory]   = useState('')
  const [uom,            setUom]            = useState('')
  // One or more Drawing No / Revision No pairs; at least one complete pair is needed to release
  const [drawings, setDrawings] = useState<{ _key: string; drawing_no: string; revision_no: string }[]>(
    () => [{ _key: crypto.randomUUID(), drawing_no: '', revision_no: '' }],
  )
  function updateDrawing(key: string, field: 'drawing_no' | 'revision_no', value: string) {
    setDrawings(rows => rows.map(r => (r._key === key ? { ...r, [field]: value } : r)))
  }
  function addDrawingRow() {
    setDrawings(rows => [...rows, { _key: crypto.randomUUID(), drawing_no: '', revision_no: '' }])
  }
  function removeDrawingRow(key: string) {
    setDrawings(rows => {
      const next = rows.filter(r => r._key !== key)
      return next.length > 0 ? next : [{ _key: crypto.randomUUID(), drawing_no: '', revision_no: '' }]
    })
  }
  const [joQty,          setJoQty]          = useState('')
  // First-operation JO (or no operation chosen yet) carries the full Work Order Qty and is read-only.
  // Later operations keep an editable quantity until the predecessor-output source is connected.
  const { data: woRoutingOpsData } = useSWR(
    workOrderId ? `/api/work-orders/routing-operations?work_order_id=${workOrderId}` : null,
    fetcher,
  )
  const woRoutingOps: any[] = woRoutingOpsData?.operations ?? []
  const isFirstOperationJo = Boolean(workOrderId) && (
    !woOperationId || woRoutingOps.length === 0 || woRoutingOps[0]?.id === woOperationId
  )

  // Later-operation JO: built from accepted partial returns of ONE immediately previous JO of this Work Order.
  // Choosing the Work Order alone creates nothing; the JO becomes a later JO only once a Qty to Send is entered.
  const [laterQty, setLaterQty] = useState<Record<string, string>>({})
  const [laterSourceJoId, setLaterSourceJoId] = useState('')
  const savedLaterOp: any = joData?.laterOp ?? null
  const laterPickable = Boolean(workOrderId) && fieldsEditable && !isReplacementJo && (!activeJoId || Boolean(savedLaterOp))
  const { data: laterSourcesData } = useSWR(
    laterPickable ? `/api/job-orders/later-op-sources?work_order_id=${workOrderId}&exclude_jo_id=${activeJoId ?? ''}` : null,
    fetcher,
  )
  const laterRows: any[] = laterSourcesData?.rows ?? []
  const laterGroups: { id: string; number: string }[] = Array.from(
    new Map(laterRows.map((r: any) => [r.source_jo_id, { id: r.source_jo_id as string, number: (r.source_jo_number ?? 'JO') as string }])).values(),
  )
  const activeLaterGroupId = laterSourceJoId || (laterGroups.length === 1 ? laterGroups[0].id : '')
  const visibleLaterRows = laterRows.filter((r: any) => r.source_jo_id === activeLaterGroupId)
  const laterSelected = visibleLaterRows
    .map((r: any) => ({ row: r, qty: Number(laterQty[r.grn_line_item_id]) || 0 }))
    .filter(s => s.qty > 0)
  const laterTotal = Math.round(laterSelected.reduce((sum, s) => sum + s.qty, 0) * 1000) / 1000
  const laterOverAvailable = laterSelected.some(s => s.qty > Number(s.row.available_qty) + 0.0005)
  const isLaterOpJo = laterSelected.length > 0 || Boolean(savedLaterOp)
  const laterNextOpId: string = laterSelected[0]?.row.next_operation_id ?? ''
  const selectedReturnsCount = laterSelected.length > 0 ? laterSelected.length : (savedLaterOp?.rows?.length ?? 0)

  function fillOperationFields(op: any) {
    setWoOperationId(op.id)
    setOpCode(op.operation_code ?? '')
    setOpName(op.operation_name ?? '')
    setVendorWC(op.work_center_code ?? '')
    setOpDesc(op.remarks ?? '')
  }

  // JO Qty is the total Qty to Send, never the full WO Qty; the operation is the immediately next saved WO operation.
  function applyLaterQty(next: Record<string, string>, groupId: string) {
    setLaterQty(next)
    const picked = laterRows.filter((r: any) => r.source_jo_id === groupId && Number(next[r.grn_line_item_id]) > 0)
    if (picked.length === 0) {
      const wo = workOrders.find((w: any) => w.id === workOrderId)
      const woQty = wo?.work_order_qty ?? wo?.required_qty
      if (woQty != null && woQty !== '') setJoQty(String(woQty))
      setWoOperationId(''); setOpCode(''); setOpName(''); setVendorWC(''); setOpDesc('')
      return
    }
    const total = picked.reduce((sum: number, r: any) => sum + Number(next[r.grn_line_item_id]), 0)
    setJoQty(String(Math.round(total * 1000) / 1000))
    const op = woRoutingOps.find((o: any) => o.id === picked[0].next_operation_id)
    if (op) fillOperationFields(op)
    else setWoOperationId(picked[0].next_operation_id)
  }
  function handleLaterQtyChange(lineId: string, value: string) {
    applyLaterQty({ ...laterQty, [lineId]: value }, activeLaterGroupId)
  }
  function handleLaterGroupSelect(groupId: string) {
    setLaterSourceJoId(groupId)
    applyLaterQty({}, groupId)
  }

  const joQtyLocked = !fieldsEditable || isFirstOperationJo || isReplacementJo || isLaterOpJo
  const [completedQty,   setCompletedQty]   = useState('0')
  const balanceQty = Math.max(0, Number(joQty) - Number(completedQty))

  function handleItemSelect(itemId: string) {
    const item = invItems.find((i: any) => i.id === itemId)
    setOpCode(''); setOpName(''); setVendorWC(''); setOpDesc('')
    if (!item) { setInvItemId(''); setCompCode(''); setCompName(''); setCompCategory(''); setUom(''); return }
    setInvItemId(item.id)
    setCompCode(item.item_code ?? '')
    setCompName(item.item_name ?? '')
    setCompCategory(item.item_type_name ?? item.category_name ?? '')
    setUom(item.uom_abbr ?? '')
  }

  // ── Section 4 ────────────────────────────────────────────────────────────
  const [opCode,     setOpCode]     = useState('')
  const [opName,     setOpName]     = useState('')
  const [vendorWC,   setVendorWC]   = useState('')
  const [opDesc,     setOpDesc]     = useState('')

  // The operation list is the linked Work Order's own operations in saved sequence. Operations already
  // linked to another JO stay visible but cannot be picked again for a normal JO.
  const { data: woOperationsData } = useSWR(
    workOrderId
      ? `/api/job-orders/wo-operations?work_order_id=${workOrderId}${activeJoId ? `&exclude_jo_id=${activeJoId}` : ''}`
      : null,
    fetcher,
  )
  const woOperations: any[] = woOperationsData?.operations ?? []
  const woOperationOptions = woOperations.map((op: any) => ({
    label: `${op.operation_code} — ${op.operation_name}${op.linked_jo_id ? ` — Already linked to JO ${op.linked_jo_number ?? ''}`.trimEnd() : ''}`,
    value: op.id,
    disabled: Boolean(op.linked_jo_id) && op.id !== woOperationId,
  }))

  // Picking an operation fills Operation Code / Name, Vendor Work Centre and Description from that
  // exact Work Order operation; these fields are read-only everywhere else.
  function handleOperationSelect(id: string) {
    setWoOperationId(id)
    if (!id) { setOpCode(''); setOpName(''); setVendorWC(''); setOpDesc(''); return }
    const op = woOperations.find((o: any) => o.id === id)
    if (!op) return
    setOpCode(op.operation_code ?? '')
    setOpName(op.operation_name ?? '')
    setVendorWC(op.work_center_code ?? '')
    setOpDesc(op.remarks ?? '')
  }
  const vendorWcMissing = Boolean(woOperationId) && !vendorWC.trim()

  // Fills the next operation once the Work Order routing has loaded after Qty to Send was entered
  useEffect(() => {
    if (!laterPickable || !laterNextOpId || opCode) return
    const op = woRoutingOps.find((o: any) => o.id === laterNextOpId)
    if (op) fillOperationFields(op)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laterPickable, laterNextOpId, woRoutingOps.length, opCode])

  // Entry from Work Order Operations → Create JO: ?work_order_id=…&operation_id=… carries the
  // already-selected Work Order and operation into this same form
  const [prefill, setPrefill] = useState<{ woId: string; opId: string } | null>(null)
  const prefillAppliedRef = useRef(false)
  useEffect(() => {
    if (isEdit || typeof window === 'undefined') return
    const qs = new URLSearchParams(window.location.search)
    const woId = qs.get('work_order_id')
    if (woId) setPrefill({ woId, opId: qs.get('operation_id') ?? '' })
  }, [isEdit])

  const { data: prefillOpsData } = useSWR(
    prefill ? `/api/work-orders/routing-operations?work_order_id=${prefill.woId}` : null,
    fetcher,
  )
  useEffect(() => {
    if (!prefill || prefillAppliedRef.current) return
    if (workOrders.length === 0 || !prefillOpsData) return
    if (!workOrders.some((w: any) => w.id === prefill.woId)) return
    prefillAppliedRef.current = true
    handleWorkOrderSelect(prefill.woId)
    const op = (prefillOpsData.operations ?? []).find((o: any) => o.id === prefill.opId)
    if (op) {
      setWoOperationId(op.id)
      setOpCode(op.operation_code ?? '')
      setOpName(op.operation_name ?? '')
      setVendorWC(op.work_center_code ?? '')
      setOpDesc(op.remarks ?? '')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, workOrders.length, prefillOpsData])

  // ── Section 5 ────────────────────────────────────────────────────────────
  const [selectedVendorId, setSelectedVendorId] = useState('')
  const [vendorCode,   setVendorCode]   = useState('')
  const [vendorName,   setVendorName]   = useState('')
  const [contactPerson,setContactPerson]= useState('')
  const [phone,        setPhone]        = useState('')
  const [vendorEmail,  setVendorEmail]  = useState('')

  function handleVendorSelect(id: string) {
    setSelectedVendorId(id)
    if (!id) {
      setVendorCode(''); setVendorName('')
      setContactPerson(''); setPhone(''); setVendorEmail('')
      return
    }
    const v = vendors.find((x: any) => x.id === id)
    if (!v) return
    setVendorCode(v.code ?? '')
    setVendorName(v.name ?? '')
    setContactPerson(v.contact_person ?? '')
    setPhone(v.phone ?? '')
    setVendorEmail(v.email ?? '')
  }

  // ── Section 6: Materials ──��────────────────���─────────────────��────────���──
  const [materials, setMaterials] = useState<MaterialRow[]>([])

  // A Draft linked to a Work Order shows the materials confirmed in the Stores issue (read-only) when it is
  // the first, normal Job Order for that operation. Later / rework JOs keep the manual material table.
  const materialSourceKey = isDraft && workOrderId
    ? (replacementLineId
        ? `/api/job-orders/wo-materials?work_order_id=${workOrderId}&replacement_grn_line_item_id=${replacementLineId}&exclude_jo_id=${activeJoId ?? ''}&chosen_line_ids=${replacementChoiceIds.join(',')}`
        : `/api/job-orders/wo-materials?work_order_id=${workOrderId}&operation_id=${woOperationId}&exclude_jo_id=${activeJoId ?? ''}`)
    : null
  const { data: materialSourceData } = useSWR(materialSourceKey, fetcher)
  const inheritedLive = Boolean(materialSourceData?.normal_first_jo) && Array.isArray(materialSourceData?.rows)
  const liveMaterialRows: MaterialRow[] = inheritedLive
    ? materialSourceData.rows.map((r: any) => ({
        _key: r.stores_issue_line_id ?? crypto.randomUUID(),
        inventory_item_id: r.inventory_item_id ?? '',
        material_code: r.material_code ?? '',
        description: r.description ?? '',
        heat_batch_no: r.heat_batch_no ?? '',
        qty: Number(r.qty) || 0,
        uom: r.uom ?? '',
        issue_date: r.issue_date ?? '',
        condition: 'Good',
        inherited: true,
        editing: false,
      }))
    : []
  const displayMaterials: MaterialRow[] = inheritedLive ? liveMaterialRows : materials
  const materialsReadOnly = inheritedLive || materials.some(m => m.inherited)
  const noStoresIssueYet = inheritedLive && liveMaterialRows.length === 0
  const vendorLocked = !fieldsEditable
  // Saved material rows can only be changed by a Draft in Edit mode (or on the unsaved create form)
  const materialsLocked = !fieldsEditable || materialsReadOnly

  function addMaterial() {
    setMaterials(prev => [...prev, {
      _key: crypto.randomUUID(), inventory_item_id: '', material_code: '',
      description: '', heat_batch_no: '', qty: 0, uom: '', issue_date: '',
      condition: 'Good', editing: true,
    }])
  }
  function updateMaterial(key: string, field: keyof MaterialRow, val: any) {
    setMaterials(prev => prev.map(m => m._key === key ? { ...m, [field]: val } : m))
  }
  function removeMaterial(key: string) {
    setMaterials(prev => prev.filter(m => m._key !== key))
  }
  function handleMaterialItemSelect(key: string, itemId: string) {
    const item = invItems.find((i: any) => i.id === itemId)
    setMaterials(prev => prev.map(m => m._key !== key ? m : {
      ...m,
      inventory_item_id: itemId,
      material_code:     item?.item_code ?? '',
      description:       item?.item_name ?? '',
      uom:               item?.uom_abbr  ?? '',
    }))
  }

  // ── Section 7: Attachments ───────────────────────────────────────────────
  const [attachments, setAttachments] = useState<AttachmentRow[]>([])

  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const failedFilesRef = useRef<Map<string, File>>(new Map())

  async function uploadOne(file: File, tempId: string) {
    try {
      const fd = new FormData()
      fd.append('file', file)
      // Once the job order exists (opened, or saved at least once) the upload endpoint links the
      // attachment to it immediately. Before that, handleSave links pending files after creation.
      if (activeJoId) fd.append('jobOrderId', activeJoId)
      const res = await fetch('/api/job-orders/upload', { method: 'POST', body: fd })
      let json: any = null
      try { json = await res.json() } catch { json = null }
      if (!res.ok || !json?.filePath) throw new Error(json?.error ?? `Upload failed (HTTP ${res.status}).`)
      const linkedNow = Boolean(activeJoId && json.attachmentId)
      failedFilesRef.current.delete(tempId)
      setAttachments(prev => prev.map(a => a.id === tempId
        ? {
            ...a,
            id: linkedNow ? json.attachmentId : a.id,
            uploading: false,
            error: undefined,
            filePath: json.filePath,
            signedUrl: json.signedUrl ?? undefined,
            downloadUrl: json.downloadUrl ?? undefined,
            fileSize: file.size,
            mimeType: file.type || undefined,
            linked: linkedNow,
          }
        : a))
    } catch (err: any) {
      failedFilesRef.current.set(tempId, file)
      setAttachments(prev => prev.map(a => a.id === tempId
        ? { ...a, uploading: false, error: err?.message ?? 'Upload failed.' }
        : a))
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0 || !fieldsEditable) return
    setAttachmentError(null)
    const entries = files.map(file => ({ file, tempId: crypto.randomUUID() }))
    setAttachments(prev => [
      ...prev,
      ...entries.map(({ file, tempId }) => ({ id: tempId, name: file.name, size: formatSize(file.size), uploading: true })),
    ])
    await Promise.all(entries.map(({ file, tempId }) => uploadOne(file, tempId)))
  }

  function retryUpload(id: string) {
    const file = failedFilesRef.current.get(id)
    if (!file || !fieldsEditable) return
    setAttachmentError(null)
    setAttachments(prev => prev.map(a => a.id === id ? { ...a, uploading: true, error: undefined } : a))
    void uploadOne(file, id)
  }

  async function removeAttachment(att: AttachmentRow) {
    if (!fieldsEditable) return
    setAttachmentError(null)
    // A saved attachment is unlinked from this JO on the server first; the stored file is retained.
    if (att.linked) {
      try {
        const res = await fetch(`/api/job-orders/attachments/${att.id}`, { method: 'DELETE' })
        let json: any = null
        try { json = await res.json() } catch { json = null }
        if (!res.ok) throw new Error(json?.error ?? `Could not remove the attachment (HTTP ${res.status}).`)
      } catch (err: any) {
        setAttachmentError(`${att.name} was not removed: ${err?.message ?? 'Could not remove the attachment.'}`)
        return
      }
    }
    failedFilesRef.current.delete(att.id)
    setAttachments(prev => prev.filter(a => a.id !== att.id))
  }
  function formatSize(bytes: number) {
    if (bytes > 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`
    return `${Math.round(bytes / 1000)} KB`
  }

  // ── Section 8 ────────────────────────────────────────────────────────────
  const [specialInstructions, setSpecialInstructions] = useState('')

  // ── Section 10 ───────────────────────────────────────────────────────────
  const [expectedReturnDate, setExpectedReturnDate] = useState('')

  // ── Section 11 ───────────────────────────────────────────────────────────
  const [ratePONo,          setRatePONo]          = useState('')
  const [transportTerms,    setTransportTerms]    = useState('To Pay')

  // ── Section 12 ────────────────────────────────────────────────────────�����──
  const [paymentTerms,       setPaymentTerms]       = useState('30 Days')
  // QC Required is never typed here: it is the source-linked value returned with the saved JO,
  // used only as a fallback when the Item Master record is not available in the loaded item list.
  const [savedQcRequired,    setSavedQcRequired]    = useState('')

  // ── Section 9: Remarks ──────────────────────────────────���────────────────
  const [historyTab, setHistoryTab] = useState<'log' | 'remarks'>('log')
  const [noteDraft,  setNoteDraft]  = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [noteError,  setNoteError]  = useState<string | null>(null)
  const [noteToDelete, setNoteToDelete] = useState<string | null>(null)
  const [noteDeleting, setNoteDeleting] = useState(false)

  // ── Cancel JO dialog ─────────────────────────────────────────────────────
  const [cancelOpen,        setCancelOpen]        = useState(false)
  const [cancelReason,      setCancelReason]      = useState('')
  const [confirmNothingSent, setConfirmNothingSent] = useState(false)
  const [cancelError,       setCancelError]       = useState<string | null>(null)
  const [cancelling,        setCancelling]        = useState(false)
  const isCancelled = status.trim().toLowerCase() === 'cancelled'

  // ── Saving ───────────────────────────────────────────────────────────────
  const [saving,     setSaving]     = useState(false)
  const [saveError,  setSaveError]  = useState<string | null>(null)
  const [savedJoNo,  setSavedJoNo]  = useState<string | null>(null)

  // ── Edit mode: hydrate form once the existing job order loads ─────────��──
  // Loads every form field from a saved JO payload; used on first open and by Discard Changes
  function hydrateFromSaved(joData: any) {
    const jo = joData.jobOrder

    setJoDate(jo.jo_date ?? todayInIst())
    setStatus(jo.status ?? 'Draft')
    setDerivedStatus(jo.list_status ?? null)
    setPriority(jo.priority ?? 'Medium')
    setSentDate(jo.sent_date ?? '')

    setWorkOrderId(jo.work_order_id ?? '')
    setCustomerOrderNo(jo.customer_order_no ?? '')
    setBomLineNo(jo.bom_line_no ?? '')
    setSourceType(jo.source_type ?? '')
    setWoOperationId(jo.work_order_operation_id ?? '')
    setReplacementLineId(joData.replacement?.grn_line_item_id ?? '')
    setReplacementChoiceIds(
      joData.replacement && Array.isArray(joData.materials)
        ? joData.materials.map((m: any) => m.stores_issue_line_id).filter(Boolean)
        : [],
    )

    setInvItemId(jo.inventory_item_id ?? '')
    setCompCode(jo.component_code ?? '')
    setCompName(jo.component_name ?? '')
    setCompCategory(jo.component_category ?? '')
    setUom(jo.uom ?? '')
    const savedDrawings: any[] = Array.isArray(joData.drawings) && joData.drawings.length > 0
      ? joData.drawings
      : [{ drawing_no: jo.drawing_no ?? '', revision_no: jo.revision_no ?? '' }]
    setDrawings(savedDrawings.map((d: any) => ({
      _key: d.id ?? crypto.randomUUID(),
      drawing_no: d.drawing_no ?? '',
      revision_no: d.revision_no ?? '',
    })))
    setJoQty(jo.job_order_qty != null ? String(jo.job_order_qty) : '')
    setCompletedQty(jo.completed_qty != null ? String(jo.completed_qty) : '0')

    setOpCode(jo.operation_code ?? '')
    setOpName(jo.operation_name ?? '')
    setVendorWC(jo.vendor_work_centre ?? '')
    setOpDesc(jo.operation_description ?? '')

    setSelectedVendorId(jo.vendor_id ?? '')
    setVendorCode(jo.vendor_code ?? '')
    setVendorName(jo.vendor_name ?? '')
    setContactPerson(jo.contact_person ?? '')
    setPhone(jo.phone ?? '')
    setVendorEmail(jo.email ?? '')

    setSpecialInstructions(jo.special_instructions ?? '')

    setExpectedReturnDate(jo.expected_return_date ?? '')

    setRatePONo(jo.rate_reference_po_no ?? '')
    setTransportTerms(jo.transport_terms ?? 'To Pay')

    setPaymentTerms(jo.payment_terms ?? '30 Days')
    setSavedQcRequired(jo.qc_required ?? '')

    setSavedJoNo(jo.jo_number ?? null)

    setLaterQty(
      joData.laterOp?.rows
        ? Object.fromEntries(joData.laterOp.rows.map((r: any) => [r.grn_line_item_id, String(r.qty)]))
        : {},
    )
    setLaterSourceJoId(joData.laterOp?.source_jo_id ?? '')

    if (Array.isArray(joData.materials)) {
      setMaterials(joData.materials.map((m: any) => ({
        _key: m.id ?? crypto.randomUUID(),
        inventory_item_id: m.inventory_item_id ?? '',
        material_code: m.material_code ?? '',
        description: m.description ?? '',
        heat_batch_no: m.heat_batch_no ?? '',
        qty: m.qty ?? 0,
        uom: m.uom ?? '',
        issue_date: m.issue_date ?? '',
        condition: m.condition ?? 'Good',
        inherited: Boolean(m.stores_issue_line_id),
        editing: false,
      })))
    }

    if (Array.isArray(joData.attachments)) {
      setAttachments(joData.attachments.map((a: any) => ({
        id: a.id,
        name: a.file_name,
        size: a.file_size ? formatSize(a.file_size) : '',
        filePath: a.file_path,
        signedUrl: a.signedUrl ?? undefined,
        linked: true,
      })))
    }
  }

  useEffect(() => {
    if (!isEdit || hydratedRef.current || !joData?.jobOrder) return
    hydratedRef.current = true
    hydrateFromSaved(joData)
    setHydrated(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, joData])

  function handleStartEdit() {
    if (!isEdit || !isDraft || !hydrated) return
    setSaveError(null)
    setJustSaved(false)
    setEditing(true)
  }

  // Drops every unsaved change and returns to the last saved View; nothing is written or cancelled.
  async function handleDiscardChanges() {
    setSaveError(null)
    setJustSaved(false)
    let saved: any = joData
    try {
      const fresh = await mutateJo()
      if (fresh?.jobOrder) saved = fresh
    } catch {
      // keep the last saved copy already loaded
    }
    if (saved?.jobOrder) hydrateFromSaved(saved)
    setEditing(false)
  }

  // Saves the Draft edit to the same JO, then reloads the saved values and returns to View.
  async function handleSaveDraftEdit() {
    const ok = await handleSave('Draft')
    if (!ok) return
    try {
      const fresh = await mutateJo()
      if (fresh?.jobOrder) hydrateFromSaved(fresh)
    } catch {
      // the form already holds the values that were just saved
    }
    setEditing(false)
  }

  async function handleSave(submitStatus: string, extra?: Record<string, unknown>): Promise<boolean> {
    // Release & Send and Cancel use the saved JO only; unsaved Edit values must be saved or discarded first
    if (editing && submitStatus !== 'Draft') {
      setSaveError('You have unsaved edits. Click Save Draft or Discard Changes before Release & Send or Cancel JO.')
      return false
    }
    if (isEdit && !hydrated) return false
    setSaving(true); setSaveError(null)
    const hasCompleteDrawing = drawings.some(d => d.drawing_no.trim() && d.revision_no.trim())
    const hasHalfFilledDrawing = drawings.some(d => Boolean(d.drawing_no.trim()) !== Boolean(d.revision_no.trim()))
    if (isDraft && (submitStatus === 'Draft' || submitStatus === 'Released') && expectedReturnDate && joDate && expectedReturnDate < joDate) {
      setSaveError(`Expected Return Date cannot be before the JO Date (${joDate}).`)
      setSaving(false)
      return false
    }
    if (submitStatus === 'Released' && !expectedReturnDate) {
      setSaveError('Release blocked: enter the Expected Return Date before Release & Send.')
      setSaving(false)
      return false
    }
    if (submitStatus === 'Released' && (!hasCompleteDrawing || hasHalfFilledDrawing)) {
      setSaveError('Add at least one Drawing No with its Revision No, and complete or remove any half-filled drawing row, before releasing.')
      setSaving(false)
      return false
    }
    if (submitStatus === 'Released' && !vendorWC.trim()) {
      setSaveError(woOperationId
        ? `Release blocked: operation ${opCode} has no Vendor Work Centre defined in its routing. Define it in the Work Order routing operations (Routing Master); it cannot be typed here.`
        : 'Release blocked: select the Linked Work Order and one of its operations so the Vendor Work Centre can be taken from its routing.')
      setSaving(false)
      return false
    }
    if (submitStatus === 'Released' && !selectedVendorId) {
      setSaveError('Release blocked: select a Vendor from the Vendor Master before releasing.')
      setSaving(false)
      return false
    }
    if (submitStatus === 'Released' && isReplacementJo && materialSourceData?.release_block) {
      setSaveError(String(materialSourceData.release_block))
      setSaving(false)
      return false
    }
    if (isLaterOpJo && fieldsEditable && laterOverAvailable) {
      setSaveError('A Qty to Send is more than the quantity available in its return GRN. Reduce it before saving.')
      setSaving(false)
      return false
    }
    if (submitStatus === 'Released' && savedLaterOp?.stale) {
      setSaveError('Release blocked: the quantity available in a selected return has changed. Edit the Draft, review Qty to Send and Save Draft first.')
      setSaving(false)
      return false
    }
    if (submitStatus === 'Released' && noStoresIssueYet) {
      setSaveError('Release blocked: the material for this operation has not been confirmed in a Stores issue yet.')
      setSaving(false)
      return false
    }
    try {
      const payload = {
        jo_date: joDate, status: submitStatus, priority,
        work_order_id: workOrderId || null,
        work_order_operation_id: woOperationId || null,
        inventory_item_id: invItemId || null,
        component_code: compCode, component_name: compName,
        component_category: compCategory, uom,
        drawings: drawings.map(d => ({ drawing_no: d.drawing_no, revision_no: d.revision_no })),
        job_order_qty: Number(joQty) || 0,
        completed_qty: Number(completedQty) || 0,
        operation_code: opCode, operation_name: opName,
        vendor_work_centre: vendorWC,
        operation_description: opDesc,
        vendor_id: selectedVendorId || null,
        vendor_code: vendorCode, vendor_name: vendorName,
        contact_person: contactPerson, phone, email: vendorEmail,
        special_instructions: specialInstructions,
        expected_return_date: expectedReturnDate || null,
        rate_reference_po_no: ratePONo,
        transport_terms: transportTerms,
        payment_terms: paymentTerms,
        ...(replacementLineId
          ? {
              ...(!activeJoId ? { replacement_grn_line_item_id: replacementLineId } : {}),
              replacement_material_choices: replacementChoiceIds,
            }
          : {}),
        ...(isLaterOpJo && fieldsEditable
          ? { later_op_selections: laterSelected.map(s => ({ grn_line_item_id: s.row.grn_line_item_id, qty: s.qty })) }
          : {}),
        ...(extra ?? {}),
        materials: (inheritedLive || isLaterOpJo ? [] : materials.filter(m => !m.inherited)).map(m => ({
          inventory_item_id: m.inventory_item_id || null,
          material_code: m.material_code, description: m.description,
          heat_batch_no: m.heat_batch_no, qty: m.qty,
          uom: m.uom, issue_date: m.issue_date || null, condition: m.condition,
        })),
      }

      const res = activeJoId
        ? await fetch(`/api/job-orders/${activeJoId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/job-orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed to save.')
      setSavedJoNo(json.jobOrder?.jo_number)
      setJustSaved(true)
      setStatus(json.jobOrder?.status ?? submitStatus)
      setDerivedStatus(null)
      if (json.jobOrder?.sent_date) setSentDate(json.jobOrder.sent_date)

      // On first save (create), files were uploaded to storage but could not
      // be linked to a job_order_attachments row yet because the JO id did
      // not exist. Link them now that we have the created JO id.
      const newJoId = !isEdit ? (json.jobOrder?.id ?? null) : null
      if (newJoId && !createdJoId) setCreatedJoId(newJoId)
      const pending = attachments.filter(a => a.filePath && !a.linked)
      let attachmentLinkProblem: string | null = null
      if (newJoId && pending.length > 0) {
        try {
          const linkRes = await fetch('/api/job-orders/attachments/link', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jobOrderId: newJoId,
              attachments: pending.map(a => ({
                filePath: a.filePath, fileName: a.name, fileSize: a.fileSize, mimeType: a.mimeType,
              })),
            }),
          })
          const linkJson = await linkRes.json()
          if (linkRes.ok && Array.isArray(linkJson.inserted)) {
            setAttachments(prev => prev.map(a => {
              if (a.linked || !a.filePath) return a
              const match = linkJson.inserted.find((r: any) => r.file_path === a.filePath)
              return match ? { ...a, id: match.id, linked: true } : a
            }))
          } else {
            attachmentLinkProblem = linkJson?.error ?? 'The attachments could not be linked.'
          }
        } catch (linkErr: any) {
          attachmentLinkProblem = linkErr?.message ?? 'The attachments could not be linked.'
        }
      }

      if (activeJoId || newJoId) mutateJo()

      if (attachmentLinkProblem) {
        setSaveError(`Job Order saved, but its attachments were not saved: ${attachmentLinkProblem} Remove and upload them again.`)
      } else if (!isEdit && submitStatus !== 'Draft') {
        router.push('/dashboard/job-order')
      }
      return true
    } catch (e: any) {
      setSaveError(e.message ?? 'Something went wrong.')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleAddNote() {
    const note = noteDraft.trim()
    if (!note || !activeJoId) return
    setNoteSaving(true); setNoteError(null)
    try {
      const res = await fetch(`/api/job-orders/${activeJoId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'The note could not be added.')
      setNoteDraft('')
      await mutateJo()
    } catch (e: any) {
      setNoteError(e.message ?? 'The note could not be added.')
    } finally {
      setNoteSaving(false)
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (!activeJoId) return
    setNoteDeleting(true); setNoteError(null)
    try {
      const res = await fetch(`/api/job-orders/${activeJoId}/notes?noteId=${encodeURIComponent(noteId)}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'The note could not be deleted.')
      setNoteToDelete(null)
      await mutateJo()
    } catch (e: any) {
      setNoteError(e.message ?? 'The note could not be deleted.')
    } finally {
      setNoteDeleting(false)
    }
  }

  async function handleConfirmCancel() {
    if (!cancelReason.trim()) { setCancelError('Enter the reason for cancelling this Job Order.'); return }
    if (!isDraft && !confirmNothingSent) {
      setCancelError('Confirm that nothing was physically sent and there are no dependent transactions.')
      return
    }
    setCancelling(true); setCancelError(null)
    const ok = await handleSave('Cancelled', {
      cancel_reason: cancelReason.trim(),
      ...(isDraft ? {} : { confirm_nothing_sent: true }),
    })
    setCancelling(false)
    if (ok) {
      setCancelOpen(false); setCancelReason(''); setConfirmNothingSent(false)
    } else {
      setCancelError('The Job Order was not cancelled. See the message shown on the form.')
    }
  }

  // Prints the SAVED Job Order only (read-only GET): unsaved form edits are ignored and nothing is saved,
  // released, sent or posted.
  async function handleDownloadPdf() {
    if (!activeJoId) return
    setDownloadingPdf(true)
    setSaveError(null)
    try {
      const res = await fetch(`/api/job-orders/${activeJoId}/print`, { cache: 'no-store' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json?.print) {
        setSaveError(json?.error ?? 'Could not load the saved Job Order for printing.')
        return
      }
      const { downloadJobOrderPdf } = await import('@/lib/job-order-print-pdf')
      await downloadJobOrderPdf(json.print)
      if (Array.isArray(json.warnings) && json.warnings.length > 0) {
        console.warn('[JO print] Source gaps:', json.warnings)
      }
    } catch (e) {
      setSaveError(e instanceof Error ? `Could not generate the Job Order PDF: ${e.message}` : 'Could not generate the Job Order PDF.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  // ── Dropdown option arrays ────────────────────────────────────────────────
  const priorityOptions  = ['Low','Medium','High','Critical'].map(v => ({ label: v, value: v }))
  const itemOptions      = invItems.map((i: any) => ({ label: `${i.item_code} ��� ${i.item_name}`, value: i.id }))
  const transportTermOptions: { label: string; value: string; disabled?: boolean }[] =
    ['To Pay', 'Paid'].map(v => ({ label: v, value: v }))
  if (transportTerms && !['To Pay', 'Paid'].includes(transportTerms)) {
    transportTermOptions.push({ label: `${transportTerms} (legacy — choose To Pay or Paid)`, value: transportTerms, disabled: true })
  }
  const qcSourceItem = invItems.find((i: any) => i.id === invItemId)
  const qcRequiredDisplay = !isDraft && savedQcRequired
    ? savedQcRequired
    : typeof qcSourceItem?.qc_required === 'boolean'
      ? (qcSourceItem.qc_required ? 'Yes' : 'No')
      : (invItemId ? savedQcRequired : '')
  const vendorOptions    = vendors.map((v: any) => ({ value: v.id, label: `${v.code} — ${v.name}` }))
  if (selectedVendorId && !vendors.some((v: any) => v.id === selectedVendorId)) {
    vendorOptions.unshift({ value: selectedVendorId, label: `${vendorCode} — ${vendorName}` })
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">

      {/* ── Top Header ──���─────────────────────────────────���─────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-gray-900">{isEdit ? (editing ? 'Job Order — Edit' : 'Job Order — View') : 'Job Order'}</h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              {savedJoNo ?? 'New'}
            </span>
            {isEdit && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
                {derivedStatus ?? status}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-0.5">Outsource an operation under Work Order to vendor and get the component back.</p>
        </div>
      </div>

      {saveError && (
        <div className="mx-6 mt-3 flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2">
          <X size={13} className="shrink-0" />{saveError}
        </div>
      )}
      {savedJoNo && justSaved && (
        <div className="mx-6 mt-3 text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-4 py-2">
          Saved as <strong>{savedJoNo}</strong>.
        </div>
      )}

      {/* ── Body ──────────────────────────────────────���──────────────────── */}
      <div ref={printRef} className="flex-1 p-6 space-y-4 bg-gray-50">

        {/* Row 1 — Sections 1 & 2 */}
        <div className="grid grid-cols-2 gap-4">

          {/* Section 1 */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={1} title="Job Order Information" />
            <div className="grid grid-cols-4 gap-3">
              <div>
                <FieldLabel>Job Order No.</FieldLabel>
                <Input value={savedJoNo ?? 'Auto-generated'} readOnly />
              </div>
              <div>
                <FieldLabel>JO Date</FieldLabel>
                <Input
                  type="date"
                  value={joDate}
                  onChange={setJoDate}
                  min={fieldsEditable ? joDateMin : undefined}
                  max={fieldsEditable ? today : undefined}
                  disabled={!fieldsEditable}
                />
                {fieldsEditable && workOrderId && (
                  <p className="mt-1 text-[10px] text-gray-400">
                    {joDateMin && joDateMin < today ? `From WO release date ${joDateMin} to today` : 'Today only (Work Order not released)'}
                  </p>
                )}
              </div>
              <div>
                <FieldLabel>Status</FieldLabel>
                <Input value={derivedStatus ?? status} readOnly />
              </div>
              <div>
                <FieldLabel>Priority</FieldLabel>
                <Select value={priority} onChange={setPriority} options={priorityOptions} disabled={!fieldsEditable} />
              </div>
              <div>
                <FieldLabel>Sent Date</FieldLabel>
                <Input value={sentDate || '—'} readOnly />
              </div>
            </div>
          </div>

          {/* Section 2 */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={2} title="Linked Information" />
            <div className="grid grid-cols-4 gap-3">
              <div>
                <FieldLabel>Linked Work Order No.</FieldLabel>
                <JobOrderWorkOrderPicker
                  workOrders={workOrders}
                  orders={orders}
                  value={workOrderId}
                  onSelect={handleWorkOrderSelect}
                  disabled={!fieldsEditable}
                />
              </div>
              <div>
                <FieldLabel>Customer Order No.</FieldLabel>
                <Input value={customerOrderNo || '—'} readOnly />
              </div>
              <div>
                <FieldLabel>BOM Line No.</FieldLabel>
                <Input value={bomLineNo || '—'} readOnly />
              </div>
              <div>
                <FieldLabel>Source Type</FieldLabel>
                <Input value={sourceType || '—'} readOnly />
              </div>
            </div>
            {laterPickable && laterSourcesData?.error && !laterSourcesData?.setupMissing && (
              <p className="mt-3 text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                {String(laterSourcesData.error)}
              </p>
            )}
            {laterPickable && laterRows.length > 0 && (
              <div className="mt-3 border-t border-gray-100 pt-3 space-y-2">
                <FieldLabel>Ready for Next Process (accepted returns of the previous operation)</FieldLabel>
                {laterGroups.length > 1 && (
                  <div className="max-w-xs">
                    <Select
                      value={activeLaterGroupId}
                      onChange={handleLaterGroupSelect}
                      options={laterGroups.map(g => ({ label: `Previous Job Order ${g.number}`, value: g.id }))}
                      placeholder="Select previous Job Order..."
                    />
                  </div>
                )}
                {activeLaterGroupId ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-200">
                          <th className="px-3 py-2 text-left font-semibold text-gray-600">Previous JO</th>
                          <th className="px-3 py-2 text-left font-semibold text-gray-600">Return GRN No.</th>
                          <th className="px-3 py-2 text-left font-semibold text-gray-600">Component</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-600">Available Qty</th>
                          <th className="px-3 py-2 text-center font-semibold text-gray-600 w-16">UOM</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-600 w-28">Qty to Send</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleLaterRows.map((r: any) => {
                          const entered = Number(laterQty[r.grn_line_item_id]) || 0
                          const over = entered > Number(r.available_qty) + 0.0005
                          return (
                            <tr key={r.grn_line_item_id} className="border-b border-gray-100">
                              <td className="px-3 py-2 text-gray-700">{r.source_jo_number ?? '—'}</td>
                              <td className="px-3 py-2 text-gray-700">{r.grn_number ?? '—'}</td>
                              <td className="px-3 py-2 text-gray-700">{[r.component_code, r.component_name].filter(Boolean).join(' — ') || '—'}</td>
                              <td className="px-3 py-2 text-right text-gray-700">{r.available_qty}</td>
                              <td className="px-3 py-2 text-center text-gray-500">{r.uom ?? ''}</td>
                              <td className="px-3 py-2">
                                <Input
                                  type="number"
                                  value={laterQty[r.grn_line_item_id] ?? ''}
                                  onChange={(v: string) => handleLaterQtyChange(r.grn_line_item_id, v)}
                                  placeholder="0"
                                  className="text-right"
                                />
                                {over && <span className="block text-[10px] text-red-600 mt-0.5 text-right">Max {r.available_qty}</span>}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-500">Select the previous Job Order to see its accepted returns.</p>
                )}
                <p className="text-[11px] text-gray-500">
                  Leave Qty to Send empty for a normal Job Order. Pieces still at the vendor, Pending QC, in rework, non-reusable or already sent onward are not listed. A Draft reserves nothing.
                </p>
              </div>
            )}
            {savedLaterOp && (
              <div className="mt-3 border-t border-gray-100 pt-3 space-y-1.5">
                <FieldLabel>Selected Returns from Job Order {savedLaterOp.source_jo_number ?? '—'}</FieldLabel>
                {!laterPickable && (
                  <ul className="text-xs text-gray-700 space-y-0.5">
                    {savedLaterOp.rows.map((r: any) => (
                      <li key={r.grn_line_item_id}>GRN {r.grn_number ?? '—'} — {r.qty} {r.uom ?? ''}</li>
                    ))}
                  </ul>
                )}
                {savedLaterOp.stale && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                    The quantity available in a selected return has changed (QC result or another Job Order sent). Review Qty to Send and Save Draft before Release &amp; Send.
                  </p>
                )}
              </div>
            )}
            {replacementPickable && replacementNeeds.length > 0 && (
              <div className="mt-3 border-t border-gray-100 pt-3">
                <FieldLabel>Replacement for a rejected receipt (optional)</FieldLabel>
                <Select
                  value={replacementLineId}
                  onChange={handleReplacementSelect}
                  options={replacementNeedOptions}
                  placeholder="Normal Job Order (not a replacement)"
                />
                <p className="mt-1 text-[11px] text-gray-500">
                  A replacement Job Order uses the first operation of this Work Order and only the new material Stores issued for the Replacement request.
                </p>
              </div>
            )}
            {savedReplacement && (
              <div className="mt-3 border-t border-gray-100 pt-3 space-y-1.5">
                <FieldLabel>Replacement Job Order</FieldLabel>
                <p className="text-xs text-gray-700">
                  Replaces the non-reusable quantity from GRN {savedReplacement.grn_number ?? '—'}
                  {savedReplacement.source_jo_number ? ` (Job Order ${savedReplacement.source_jo_number})` : ''}.
                </p>
                {savedReplacement.need_missing && (
                  <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                    This replacement need no longer exists (the QC result was corrected, or it was already used). The Draft cannot be released.
                  </p>
                )}
                {!savedReplacement.need_missing && savedReplacement.qty_changed && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                    A QC correction changed the replacement quantity to {savedReplacement.current_qty}. Save the Draft to refresh it, then review before Release &amp; Send.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Row 2 — Sections 3, 4, 5 */}
        <div className="grid grid-cols-3 gap-4">

          {/* Section 3 */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={3} title="Component Information" />
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="col-span-2">
                <FieldLabel>Component Code / Name</FieldLabel>
                {workOrderId ? (
                  <Input
                    value={compCode && compName ? `${compCode} — ${compName}` : (compCode || compName)}
                    readOnly
                    placeholder="Fetched from linked Work Order"
                  />
                ) : (
                  <Select
                    value={invItemId}
                    onChange={handleItemSelect}
                    options={itemOptions}
                    placeholder="Select component..."
                    disabled={!fieldsEditable}
                  />
                )}
              </div>
              <div>
                <FieldLabel>Component Code</FieldLabel>
                <Input value={compCode} onChange={setCompCode} placeholder="IMP-RAW-01" readOnly={Boolean(workOrderId) || !fieldsEditable} />
              </div>
              <div>
                <FieldLabel>Component Name</FieldLabel>
                <Input value={compName} onChange={setCompName} placeholder="Impeller Casting" readOnly={Boolean(workOrderId) || !fieldsEditable} />
              </div>
              <div>
                <FieldLabel>Component Category</FieldLabel>
                <Input value={compCategory} onChange={setCompCategory} placeholder="Category" readOnly />
              </div>
              <div>
                <FieldLabel>UOM</FieldLabel>
                <Input value={uom} onChange={setUom} placeholder="Nos" readOnly />
              </div>
              <div className="col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <FieldLabel>Drawing No / Revision No <span className="text-red-500">*</span></FieldLabel>
                  {fieldsEditable && (
                    <button
                      type="button"
                      onClick={addDrawingRow}
                      className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      <Plus size={12} /> Add Drawing
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {drawings.map(d => (
                    <div key={d._key} className="flex items-center gap-2">
                      <div className="flex-1">
                        <Input
                          value={d.drawing_no}
                          onChange={(v: string) => updateDrawing(d._key, 'drawing_no', v)}
                          placeholder="DWG-1042"
                          readOnly={!fieldsEditable}
                        />
                      </div>
                      <div className="flex-1">
                        <Input
                          value={d.revision_no}
                          onChange={(v: string) => updateDrawing(d._key, 'revision_no', v)}
                          placeholder="Rev-A"
                          readOnly={!fieldsEditable}
                        />
                      </div>
                      {fieldsEditable && drawings.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeDrawingRow(d._key)}
                          aria-label="Remove drawing row"
                          className="p-1 text-gray-400 hover:text-red-500"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <FieldLabel>JO Qty</FieldLabel>
                <Input type="number" value={joQty} onChange={setJoQty} placeholder="0" readOnly={joQtyLocked} />
              </div>
            </div>
          </div>

          {/* Section 4 */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={4} title="Operation Information" />
            {workOrderId ? (
              <div className="mb-3">
                <FieldLabel>Select Operation (from Work Order)</FieldLabel>
                <Select
                  value={woOperationId}
                  onChange={handleOperationSelect}
                  options={woOperationOptions}
                  disabled={!fieldsEditable || isReplacementJo || isLaterOpJo}
                  placeholder={woOperationOptions.length ? 'Select operation...' : 'No operations found for this Work Order'}
                />
              </div>
            ) : (
              <p className="text-xs text-gray-400 mb-3">Select a Linked Work Order in Section 1 to see its operations.</p>
            )}
            <div className="grid grid-cols-3 gap-3 mb-3">
              <div>
                <FieldLabel>Operation Code</FieldLabel>
                <Input value={opCode} placeholder="Auto from Work Order operation" readOnly />
              </div>
              <div>
                <FieldLabel>Operation Name</FieldLabel>
                <Input value={opName} placeholder="Auto from Work Order operation" readOnly />
              </div>
              <div>
                <FieldLabel>Vendor Work Centre</FieldLabel>
                <Input value={vendorWC} placeholder="Auto from routing" readOnly />
              </div>
            </div>
            {vendorWcMissing && (
              <p className="text-xs text-red-600 mb-3">
                This operation has no Vendor Work Centre defined in its routing. Release is blocked until it is defined in the routing; it cannot be typed here.
              </p>
            )}
            <div>
              <FieldLabel>Operation Description</FieldLabel>
              <textarea
                value={opDesc}
                readOnly
                rows={3}
                placeholder="Auto from Work Order operation remarks"
                className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-gray-50 cursor-default focus:outline-none resize-none"
              />
            </div>
          </div>

          {/* Section 5 */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={5} title="Vendor Information" />
            <div className="mb-3">
              <FieldLabel>Select Vendor</FieldLabel>
              <Select
                value={selectedVendorId}
                onChange={handleVendorSelect}
                options={vendorOptions}
                placeholder="— Select a vendor from Vendor Master —"
                disabled={vendorLocked}
              />
              {vendorLocked && !isDraft && (
                <p className="mt-1 text-[11px] text-gray-500">Vendor details are fixed once the Job Order is released.</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <FieldLabel>Vendor Code</FieldLabel>
                <Input value={vendorCode} placeholder="Auto from Vendor Master" readOnly />
              </div>
              <div>
                <FieldLabel>Vendor Name</FieldLabel>
                <Input value={vendorName} placeholder="Auto from Vendor Master" readOnly />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <FieldLabel>Contact Person</FieldLabel>
                <Input value={contactPerson} onChange={setContactPerson} placeholder="Amit Patel" readOnly={vendorLocked} />
              </div>
              <div>
                <FieldLabel>Phone</FieldLabel>
                <Input value={phone} onChange={setPhone} placeholder="98765 43210" readOnly={vendorLocked} />
              </div>
            </div>
            <div>
              <FieldLabel>Email</FieldLabel>
              <Input type="email" value={vendorEmail} onChange={setVendorEmail} placeholder="vendor@example.com" readOnly={vendorLocked} />
            </div>
          </div>
        </div>

        {/* Row 3 — Section 6: Material To Be Sent */}
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <SectionHeader number={6} title="Material To Be Sent" />
          {isReplacementJo && isDraft && materialSourceData && (
            <div className="mb-3 space-y-2">
              {materialSourceData.waiting_reason && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                  {materialSourceData.waiting_reason}
                </p>
              )}
              {materialSourceData.error && (
                <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                  {String(materialSourceData.error)}
                </p>
              )}
              {(materialSourceData.choices ?? []).map((g: any, gi: number) => {
                const optionIds: string[] = (g.options ?? []).map((o: any) => o.stores_issue_line_id)
                const selected = replacementChoiceIds.find(id => optionIds.includes(id)) ?? ''
                return (
                  <div key={gi}>
                    <FieldLabel>{g.material_code ?? 'Material'}: choose which new Stores issue to send</FieldLabel>
                    <Select
                      value={selected}
                      onChange={v => setReplacementChoiceIds(prev => [...prev.filter(id => !optionIds.includes(id)), ...(v ? [v] : [])])}
                      options={(g.options ?? []).map((o: any) => ({
                        label: `Heat ${o.heat_batch_no || '—'} - ${o.qty} ${o.uom ?? ''}${o.issue_date ? ` - issued ${o.issue_date}` : ''}`,
                        value: o.stores_issue_line_id as string,
                      }))}
                      placeholder="Select..."
                      disabled={!fieldsEditable}
                    />
                  </div>
                )
              })}
            </div>
          )}
          {isLaterOpJo ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="px-3 py-2 text-left font-semibold text-gray-600 w-10">S.No.</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Processed Part</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Description</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Heat / Batch No.</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-600 w-20">Qty</th>
                      <th className="px-3 py-2 text-center font-semibold text-gray-600 w-16">UOM</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Previous JO</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Return GRN No.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(laterSelected.length > 0
                      ? laterSelected.map(s => ({
                          key: s.row.grn_line_item_id,
                          code: s.row.component_code, name: s.row.component_name,
                          heat: '', qty: s.qty, uom: s.row.uom,
                          prevJo: s.row.source_jo_number, grn: s.row.grn_number,
                        }))
                      : (joData?.materials ?? []).map((m: any) => ({
                          key: m.id, code: m.material_code, name: m.description,
                          heat: m.heat_batch_no, qty: m.qty, uom: m.uom,
                          prevJo: m.source_jo_number, grn: m.return_grn_number,
                        }))
                    ).map((p: any, idx: number) => (
                      <tr key={p.key} className="border-b border-gray-100">
                        <td className="px-3 py-2 text-gray-500">{idx + 1}</td>
                        <td className="px-3 py-2 text-gray-700">{p.code || '—'}</td>
                        <td className="px-3 py-2 text-gray-700">{p.name || '—'}</td>
                        <td className="px-3 py-2 text-gray-700">{p.heat || '—'}</td>
                        <td className="px-3 py-2 text-right text-gray-700">{p.qty}</td>
                        <td className="px-3 py-2 text-center text-gray-500">{p.uom ?? ''}</td>
                        <td className="px-3 py-2 text-gray-700">{p.prevJo || '—'}</td>
                        <td className="px-3 py-2 text-gray-700">{p.grn || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[11px] text-gray-500">
                These are the processed parts and quantities chosen in Section 2. The first Job Order&apos;s raw material is not issued or deducted again.
              </p>
            </>
          ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="px-3 py-2 text-left font-semibold text-gray-600 w-10">S.No.</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600 min-w-[180px]">Material (Item)</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">Description</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">Heat / Batch No.</th>
                  <th className="px-3 py-2 text-right font-semibold text-gray-600 w-20">Qty</th>
                  <th className="px-3 py-2 text-center font-semibold text-gray-600 w-16">UOM</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600 w-32">Stores Issue Date</th>
                  {!materialsLocked && (
                    <th className="px-3 py-2 text-center font-semibold text-gray-600 w-16">Action</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {displayMaterials.length === 0 && (
                  <tr>
                    <td colSpan={materialsLocked ? 7 : 8} className="px-3 py-6 text-center text-xs text-gray-400">
                      {noStoresIssueYet
                        ? (isReplacementJo
                            ? 'No new replacement material has been issued by Stores yet.'
                            : 'No material has been confirmed in a Stores issue for this operation yet.')
                        : 'No materials added yet. Click "Add Material" below.'}
                    </td>
                  </tr>
                )}
                {displayMaterials.map((m, idx) => (
                  <tr key={m._key} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 text-gray-500">{idx + 1}</td>
                    <td className="px-3 py-2">
                      <Select
                        value={m.inventory_item_id}
                        onChange={id => handleMaterialItemSelect(m._key, id)}
                        options={itemOptions}
                        placeholder="Select item..."
                        disabled={m.inherited || !fieldsEditable}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input value={m.description} onChange={v => updateMaterial(m._key, 'description', v)} placeholder="Description" readOnly={m.inherited || !fieldsEditable} />
                    </td>
                    <td className="px-3 py-2">
                      <Input value={m.heat_batch_no} onChange={v => updateMaterial(m._key, 'heat_batch_no', v)} placeholder="HT-316-025" readOnly={m.inherited || !fieldsEditable} />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number" value={String(m.qty)}
                        onChange={v => updateMaterial(m._key, 'qty', Number(v))}
                        placeholder="0"
                        className="text-right"
                        readOnly={m.inherited || !fieldsEditable}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input value={m.uom} onChange={v => updateMaterial(m._key, 'uom', v)} placeholder="Nos" readOnly={m.inherited || !fieldsEditable} />
                    </td>
                    <td className="px-3 py-2">
                      <Input type="date" value={m.issue_date} onChange={v => updateMaterial(m._key, 'issue_date', v)} readOnly={m.inherited || !fieldsEditable} />
                    </td>
                    {!materialsLocked && (
                      <td className="px-3 py-2 text-center">
                        <button onClick={() => removeMaterial(m._key)} className="text-red-400 hover:text-red-600">
                          <Trash2 size={13} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {materialsReadOnly ? (
            <p className="mt-3 text-[11px] text-gray-500">
              Materials are taken from the confirmed Stores issue for this operation and cannot be edited here.
            </p>
          ) : fieldsEditable && (
            <button
              onClick={addMaterial}
              className="mt-3 flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
            >
              <Plus size={13} /> Add Material
            </button>
          )}
          </>
          )}
        </div>

        {/* Row 4 — Sections 7 & 8 | 10, 11, 12 */}
        <div className="grid grid-cols-2 gap-4">

          {/* Left */}
          <div className="flex flex-col gap-4">

            {/* Section 7: Attachments */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={7} title="Attachments" />
              {attachments.length === 0 && (
                <p className="text-xs text-gray-400 mb-3">No attachments yet.</p>
              )}
              <div className="space-y-1.5 mb-3">
                {attachments.map(att => {
                  const viewHref = att.linked ? `/api/job-orders/attachments/${att.id}` : att.signedUrl
                  const downloadHref = att.linked ? `/api/job-orders/attachments/${att.id}?download=1` : (att.downloadUrl ?? att.signedUrl)
                  return (
                    <div key={att.id} className="py-1.5 border-b border-gray-100 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText size={13} className={att.error ? 'text-red-400 shrink-0' : 'text-blue-400 shrink-0'} />
                          <span className="text-xs text-gray-800 truncate">{att.name}</span>
                          <span className="text-[10px] text-gray-400 shrink-0">{att.size}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {att.uploading ? (
                            <Loader2 size={13} className="animate-spin text-gray-400" />
                          ) : att.error ? (
                            <>
                              {fieldsEditable && (
                                <button onClick={() => retryUpload(att.id)} className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800">
                                  <RotateCw size={12} /> Retry
                                </button>
                              )}
                              {fieldsEditable && (
                                <button onClick={() => removeAttachment(att)} className="flex items-center gap-1 text-[11px] text-red-500 hover:text-red-700">
                                  <Trash2 size={12} /> Remove
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              {viewHref && (
                                <a href={viewHref} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800">
                                  <Eye size={12} /> View
                                </a>
                              )}
                              {downloadHref && (
                                <a href={downloadHref} download={att.name} className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800">
                                  <Download size={12} /> Download
                                </a>
                              )}
                              {fieldsEditable && (
                                <button onClick={() => removeAttachment(att)} className="flex items-center gap-1 text-[11px] text-red-500 hover:text-red-700">
                                  <Trash2 size={12} /> Remove
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      {att.error && (
                        <p className="text-[11px] text-red-600 mt-1 pl-5">Upload failed, not saved: {att.error}</p>
                      )}
                    </div>
                  )
                })}
              </div>
              {attachmentError && (
                <p className="text-[11px] text-red-600 mb-2">{attachmentError}</p>
              )}
              {fieldsEditable ? (
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                  >
                    <Upload size={12} /> Upload File
                  </button>
                  <span className="text-[10px] text-gray-400">Max file size: 30 MB</span>
                  <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileUpload} />
                </div>
              ) : (
                <p className="text-[10px] text-gray-400">
                  {isDraft
                    ? 'Click Edit to add or remove attachments. View and Download remain available.'
                    : 'Attachments are locked after Release. View and Download remain available.'}
                </p>
              )}
            </div>

            {/* Section 8: Special Instructions */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={8} title="Special Instructions" />
              <textarea
                value={specialInstructions}
                onChange={e => setSpecialInstructions(e.target.value)}
                rows={5}
                maxLength={250}
                readOnly={!fieldsEditable}
                placeholder={fieldsEditable ? 'Enter any special instructions (optional)...' : ''}
                className={`w-full border border-gray-200 rounded px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none whitespace-pre-wrap ${!fieldsEditable ? 'bg-gray-50 text-gray-600 cursor-not-allowed' : ''}`}
              />
              <div className="text-right text-[10px] text-gray-400 mt-1">
                {250 - specialInstructions.length} characters remaining
              </div>
            </div>
          </div>

          {/* Right */}
          <div className="flex flex-col gap-4">

            {/* Section 10 */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={10} title="Key Dates" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel>Expected Return Date</FieldLabel>
                  <Input
                    type="date"
                    value={expectedReturnDate}
                    onChange={setExpectedReturnDate}
                    min={fieldsEditable ? (joDate || undefined) : undefined}
                    disabled={!fieldsEditable}
                  />
                  {fieldsEditable && (
                    <p className="mt-1 text-[10px] text-gray-400">
                      Optional for a Draft; required to Release &amp; Send. Same as JO Date or later.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Section 11 */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={11} title="Reference &amp; Transport" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel>Rate Reference</FieldLabel>
                  <Input
                    value={ratePONo}
                    onChange={setRatePONo}
                    placeholder="Enter rate reference"
                    disabled={!fieldsEditable}
                  />
                </div>
                <div>
                  <FieldLabel>Transport Terms</FieldLabel>
                  <Select
                    value={transportTerms}
                    onChange={setTransportTerms}
                    options={transportTermOptions}
                    disabled={!fieldsEditable}
                  />
                </div>
              </div>
              {!isDraft && (
                <p className="mt-2 text-[10px] text-gray-400">
                  Locked: Rate Reference and Transport Terms are part of the sent instruction and cannot be changed.
                </p>
              )}
            </div>

            {/* Section 12 */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={12} title="Terms &amp; Conditions" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel>Payment Terms</FieldLabel>
                  <Select
                    value={paymentTerms}
                    onChange={setPaymentTerms}
                    options={['30 Days','45 Days','60 Days','Advance'].map(v => ({ label: v, value: v }))}
                    disabled={!fieldsEditable}
                  />
                </div>
                <div>
                  <FieldLabel>QC Required</FieldLabel>
                  <Input value={qcRequiredDisplay || '—'} readOnly />
                  <p className="mt-1 text-[10px] text-gray-400">
                    From the component&apos;s Item Master. Read-only.
                  </p>
                </div>
              </div>
              {!isDraft && (
                <p className="mt-2 text-[10px] text-gray-400">
                  Locked: Payment Terms are part of the sent instruction and cannot be changed.
                </p>
              )}
            </div>
          </div>
        </div>

        {activeJoId && !isDraft && <JobOrderReworkSection joId={activeJoId} />}

        {/* Row 5 — Section 9 & 13 */}
        <div className="grid grid-cols-2 gap-4">

          {/* Section 9 */}
          <div id="jo-history-section" className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={9} title="History &amp; Communication" />
            <div className="flex gap-0 border-b border-gray-200 mb-3">
              {(['log', 'remarks'] as const).map(tab => (
                <button key={tab} onClick={() => setHistoryTab(tab)}
                  className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${historyTab === tab ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                >
                  {tab === 'log' ? 'History Log' : 'Remarks / Notes'}
                </button>
              ))}
            </div>
            {historyTab === 'log' ? (
              historyEvents.length === 0 ? (
                <div className="text-xs text-gray-400 py-4 text-center">No history yet. Save to start tracking.</div>
              ) : (
                <ul className="max-h-56 overflow-y-auto divide-y divide-gray-100">
                  {historyEvents.map((ev: any) => {
                    const related = ev.related_event_id ? historyEvents.find((h: any) => h.id === ev.related_event_id) : null
                    const changes: { field: string; previous: string; new: string }[] = Array.isArray(ev.changes) ? ev.changes : []
                    return (
                      <li key={ev.id} className="py-1.5 text-xs flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="font-semibold text-gray-800">{ev.action}</span>
                          {historyEvents.some((h: any) => h.related_event_id === ev.id) && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-semibold">Send cancelled</span>
                          )}
                          <span className="text-gray-500"> by {ev.user_name ?? 'Unknown'}</span>
                          {ev.details && <div className="text-[10px] text-gray-400">{ev.details}</div>}
                          {ev.reason && <div className="text-[10px] text-gray-600">Reason: {ev.reason}</div>}
                          {related && (
                            <div className="text-[10px] text-gray-400">
                              Refers to the &quot;{related.action}&quot; entry of {new Date(related.event_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
                            </div>
                          )}
                          {changes.length > 0 && (
                            <ul className="mt-0.5 space-y-0.5">
                              {changes.map((c, i) => (
                                <li key={i} className="text-[10px] text-gray-500 break-words">
                                  {c.field}: <span className="text-gray-400">{c.previous || '—'}</span> → <span className="text-gray-700">{c.new || '—'}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <span className="text-[10px] text-gray-500 shrink-0">
                          {new Date(ev.event_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )
            ) : (
              <div>
                {noteEvents.length === 0 ? (
                  <div className="text-xs text-gray-400 py-3 text-center">No notes yet.</div>
                ) : (
                  <ul className="max-h-40 overflow-y-auto divide-y divide-gray-100 mb-3">
                    {noteEvents.map((n: any) => (
                      <li key={n.id} className="py-1.5 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <span className="font-semibold text-gray-800">{n.user_name ?? 'Unknown'}</span>
                          <span className="text-[10px] text-gray-500 shrink-0">
                            {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
                          </span>
                        </div>
                        <div className="text-gray-700 whitespace-pre-wrap break-words">{n.note}</div>
                        {activeJoId && !isCancelled && (
                          noteToDelete === n.id ? (
                            <div className="mt-1 flex items-center gap-2 text-[10px]">
                              <span className="text-gray-600">Delete this note?</span>
                              <button
                                type="button"
                                onClick={() => setNoteToDelete(null)}
                                disabled={noteDeleting}
                                className="px-2 py-0.5 border border-gray-300 rounded text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                              >
                                Keep Note
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteNote(n.id)}
                                disabled={noteDeleting}
                                className="flex items-center gap-1 px-2 py-0.5 border border-red-300 rounded text-red-600 hover:bg-red-50 font-medium disabled:opacity-50"
                              >
                                {noteDeleting && <Loader2 size={10} className="animate-spin" />} Confirm Delete
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => { setNoteToDelete(n.id); setNoteError(null) }}
                              className="mt-1 text-[10px] text-red-600 hover:underline"
                            >
                              Delete Note
                            </button>
                          )
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {activeJoId && !isCancelled ? (
                  <div>
                    <textarea
                      value={noteDraft}
                      onChange={e => setNoteDraft(e.target.value)}
                      placeholder="Add an internal note (not printed, not sent to the vendor)..."
                      rows={3}
                      maxLength={2000}
                      className="w-full border border-gray-200 rounded px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                    />
                    {noteError && <div className="text-[10px] text-red-600 mt-1">{noteError}</div>}
                    <div className="flex justify-end mt-1.5">
                      <button
                        type="button"
                        onClick={handleAddNote}
                        disabled={noteSaving || !noteDraft.trim()}
                        className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 font-medium disabled:opacity-50"
                      >
                        {noteSaving && <Loader2 size={12} className="animate-spin" />} Add Note
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-[10px] text-gray-400">
                    {activeJoId ? 'Notes cannot be added to a Cancelled Job Order.' : 'Save the Draft first to add notes.'}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 13: Summary */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={13} title="Job Order Summary" />
            <div className="grid grid-cols-5 gap-3">
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">JO Qty</div>
                <div className="text-sm font-bold text-gray-900">{joQty || 0} <span className="text-xs font-normal text-gray-500">{uom || ''}</span></div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">{isLaterOpJo ? 'Selected Returns' : 'Material Items'}</div>
                <div className="text-sm font-bold text-gray-900">
                  {isLaterOpJo ? selectedReturnsCount : materials.length}{' '}
                  <span className="text-xs font-normal text-gray-500">{isLaterOpJo ? 'GRNs' : 'Items'}</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Attachments</div>
                <div className="text-sm font-bold text-gray-900">{attachments.filter(a => !a.uploading && !a.error).length} <span className="text-xs font-normal text-gray-500">Files</span></div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Expected Return</div>
                <div className="text-sm font-bold text-gray-900">{expectedReturnDate || '—'}</div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Priority</div>
                <div className={`text-sm font-bold ${priority === 'High' || priority === 'Critical' ? 'text-red-500' : priority === 'Medium' ? 'text-orange-500' : 'text-green-600'}`}>{priority}</div>
              </div>
            </div>
            {savedReplacement && (
              <div className="mt-3 border-t border-gray-100 pt-3">
                <div className="text-[10px] text-gray-500 mb-0.5">Replacement for</div>
                <div className="text-sm font-bold text-gray-900">
                  {savedReplacement.source_jo_number ?? '—'} / GRN {savedReplacement.grn_number ?? '—'}
                  <span className="text-xs font-normal text-gray-500">
                    {' '}- source qty {savedReplacement.source_qty ?? '—'} {uom || ''}
                  </span>
                </div>
              </div>
            )}
            {isEdit && activeJoId && <JobOrderExecutionSummary joId={activeJoId} />}
          </div>
        </div>
      </div>

      {cancelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="cancel-jo-title">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-5">
            <h2 id="cancel-jo-title" className="text-sm font-bold text-gray-900 mb-1">
              {isDraft ? 'Cancel this Draft Job Order' : 'Cancel this sent Job Order'}
            </h2>
            <p className="text-xs text-gray-500 mb-3">
              {isDraft
                ? 'The Draft will be marked Cancelled. The reason is kept in the History Log.'
                : 'This cancels the send record only. It does not recall material or notify the vendor. The reason is kept in the History Log and the Work Order history.'}
            </p>
            <FieldLabel>Reason for cancellation *</FieldLabel>
            <textarea
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              rows={3}
              maxLength={1000}
              className="w-full border border-gray-200 rounded px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
            />
            {!isDraft && (
              <label className="flex items-start gap-2 mt-3 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={confirmNothingSent}
                  onChange={e => setConfirmNothingSent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>I confirm nothing was physically sent to the vendor and there are no dependent transactions (material issue, returns, receipts).</span>
              </label>
            )}
            {cancelError && <div className="text-xs text-red-600 mt-3">{cancelError}</div>}
            {saveError && cancelError && <div className="text-xs text-red-600 mt-1">{saveError}</div>}
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setCancelOpen(false)}
                disabled={cancelling}
                className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Keep Job Order
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={cancelling}
                className="flex items-center gap-1.5 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
              >
                {cancelling && <Loader2 size={12} className="animate-spin" />} Cancel Job Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bottom Action Bar ─────────────────────────────────────────��──────── */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-3 flex items-center gap-2 flex-wrap">
        {isEdit && isDraft && !editing && (
          <button onClick={() => { setSaveError(null); setJustSaved(false); setEditing(true) }} disabled={saving || !hydrated}
            className="flex items-center gap-1.5 px-4 py-2 border border-blue-300 rounded-lg text-xs text-blue-700 hover:bg-blue-50 font-medium disabled:opacity-50">
            <Pencil size={12} /> Edit
          </button>
        )}
        {isDraft && (!isEdit || editing) && (
          <button onClick={() => (isEdit ? handleSaveDraftEdit() : handleSave('Draft'))} disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 font-medium disabled:opacity-50">
            {saving && <Loader2 size={12} className="animate-spin" />} Save Draft
          </button>
        )}
        {isEdit && isDraft && editing && (
          <button onClick={handleDiscardChanges} disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 font-medium disabled:opacity-50">
            Discard Changes
          </button>
        )}
        {isDraft && (
          <button onClick={() => handleSave('Released')} disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50">
            {saving && <Loader2 size={12} className="animate-spin" />} Release &amp; Send
          </button>
        )}
        {!isCancelled && (
          <button
            onClick={() => { setCancelError(null); setCancelOpen(true) }}
            disabled={saving || !activeJoId}
            className="px-3 py-2 border border-red-300 rounded-lg text-xs text-red-500 hover:bg-red-50 font-medium disabled:opacity-50">
            Cancel JO
          </button>
        )}
        <button
          onClick={handleDownloadPdf}
          disabled={downloadingPdf || !activeJoId}
          title={activeJoId ? 'Print the saved Job Order as PDF' : 'Save the Job Order first to print it'}
          className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          {downloadingPdf ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />} Print JO
        </button>
        <button
          onClick={() => {
            setHistoryTab('log')
            document.getElementById('jo-history-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }}
          disabled={!activeJoId}
          title={activeJoId ? 'Go to this Job Order\u2019s History Log' : 'Save the Job Order first to view its history'}
          className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          <History size={13} /> View History
        </button>
      </div>
    </div>
  )
}
