'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Info,
  GripVertical,
  Plus,
  RotateCcw,
  Pencil,
  Trash2,
  Clock,
  Settings,
  Shield,
  List,
  Upload,
  ChevronDown,
  Calendar,
  Loader2,
  X,
  AlertCircle,
} from 'lucide-react'

// ─── Primitives ───────────────────────────────────────────────────────────────

const inputCls =
  'w-full h-8 px-2.5 text-xs border border-slate-300 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white'
const disabledCls =
  'w-full h-8 px-2.5 text-xs border border-slate-200 rounded text-slate-500 bg-slate-50 cursor-not-allowed'
const selectCls = `${inputCls} appearance-none cursor-pointer`

function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block text-xs text-slate-600 mb-1 font-normal">
      {children}
      {required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  )
}

function SelectWrap({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
    </div>
  )
}

function DateInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <input
        type="date"
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`${inputCls} pr-8`}
      />
      <Calendar className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
    </div>
  )
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface ProductOption {
  id: string
  product_code: string
  product_name: string
  product_family: string | null
  uom: string
}

interface WorkCenterOption {
  id: string
  wc_code: string
  wc_name: string
}

interface Operation {
  id: string             // local UUID before save, DB uuid after
  dbId?: string          // actual DB id after persisted
  seqNo: number
  opCode: string
  opName: string
  workCentreId: string
  workCentreCode: string
  stdTime: number
  setupTime: number
  qcCheckpoint: boolean
  outsource: boolean
  remarks: string
  persisted: boolean     // true = saved to DB
}

const emptyOpForm = {
  seqNo: 10,
  opCode: '',
  opName: '',
  workCentreId: '',
  workCentreCode: '',
  stdTime: 0,
  setupTime: 0,
  qcCheckpoint: false,
  outsource: false,
  remarks: '',
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function RoutingMasterNew() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editRoutingId = searchParams.get('routing_id')
  const editOpId = searchParams.get('op_id')
  const isEditMode = !!editRoutingId

  // ── Master data ─────────────────────────────────────────────────────────────
  const [products, setProducts] = useState<ProductOption[]>([])
  const [workCenters, setWorkCenters] = useState<WorkCenterOption[]>([])
  const [masterLoading, setMasterLoading] = useState(true)
  const [pageLoading, setPageLoading] = useState(isEditMode)

  const fetchMasterData = useCallback(async () => {
    setMasterLoading(true)
    try {
      const [pRes, wcRes] = await Promise.all([
        fetch('/api/admin/products'),
        fetch('/api/work-centers'),
      ])
      const pJson = await pRes.json()
      const wcJson = await wcRes.json()
      if (pJson.products) setProducts(pJson.products)
      if (wcJson.workCenters) {
        setWorkCenters(
          wcJson.workCenters.map((w: { id: string; wc_code: string; wc_name: string }) => ({
            id: w.id,
            wc_code: w.wc_code,
            wc_name: w.wc_name,
          }))
        )
      }
    } catch {
      // silently continue — dropdowns will just be empty
    } finally {
      setMasterLoading(false)
    }
  }, [])

  useEffect(() => { fetchMasterData() }, [fetchMasterData])

  // ── Edit-mode: load existing routing + operations from URL params ───────────
  // We run this after master data is ready so dropdowns can be pre-selected
  useEffect(() => {
    if (!editRoutingId || masterLoading) return
    setPageLoading(true)
    ;(async () => {
      try {
        const [rRes, opRes] = await Promise.all([
          fetch('/api/routings'),
          fetch(`/api/routings/${editRoutingId}/operations`),
        ])
        const rJson = await rRes.json()
        const opJson = await opRes.json()

        // Find the routing by id
        const routing = rJson.routings?.find((r: { id: string }) => r.id === editRoutingId)
        if (routing) {
          setRoutingId(routing.id)
          setRoutingCode(routing.routing_code)
          setProductId(routing.product_id ?? '')
          setProductCode(routing.product_code ?? '')
          setProductName(routing.product_name ?? '-')
          setProductFamily(routing.product_family ?? '-')
          setRevision(routing.revision ?? '')
          setRoutingDesc(routing.routing_desc ?? '')
          setEffectiveFrom(routing.effective_from ?? '')
          setEffectiveTo(routing.effective_to ?? '')
          setStatus(routing.status ?? 'Active')
          setPriority(routing.priority ?? 'Normal')
          setNotes(routing.notes ?? '')
          setSavedAt(routing.updated_at ? new Date(routing.updated_at).toLocaleString('en-IN') : null)
        }

        // Load operations
        if (opJson.operations) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mapped: Operation[] = opJson.operations.map((o: any) => ({
            id: o.id,
            dbId: o.id,
            seqNo: o.seq_no,
            opCode: o.operation_code,
            opName: o.operation_name,
            workCentreId: o.work_center_id ?? '',
            workCentreCode: o.work_center_code ?? '',
            stdTime: o.std_time_min ?? 0,
            setupTime: o.setup_time_min ?? 0,
            qcCheckpoint: o.qc_checkpoint ?? false,
            outsource: o.outsource ?? false,
            remarks: o.remarks ?? '',
            persisted: true,
          }))
          setOperations(mapped)

          // If op_id param is present, auto-open that operation's edit modal
          if (editOpId) {
            const targetOp = mapped.find(o => o.id === editOpId)
            if (targetOp) {
              setOpForm({
                seqNo: targetOp.seqNo,
                opCode: targetOp.opCode,
                opName: targetOp.opName,
                workCentreId: targetOp.workCentreId,
                workCentreCode: targetOp.workCentreCode,
                stdTime: targetOp.stdTime,
                setupTime: targetOp.setupTime,
                qcCheckpoint: targetOp.qcCheckpoint,
                outsource: targetOp.outsource,
                remarks: targetOp.remarks,
              })
              setEditingOp(targetOp)
              setOpError(null)
              setShowAddOpModal(true)
            }
          }
        }
      } catch {
        // silently continue
      } finally {
        setPageLoading(false)
      }
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRoutingId, editOpId, masterLoading])

  // ── Section 1: Routing Details ──────────────────────────────────────────────
  const [productId, setProductId] = useState('')
  const [productCode, setProductCode] = useState('')
  const [productName, setProductName] = useState('-')
  const [productFamily, setProductFamily] = useState('-')
  const [revision, setRevision] = useState('')
  const [routingDesc, setRoutingDesc] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState('')
  const [effectiveTo, setEffectiveTo] = useState('')
  const [status, setStatus] = useState('Active')
  const [priority, setPriority] = useState('Normal')

  const handleProductChange = (id: string) => {
    setProductId(id)
    const p = products.find(x => x.id === id)
    if (p) {
      setProductCode(p.product_code)
      setProductName(p.product_name)
      setProductFamily(p.product_family ?? '-')
    } else {
      setProductCode('')
      setProductName('-')
      setProductFamily('-')
    }
  }

  // ── Save state ───────────────────────────────────────────────────────────────
  const [routingId, setRoutingId] = useState<string | null>(null)
  const [routingCode, setRoutingCode] = useState<string | null>(null)
  const [isSavingRouting, setIsSavingRouting] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)

  // ── Section 2: Operations ──────────────────────────────────────────────────
  const [operations, setOperations] = useState<Operation[]>([])
  const [showAddOpModal, setShowAddOpModal] = useState(false)
  const [editingOp, setEditingOp] = useState<Operation | null>(null)
  const [opForm, setOpForm] = useState(emptyOpForm)
  const [opSaving, setOpSaving] = useState(false)
  const [opError, setOpError] = useState<string | null>(null)

  // drag-to-reorder
  const dragIdx = useRef<number | null>(null)
  const dragOverIdx = useRef<number | null>(null)

  const handleDragStart = (i: number) => { dragIdx.current = i }
  const handleDragEnter = (i: number) => { dragOverIdx.current = i }
  const handleDragEnd = () => {
    const from = dragIdx.current
    const to = dragOverIdx.current
    if (from === null || to === null || from === to) return
    const reordered = [...operations]
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)
    const reseq = reordered.map((op, idx) => ({ ...op, seqNo: (idx + 1) * 10 }))
    setOperations(reseq)
    dragIdx.current = null
    dragOverIdx.current = null
  }

  const openAddOp = () => {
    const nextSeq = operations.length === 0 ? 10 : Math.max(...operations.map(o => o.seqNo)) + 10
    setOpForm({ ...emptyOpForm, seqNo: nextSeq })
    setOpError(null)
    setEditingOp(null)
    setShowAddOpModal(true)
  }

  const openEditOp = (op: Operation) => {
    setOpForm({
      seqNo: op.seqNo,
      opCode: op.opCode,
      opName: op.opName,
      workCentreId: op.workCentreId,
      workCentreCode: op.workCentreCode,
      stdTime: op.stdTime,
      setupTime: op.setupTime,
      qcCheckpoint: op.qcCheckpoint,
      outsource: op.outsource,
      remarks: op.remarks,
    })
    setOpError(null)
    setEditingOp(op)
    setShowAddOpModal(true)
  }

  const saveOp = async () => {
    setOpError(null)
    if (!opForm.opCode.trim() || !opForm.opName.trim()) {
      setOpError('Operation Code and Operation Name are required.')
      return
    }

    const wc = workCenters.find(w => w.id === opForm.workCentreId)
    const wcCode = wc?.wc_code ?? opForm.workCentreCode

    // If routing is already saved to DB, persist the operation directly
    if (routingId) {
      setOpSaving(true)
      try {
        if (editingOp?.dbId) {
          // Update existing DB operation
          const res = await fetch(`/api/routings/${routingId}/operations`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              op_id: editingOp.dbId,
              seq_no: opForm.seqNo,
              operation_code: opForm.opCode,
              operation_name: opForm.opName,
              work_center_id: opForm.workCentreId || null,
              work_center_code: wcCode || null,
              std_time_min: opForm.stdTime,
              setup_time_min: opForm.setupTime,
              qc_checkpoint: opForm.qcCheckpoint,
              outsource: opForm.outsource,
              remarks: opForm.remarks,
            }),
          })
          const json = await res.json()
          if (!res.ok) { setOpError(json.error); return }
          setOperations(prev => prev.map(o =>
            o.id === editingOp.id
              ? { ...o, seqNo: opForm.seqNo, opCode: opForm.opCode, opName: opForm.opName, workCentreId: opForm.workCentreId, workCentreCode: wcCode, stdTime: opForm.stdTime, setupTime: opForm.setupTime, qcCheckpoint: opForm.qcCheckpoint, outsource: opForm.outsource, remarks: opForm.remarks }
              : o
          ))
        } else {
          // Insert new DB operation
          const res = await fetch(`/api/routings/${routingId}/operations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              seq_no: opForm.seqNo,
              operation_code: opForm.opCode,
              operation_name: opForm.opName,
              work_center_id: opForm.workCentreId || null,
              work_center_code: wcCode || null,
              std_time_min: opForm.stdTime,
              setup_time_min: opForm.setupTime,
              qc_checkpoint: opForm.qcCheckpoint,
              outsource: opForm.outsource,
              remarks: opForm.remarks,
            }),
          })
          const json = await res.json()
          if (!res.ok) { setOpError(json.error); return }
          setOperations(prev => [...prev, {
            id: json.operation.id,
            dbId: json.operation.id,
            seqNo: opForm.seqNo,
            opCode: opForm.opCode,
            opName: opForm.opName,
            workCentreId: opForm.workCentreId,
            workCentreCode: wcCode,
            stdTime: opForm.stdTime,
            setupTime: opForm.setupTime,
            qcCheckpoint: opForm.qcCheckpoint,
            outsource: opForm.outsource,
            remarks: opForm.remarks,
            persisted: true,
          }])
        }
      } catch {
        setOpError('Failed to save operation.')
        return
      } finally {
        setOpSaving(false)
      }
    } else {
      // Routing not yet saved — queue locally
      if (editingOp) {
        setOperations(prev => prev.map(o =>
          o.id === editingOp.id
            ? { ...o, seqNo: opForm.seqNo, opCode: opForm.opCode, opName: opForm.opName, workCentreId: opForm.workCentreId, workCentreCode: wcCode, stdTime: opForm.stdTime, setupTime: opForm.setupTime, qcCheckpoint: opForm.qcCheckpoint, outsource: opForm.outsource, remarks: opForm.remarks }
            : o
        ))
      } else {
        setOperations(prev => [...prev, {
          id: `local-${Date.now()}`,
          seqNo: opForm.seqNo,
          opCode: opForm.opCode,
          opName: opForm.opName,
          workCentreId: opForm.workCentreId,
          workCentreCode: wcCode,
          stdTime: opForm.stdTime,
          setupTime: opForm.setupTime,
          qcCheckpoint: opForm.qcCheckpoint,
          outsource: opForm.outsource,
          remarks: opForm.remarks,
          persisted: false,
        }])
      }
    }
    setShowAddOpModal(false)
  }

  const deleteOp = async (op: Operation) => {
    if (op.dbId && routingId) {
      const res = await fetch(`/api/routings/${routingId}/operations?op_id=${op.dbId}`, { method: 'DELETE' })
      if (!res.ok) {
        const json = await res.json()
        alert(json.error ?? 'Failed to delete operation.')
        return
      }
    }
    setOperations(prev => prev.filter(o => o.id !== op.id))
  }

  // ── Section 3: Notes & Attachments ─────────────────────────────────────────
  const [notes, setNotes] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<string[]>([])
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const names = Array.from(e.target.files).map(f => f.name)
      setFiles(prev => [...prev, ...names])
    }
  }
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const names = Array.from(e.dataTransfer.files).map(f => f.name)
    setFiles(prev => [...prev, ...names])
  }

  // ── Summary stats ─────────────────────────────────────────────────────────
  const totalOps = operations.length
  const totalStd = operations.reduce((s, o) => s + o.stdTime, 0)
  const totalSetup = operations.reduce((s, o) => s + o.setupTime, 0)
  const totalQC = operations.filter(o => o.qcCheckpoint).length

  const now = new Date().toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })

  // ── Save routing handler ──────────────────────────────────────────────────
  const handleSaveRouting = async () => {
    setSaveError(null)
    if (!effectiveFrom) {
      setSaveError('Effective From date is required.')
      return
    }
    setIsSavingRouting(true)
    try {
      let rId = routingId

      if (!rId) {
        // 1. Create routing header
        const res = await fetch('/api/routings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_code: productCode || null,
            product_id: productId || null,
            product_name: productName !== '-' ? productName : null,
            product_family: productFamily !== '-' ? productFamily : null,
            revision,
            routing_desc: routingDesc,
            effective_from: effectiveFrom || null,
            effective_to: effectiveTo || null,
            status,
            priority,
            notes,
          }),
        })
        const json = await res.json()
        if (!res.ok) { setSaveError(json.error ?? 'Failed to create routing.'); return }
        rId = json.routing_id
        setRoutingId(rId)
        setRoutingCode(json.routing_code)
        setSavedAt(new Date().toLocaleString('en-IN'))

        // 2. Persist any locally-queued operations
        for (const op of operations.filter(o => !o.persisted)) {
          const opRes = await fetch(`/api/routings/${rId}/operations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              seq_no: op.seqNo,
              operation_code: op.opCode,
              operation_name: op.opName,
              work_center_id: op.workCentreId || null,
              work_center_code: op.workCentreCode || null,
              std_time_min: op.stdTime,
              setup_time_min: op.setupTime,
              qc_checkpoint: op.qcCheckpoint,
              outsource: op.outsource,
              remarks: op.remarks,
            }),
          })
          const opJson = await opRes.json()
          if (opRes.ok) {
            setOperations(prev => prev.map(o =>
              o.id === op.id ? { ...o, dbId: opJson.operation.id, persisted: true } : o
            ))
          }
        }
      } else {
        // Routing already exists — update header
        const res = await fetch('/api/routings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: rId,
            product_code: productCode || null,
            product_id: productId || null,
            product_name: productName !== '-' ? productName : null,
            product_family: productFamily !== '-' ? productFamily : null,
            revision,
            routing_desc: routingDesc,
            effective_from: effectiveFrom || null,
            effective_to: effectiveTo || null,
            status,
            priority,
            notes,
          }),
        })
        const json = await res.json()
        if (!res.ok) { setSaveError(json.error ?? 'Failed to update routing.'); return }
        setSavedAt(new Date().toLocaleString('en-IN'))
      }

      router.push('/dashboard/routing-master')
    } catch {
      setSaveError('Network error. Please try again.')
    } finally {
      setIsSavingRouting(false)
    }
  }

  // ── Work centre dropdown change helper ────────────────────────────────────
  const handleWcChange = (wcId: string) => {
    const wc = workCenters.find(w => w.id === wcId)
    setOpForm(p => ({ ...p, workCentreId: wcId, workCentreCode: wc?.wc_code ?? '' }))
  }

  if (pageLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading routing…
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="px-6 pt-5 pb-24 space-y-5 max-w-full">

        {/* ── Page heading ──────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold text-slate-800">
            {isEditMode ? `Edit Routing${routingCode ? ` — ${routingCode}` : ''}` : 'Create New Routing'}
          </h1>
          {(masterLoading) && (
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading master data…
            </span>
          )}
        </div>

        {/* ── Save error banner ─────────────────────────────────────────────── */}
        {saveError && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded px-4 py-2.5 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {saveError}
            <button onClick={() => setSaveError(null)} className="ml-auto text-red-400 hover:text-red-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ── Saved routing code badge ──────────────────────────────────────── */}
        {routingCode && (
          <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded px-4 py-2.5 text-xs text-green-700">
            Routing saved — <span className="font-semibold">{routingCode}</span>
            {savedAt && <span className="text-green-500 ml-1">at {savedAt}</span>}
          </div>
        )}

        {/* ── 1. Routing Details ─────────────────────────────────────────────── */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-4">Routing Details</h2>

          {/* Row 1 */}
          <div className="grid grid-cols-6 gap-4 mb-4">
            <div>
              <Label required>Routing Code</Label>
              <input type="text" value={routingCode ?? 'Auto generated'} disabled className={disabledCls} />
            </div>
            <div>
              <Label>Product Code</Label>
              <input
                type="text"
                value={productCode}
                onChange={e => setProductCode(e.target.value)}
                placeholder="Enter product code"
                className={inputCls}
              />
            </div>
            <div>
              <Label required>Product</Label>
              <SelectWrap>
                <select
                  value={productId}
                  onChange={e => handleProductChange(e.target.value)}
                  className={selectCls}
                  disabled={masterLoading}
                >
                  <option value="">Select product</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id}>{p.product_name}</option>
                  ))}
                </select>
              </SelectWrap>
            </div>
            <div>
              <Label>Product Name</Label>
              <input type="text" value={productName} disabled className={disabledCls} />
            </div>
            <div>
              <Label>Product Family</Label>
              <input type="text" value={productFamily} disabled className={disabledCls} />
            </div>
            <div>
              <Label required>Revision</Label>
              <input
                type="text"
                value={revision}
                onChange={e => setRevision(e.target.value)}
                placeholder="Enter revision"
                className={inputCls}
              />
            </div>
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-5 gap-4 mb-4">
            <div className="col-span-1">
              <Label>Routing Description</Label>
              <textarea
                value={routingDesc}
                onChange={e => setRoutingDesc(e.target.value)}
                placeholder="Enter routing description"
                rows={2}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
              />
            </div>
            <div>
              <Label required>Effective From</Label>
              <DateInput value={effectiveFrom} onChange={setEffectiveFrom} />
            </div>
            <div>
              <Label>Effective To</Label>
              <DateInput value={effectiveTo} onChange={setEffectiveTo} />
            </div>
            <div>
              <Label required>Status</Label>
              <SelectWrap>
                <select value={status} onChange={e => setStatus(e.target.value)} className={selectCls}>
                  <option>Active</option>
                  <option>Inactive</option>
                  <option>Draft</option>
                  <option>Obsolete</option>
                </select>
              </SelectWrap>
            </div>
            <div>
              <Label>Priority</Label>
              <SelectWrap>
                <select value={priority} onChange={e => setPriority(e.target.value)} className={selectCls}>
                  <option>Normal</option>
                  <option>High</option>
                  <option>Low</option>
                  <option>Critical</option>
                </select>
              </SelectWrap>
            </div>
          </div>

          {/* Row 3 — Audit */}
          <div className="grid grid-cols-4 gap-4">
            <div>
              <Label>Created By</Label>
              <input type="text" value="Admin User" disabled className={disabledCls} />
            </div>
            <div>
              <Label>Created On</Label>
              <input type="text" value={savedAt ?? now} disabled className={disabledCls} />
            </div>
            <div>
              <Label>Last Updated By</Label>
              <input type="text" value={savedAt ? 'Admin User' : '-'} disabled className={disabledCls} />
            </div>
            <div>
              <Label>Last Updated On</Label>
              <input type="text" value={savedAt ?? '-'} disabled className={disabledCls} />
            </div>
          </div>
        </div>

        {/* ── 2. Operations + Notes ─────────────────────────────────────────── */}
        <div className="flex gap-4 items-start">

          {/* LEFT: Routing Operations */}
          <div className="flex-1 min-w-0 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-slate-800">Routing Operations</span>
                <Info className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <div className="flex items-center gap-2">
                <button className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <RotateCcw className="w-3.5 h-3.5" /> Reorder
                </button>
                <button
                  onClick={openAddOp}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Operation
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-white border-b border-slate-200">
                    <th className="w-8 px-3 py-2.5" />
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Seq. No.</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Operation Code</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Operation Name</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Work Centre</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Std. Time (Min)</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Setup Time (Min)</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">QC Checkpoint</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Outsource Possible</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {operations.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-16 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <svg width="64" height="72" viewBox="0 0 64 72" fill="none">
                            <rect x="8" y="10" width="48" height="58" rx="4" fill="#E2E8F0" />
                            <rect x="24" y="4" width="16" height="12" rx="3" fill="#CBD5E1" />
                            <rect x="16" y="28" width="32" height="3" rx="1.5" fill="#94A3B8" />
                            <rect x="16" y="36" width="24" height="3" rx="1.5" fill="#94A3B8" />
                            <rect x="16" y="44" width="28" height="3" rx="1.5" fill="#94A3B8" />
                            <path d="M22 27l3 3 5-6" stroke="#64748B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M22 35l3 3 5-6" stroke="#64748B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M22 43l3 3 5-6" stroke="#64748B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          <p className="text-sm font-medium text-slate-700">No operations added yet.</p>
                          <p className="text-xs text-slate-400">{'Click \'Add Operation\' to add operations to this routing.'}</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    operations.map((op, idx) => (
                      <tr
                        key={op.id}
                        draggable
                        onDragStart={() => handleDragStart(idx)}
                        onDragEnter={() => handleDragEnter(idx)}
                        onDragEnd={handleDragEnd}
                        className="border-b border-slate-100 hover:bg-slate-50 cursor-grab"
                      >
                        <td className="px-3 py-2.5 text-slate-400">
                          <GripVertical className="w-3.5 h-3.5" />
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 font-medium">{op.seqNo}</td>
                        <td className="px-3 py-2.5 text-slate-700">{op.opCode}</td>
                        <td className="px-3 py-2.5 text-slate-700">{op.opName}</td>
                        <td className="px-3 py-2.5 text-slate-700">{op.workCentreCode || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-700">{op.stdTime}</td>
                        <td className="px-3 py-2.5 text-slate-700">{op.setupTime}</td>
                        <td className="px-3 py-2.5 text-slate-600">{op.qcCheckpoint ? 'Yes' : 'No'}</td>
                        <td className="px-3 py-2.5 text-slate-600">{op.outsource ? 'Yes' : 'No'}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <button onClick={() => openEditOp(op)} className="text-blue-500 hover:text-blue-700 p-0.5 rounded hover:bg-blue-50">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => deleteOp(op)} className="text-red-500 hover:text-red-700 p-0.5 rounded hover:bg-red-50">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT: Notes & Attachments */}
          <div className="w-72 flex-shrink-0 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-800">Notes &amp; Attachments</h2>
            <div>
              <Label>Notes</Label>
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Enter any notes about this routing"
                rows={5}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
              />
            </div>
            {/* <div>
              <Label>Attachments</Label>
              <div
                onDragOver={e => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="border border-dashed border-slate-300 rounded-lg px-4 py-6 flex flex-col items-center gap-2 cursor-pointer hover:bg-slate-50 transition-colors"
              >
                <Upload className="w-8 h-8 text-slate-400" />
                <p className="text-xs text-slate-500">Drag and drop files here</p>
                <p className="text-xs text-slate-400">or</p>
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); fileInputRef.current?.click() }}
                  className="px-4 py-1.5 border border-slate-300 rounded text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Browse Files
                </button>
                <p className="text-[10px] text-slate-400 text-center">(Max file size: 10MB. Allowed types: PDF, JPG, PNG, DOCX)</p>
              </div>
              <input ref={fileInputRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.docx" onChange={handleFileChange} className="hidden" />
              {files.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {files.map((f, i) => (
                    <li key={i} className="text-xs text-slate-600 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 flex-shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
              )}
            </div> */}
          </div>
        </div>

        {/* ── 3. Routing Summary ─────────────────────────────────────────────── */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-sm font-semibold text-slate-800">Routing Summary</h2>
            <span className="text-xs text-slate-400">(Will be calculated after adding operations)</span>
          </div>
          <div className="grid grid-cols-4 gap-4">
            <div className="flex items-center gap-3 bg-slate-50 rounded-lg p-4">
              <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                <List className="text-blue-600" style={{ width: 18, height: 18 }} />
              </div>
              <div>
                <p className="text-xs text-slate-500 leading-tight">Total Operations</p>
                <p className="text-xl font-bold text-slate-800 leading-tight">{totalOps}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 bg-slate-50 rounded-lg p-4">
              <div className="w-9 h-9 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                <Clock className="text-green-600" style={{ width: 18, height: 18 }} />
              </div>
              <div>
                <p className="text-xs text-slate-500 leading-tight">Total Standard Time</p>
                <p className="text-xl font-bold text-slate-800 leading-tight">{totalStd} <span className="text-sm font-semibold">Min</span></p>
              </div>
            </div>
            <div className="flex items-center gap-3 bg-slate-50 rounded-lg p-4">
              <div className="w-9 h-9 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
                <Settings className="text-orange-500" style={{ width: 18, height: 18 }} />
              </div>
              <div>
                <p className="text-xs text-slate-500 leading-tight">Total Setup Time</p>
                <p className="text-xl font-bold text-slate-800 leading-tight">{totalSetup} <span className="text-sm font-semibold">Min</span></p>
              </div>
            </div>
            <div className="flex items-center gap-3 bg-slate-50 rounded-lg p-4">
              <div className="w-9 h-9 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                <Shield className="text-purple-600" style={{ width: 18, height: 18 }} />
              </div>
              <div>
                <p className="text-xs text-slate-500 leading-tight">QC Checkpoints</p>
                <p className="text-xl font-bold text-slate-800 leading-tight">{totalQC}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Sticky Bottom Bar ─────────────────────────────────────────────────── */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-end gap-3 z-30">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={isSavingRouting}
          className="px-5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 transition-colors"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" strokeWidth="2" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4" />
          </svg>
          Deactivate Routing
        </button>
        <button
          type="button"
          onClick={handleSaveRouting}
          disabled={isSavingRouting}
          className="flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors disabled:opacity-60"
        >
          {isSavingRouting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          Save Routing
        </button>
      </div>

      {/* ── Add / Edit Operation Modal ────────────────────────────────────────── */}
      {showAddOpModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg p-6">
            <h3 className="text-sm font-bold text-slate-800 mb-4">
              {editingOp ? 'Edit Operation' : 'Add Operation'}
            </h3>
            <div className="space-y-3">
              {/* Row 1: Seq No + Op Code */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label required>Sequence No.</Label>
                  <input
                    type="number"
                    value={opForm.seqNo}
                    onChange={e => setOpForm(p => ({ ...p, seqNo: parseInt(e.target.value) || 10 }))}
                    min="1"
                    step="10"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label required>Operation Code</Label>
                  <input
                    value={opForm.opCode}
                    onChange={e => setOpForm(p => ({ ...p, opCode: e.target.value }))}
                    placeholder="e.g. OP-10"
                    className={inputCls}
                  />
                </div>
              </div>
              {/* Row 2: Op Name */}
              <div>
                <Label required>Operation Name</Label>
                <input
                  value={opForm.opName}
                  onChange={e => setOpForm(p => ({ ...p, opName: e.target.value }))}
                  placeholder="e.g. Turning"
                  className={inputCls}
                />
              </div>
              {/* Row 3: Work Centre dropdown */}
              <div>
                <Label>Work Centre</Label>
                <SelectWrap>
                  <select
                    value={opForm.workCentreId}
                    onChange={e => handleWcChange(e.target.value)}
                    className={selectCls}
                    disabled={masterLoading}
                  >
                    <option value="">— Select work centre —</option>
                    {workCenters.map(wc => (
                      <option key={wc.id} value={wc.id}>
                        {wc.wc_code} — {wc.wc_name}
                      </option>
                    ))}
                  </select>
                </SelectWrap>
              </div>
              {/* Row 4: Std Time + Setup Time */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Std. Time (Min)</Label>
                  <input
                    type="number"
                    value={opForm.stdTime}
                    onChange={e => setOpForm(p => ({ ...p, stdTime: parseFloat(e.target.value) || 0 }))}
                    min="0"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label>Setup Time (Min)</Label>
                  <input
                    type="number"
                    value={opForm.setupTime}
                    onChange={e => setOpForm(p => ({ ...p, setupTime: parseFloat(e.target.value) || 0 }))}
                    min="0"
                    className={inputCls}
                  />
                </div>
              </div>
              {/* Row 5: Remarks */}
              <div>
                <Label>Remarks</Label>
                <input
                  value={opForm.remarks}
                  onChange={e => setOpForm(p => ({ ...p, remarks: e.target.value }))}
                  placeholder="Optional remarks"
                  className={inputCls}
                />
              </div>
              {/* Row 6: Checkboxes */}
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={opForm.qcCheckpoint}
                    onChange={e => setOpForm(p => ({ ...p, qcCheckpoint: e.target.checked }))}
                    className="w-3.5 h-3.5 text-blue-600 rounded"
                  />
                  QC Checkpoint
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={opForm.outsource}
                    onChange={e => setOpForm(p => ({ ...p, outsource: e.target.checked }))}
                    className="w-3.5 h-3.5 text-blue-600 rounded"
                  />
                  Outsource Possible
                </label>
              </div>
              {opError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{opError}</p>
              )}
            </div>
            <div className="flex gap-2 mt-5">
              <button
                onClick={saveOp}
                disabled={opSaving}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded disabled:opacity-60"
              >
                {opSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingOp ? 'Save Changes' : 'Add Operation'}
              </button>
              <button
                onClick={() => { setShowAddOpModal(false); setOpError(null) }}
                className="flex-1 py-2 border border-slate-300 text-slate-700 text-xs font-medium rounded hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
