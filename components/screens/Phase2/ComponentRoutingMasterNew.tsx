'use client'

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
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
  ChevronDown,
  Calendar,
  Loader2,
  X,
  AlertCircle,
  ChevronUp,
} from 'lucide-react'
import {
  isEligibleRoutingComponent,
  isActiveOperationStatus,
  isActiveWorkCentre,
  workCentreAllowsOperation,
} from '@/lib/component-routing-rules'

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

interface ComponentOption {
  id: string
  item_code: string
  item_name: string
  item_type_name: string | null
  status: string | null
  fulfillment_name: string | null
}

interface WorkCenterOption {
  id: string
  wc_code: string
  wc_name: string
  status: string | null
  record_mode: string | null
  allowed_operations: string | null
}

interface OperationMasterOption {
  id: string
  operation_code: string
  operation_name: string
  status: string | null
}

interface Operation {
  id: string             // local UUID before save, DB uuid after
  dbId?: string          // actual DB id after persisted
  seqNo: number
  opMasterId: string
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
  opMasterId: '',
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

export function ComponentRoutingMasterNew() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editRoutingId = searchParams.get('routing_id')
  const editOpId = searchParams.get('op_id')
  const isEditMode = !!editRoutingId

  // ── Master data ─────────────────────────────────────────────────────────────
  const [components, setComponents] = useState<ComponentOption[]>([])
  const [workCenters, setWorkCenters] = useState<WorkCenterOption[]>([])
  const [operationMasters, setOperationMasters] = useState<OperationMasterOption[]>([])
  const [masterLoading, setMasterLoading] = useState(true)
  const [pageLoading, setPageLoading] = useState(isEditMode)

  const fetchMasterData = useCallback(async () => {
    setMasterLoading(true)
    try {
      const [cRes, wcRes, opRes] = await Promise.all([
        fetch('/api/inventory/items'),
        fetch('/api/work-centers'),
        fetch('/api/admin/operations'),
      ])
      const cJson = await cRes.json()
      const wcJson = await wcRes.json()
      const opJson = await opRes.json()
      if (cJson.items) {
        setComponents(
          cJson.items.map((it: { id: string; item_code: string; item_name: string; item_type_name: string | null; status?: string | null; fulfillment_name?: string | null }) => ({
            id: it.id,
            item_code: it.item_code,
            item_name: it.item_name,
            item_type_name: it.item_type_name,
            status: it.status ?? null,
            fulfillment_name: it.fulfillment_name ?? null,
          }))
        )
      }
      if (wcJson.workCenters) {
        setWorkCenters(
          wcJson.workCenters.map((w: { id: string; wc_code: string; wc_name: string; status?: string | null; record_mode?: string | null; allowed_operations?: string | null }) => ({
            id: w.id,
            wc_code: w.wc_code,
            wc_name: w.wc_name,
            status: w.status ?? null,
            record_mode: w.record_mode ?? null,
            allowed_operations: w.allowed_operations ?? null,
          }))
        )
      }
      const opRows = opJson.operations ?? opJson.data ?? []
      if (Array.isArray(opRows)) {
        setOperationMasters(
          opRows.map((o: { id: string; operation_code: string; operation_name: string; status?: string | null }) => ({
            id: o.id,
            operation_code: o.operation_code,
            operation_name: o.operation_name,
            status: o.status ?? null,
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
          fetch('/api/component-routings'),
          fetch(`/api/component-routings/${editRoutingId}/operations`),
        ])
        const rJson = await rRes.json()
        const opJson = await opRes.json()

        // Find the routing by id
        const routing = rJson.routings?.find((r: { id: string }) => r.id === editRoutingId)
        if (routing) {
          setRoutingId(routing.id)
          setRoutingCode(routing.routing_code)
          setComponentId(routing.component_id ?? '')
          setComponentCode(routing.component_code ?? '')
          setComponentName(routing.component_name ?? '-')
          setComponentCategory(routing.component_category ?? '-')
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
            opMasterId: o.operation_master_id ?? '',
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
                opMasterId: targetOp.opMasterId,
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
  const [componentId, setComponentId] = useState('')
  const [componentCode, setComponentCode] = useState('')
  const [componentName, setComponentName] = useState('-')
  const [componentCategory, setComponentCategory] = useState('-')
  const [revision, setRevision] = useState('')
  const [routingDesc, setRoutingDesc] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState('')
  const [effectiveTo, setEffectiveTo] = useState('')
  const [status, setStatus] = useState('Active')
  const [priority, setPriority] = useState('Normal')

  const handleComponentChange = (id: string) => {
    setComponentId(id)
    const c = components.find(x => x.id === id)
    if (c) {
      setComponentCode(c.item_code)
      setComponentName(c.item_name)
      setComponentCategory(c.item_type_name ?? '-')
    } else {
      setComponentCode('')
      setComponentName('-')
      setComponentCategory('-')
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

  // Sequence is only written to the database on an explicit Save Routing.
  const [orderDirty, setOrderDirty] = useState(false)

  const eligibleComponents = useMemo(() => {
    const list = components.filter(isEligibleRoutingComponent)
    // Keep an already-saved component visible when editing even if it is no longer eligible.
    if (componentId && !list.some(c => c.id === componentId)) {
      const current = components.find(c => c.id === componentId)
      if (current) return [current, ...list]
    }
    return list
  }, [components, componentId])

  const selectedMaster = operationMasters.find(m => m.id === opForm.opMasterId)
  const activeOperationMasters = useMemo(() => {
    const list = operationMasters.filter(m => isActiveOperationStatus(m.status))
    if (editingOp?.opMasterId && !list.some(m => m.id === editingOp.opMasterId)) {
      const current = operationMasters.find(m => m.id === editingOp.opMasterId)
      if (current) return [current, ...list]
    }
    return list
  }, [operationMasters, editingOp])

  const eligibleWorkCentres = useMemo(() => {
    if (!selectedMaster) return []
    return workCenters.filter(w => isActiveWorkCentre(w) && workCentreAllowsOperation(w, selectedMaster.operation_code))
  }, [workCenters, selectedMaster])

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
    setOperations(reordered.map((op, idx) => ({ ...op, seqNo: idx + 1 })))
    setOrderDirty(true)
    dragIdx.current = null
    dragOverIdx.current = null
  }

  const moveOp = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= operations.length) return
    const reordered = [...operations]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    setOperations(reordered.map((op, idx) => ({ ...op, seqNo: idx + 1 })))
    setOrderDirty(true)
  }

  const openAddOp = () => {
    setOpForm({ ...emptyOpForm })
    setOpError(null)
    setEditingOp(null)
    setShowAddOpModal(true)
  }

  const openEditOp = (op: Operation) => {
    setOpForm({
      opMasterId: op.opMasterId,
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

    if (!opForm.opMasterId) {
      setOpError('Select an Operation from Operations Master.')
      return
    }
    const master = operationMasters.find(m => m.id === opForm.opMasterId)
    if (!master) {
      setOpError('The selected Operation was not found in Operations Master.')
      return
    }
    if (!opForm.workCentreId) {
      setOpError('Select a Work Centre for this operation.')
      return
    }

    // An older saved operation that is now Inactive / unmapped may be kept as-is; any new choice must be eligible.
    const opChanged = !editingOp || editingOp.opMasterId !== opForm.opMasterId
    const wcChanged = !editingOp || editingOp.workCentreId !== opForm.workCentreId
    if (opChanged && !isActiveOperationStatus(master.status)) {
      setOpError(`Operation ${master.operation_code} is not Active and cannot be selected.`)
      return
    }
    if ((opChanged || wcChanged) && !eligibleWorkCentres.some(w => w.id === opForm.workCentreId)) {
      setOpError('The selected Work Centre is not Active or does not allow this operation. Choose a mapped Work Centre.')
      return
    }

    const wc = workCenters.find(w => w.id === opForm.workCentreId)
    const wcCode = wc?.wc_code ?? opForm.workCentreCode
    const fields = {
      opMasterId: master.id,
      opCode: master.operation_code,
      opName: master.operation_name,
      workCentreId: opForm.workCentreId,
      workCentreCode: wcCode,
      stdTime: opForm.stdTime,
      setupTime: opForm.setupTime,
      qcCheckpoint: opForm.qcCheckpoint,
      outsource: opForm.outsource,
      remarks: opForm.remarks,
    }
    const payload = {
      operation_master_id: fields.opMasterId,
      work_center_id: fields.workCentreId,
      std_time_min: fields.stdTime,
      setup_time_min: fields.setupTime,
      qc_checkpoint: fields.qcCheckpoint,
      outsource: fields.outsource,
      remarks: fields.remarks,
    }
    const nextSeq = Math.max(0, operations.length, ...operations.map(o => o.seqNo)) + 1

    // If routing is already saved to DB, persist the operation directly
    if (routingId) {
      setOpSaving(true)
      try {
        if (editingOp?.dbId) {
          const res = await fetch(`/api/component-routings/${routingId}/operations`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ op_id: editingOp.dbId, ...payload }),
          })
          const json = await res.json()
          if (!res.ok) { setOpError(json.error); return }
          setOperations(prev => prev.map(o => (o.id === editingOp.id ? { ...o, ...fields } : o)))
        } else {
          const res = await fetch(`/api/component-routings/${routingId}/operations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ seq_no: nextSeq, ...payload }),
          })
          const json = await res.json()
          if (!res.ok) { setOpError(json.error); return }
          setOperations(prev => [...prev, {
            id: json.operation.id,
            dbId: json.operation.id,
            seqNo: nextSeq,
            ...fields,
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
        setOperations(prev => prev.map(o => (o.id === editingOp.id ? { ...o, ...fields } : o)))
      } else {
        setOperations(prev => [...prev, {
          id: `local-${Date.now()}`,
          seqNo: nextSeq,
          ...fields,
          persisted: false,
        }])
      }
    }
    setShowAddOpModal(false)
  }

  const deleteOp = async (op: Operation) => {
    if (op.dbId && routingId) {
      const res = await fetch(`/api/component-routings/${routingId}/operations?op_id=${op.dbId}`, { method: 'DELETE' })
      if (!res.ok) {
        const json = await res.json()
        alert(json.error ?? 'Failed to delete operation.')
        return
      }
    }
    setOperations(prev => prev.filter(o => o.id !== op.id).map((o, idx) => ({ ...o, seqNo: idx + 1 })))
    setOrderDirty(true)
  }

  // ── Section 3: Notes ────────────────────────────────────────────────────────
  const [notes, setNotes] = useState('')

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
    if (!routingId && !componentId) {
      setSaveError('Select a Component from Inventory.')
      return
    }
    if (!effectiveFrom) {
      setSaveError('Effective From date is required.')
      return
    }
    setIsSavingRouting(true)
    try {
      let rId = routingId

      const headerBody = {
        component_code: componentCode || null,
        component_id: componentId || null,
        component_name: componentName !== '-' ? componentName : null,
        component_category: componentCategory !== '-' ? componentCategory : null,
        revision,
        routing_desc: routingDesc,
        effective_from: effectiveFrom || null,
        effective_to: effectiveTo || null,
        status,
        priority,
        notes,
      }

      if (!rId) {
        // 1. Create routing header
        const res = await fetch('/api/component-routings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(headerBody),
        })
        const json = await res.json()
        if (!res.ok) { setSaveError(json.error ?? 'Failed to create component routing.'); return }
        rId = json.routing_id
        setRoutingId(rId)
        setRoutingCode(json.routing_code)
        setSavedAt(new Date().toLocaleString('en-IN'))
      } else {
        // Routing already exists — update header
        const res = await fetch('/api/component-routings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: rId, ...headerBody }),
        })
        const json = await res.json()
        if (!res.ok) { setSaveError(json.error ?? 'Failed to update component routing.'); return }
        setSavedAt(new Date().toLocaleString('en-IN'))
      }

      // 2. Persist queued operations and write the on-screen order (1, 2, 3 …) for this deliberate save.
      const failures: string[] = []
      for (let i = 0; i < operations.length; i++) {
        const op = operations[i]
        const position = i + 1
        if (!op.persisted) {
          const opRes = await fetch(`/api/component-routings/${rId}/operations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              seq_no: position,
              operation_master_id: op.opMasterId,
              work_center_id: op.workCentreId || null,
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
              o.id === op.id ? { ...o, dbId: opJson.operation.id, persisted: true, seqNo: position } : o
            ))
          } else {
            failures.push(`${op.opCode}: ${opJson.error ?? 'could not be saved'}`)
          }
        } else if (orderDirty || op.seqNo !== position) {
          const opRes = await fetch(`/api/component-routings/${rId}/operations`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ op_id: op.dbId, seq_no: position }),
          })
          if (opRes.ok) {
            setOperations(prev => prev.map(o => (o.id === op.id ? { ...o, seqNo: position } : o)))
          } else {
            const opJson = await opRes.json().catch(() => ({}))
            failures.push(`${op.opCode}: ${opJson.error ?? 'sequence could not be saved'}`)
          }
        }
      }
      if (failures.length > 0) {
        setSaveError(`Routing saved, but some operations were not saved — ${failures.join('; ')}. Fix them and save again.`)
        return
      }

      router.push('/dashboard/component-routing-master')
    } catch {
      setSaveError('Network error. Please try again.')
    } finally {
      setIsSavingRouting(false)
    }
  }

  // ── Work centre dropdown change helper ────────────────────────────────────
  const handleOpChange = (masterId: string) => {
    const m = operationMasters.find(x => x.id === masterId)
    // Work Centre choices depend on the Operation, so clear a previously chosen one.
    setOpForm(p => ({
      ...p,
      opMasterId: masterId,
      opCode: m?.operation_code ?? '',
      opName: m?.operation_name ?? '',
      workCentreId: '',
      workCentreCode: '',
    }))
  }

  const handleWcChange = (wcId: string) => {
    const wc = workCenters.find(w => w.id === wcId)
    setOpForm(p => ({ ...p, workCentreId: wcId, workCentreCode: wc?.wc_code ?? '' }))
  }

  if (pageLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading component routing…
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
            {isEditMode ? `Edit Component Routing${routingCode ? ` — ${routingCode}` : ''}` : 'Create New Component Routing'}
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
            Component routing saved — <span className="font-semibold">{routingCode}</span>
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
              <Label>Component Code</Label>
              <input
                type="text"
                value={componentCode || '-'}
                disabled
                className={disabledCls}
              />
            </div>
            <div>
              <Label required>Component</Label>
              <SelectWrap>
                <select
                  value={componentId}
                  onChange={e => handleComponentChange(e.target.value)}
                  className={selectCls}
                  disabled={masterLoading}
                >
                  <option value="">Select component</option>
                  {eligibleComponents.map(c => (
                    <option key={c.id} value={c.id}>{c.item_code} — {c.item_name}</option>
                  ))}
                </select>
              </SelectWrap>
            </div>
            <div>
              <Label>Component Name</Label>
              <input type="text" value={componentName} disabled className={disabledCls} />
            </div>
            <div>
              <Label>Component Category</Label>
              <input type="text" value={componentCategory} disabled className={disabledCls} />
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
                            <button
                              type="button"
                              onClick={() => moveOp(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move operation up"
                              className="text-slate-500 hover:text-slate-800 p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveOp(idx, 1)}
                              disabled={idx === operations.length - 1}
                              aria-label="Move operation down"
                              className="text-slate-500 hover:text-slate-800 p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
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

          {/* RIGHT: Notes */}
          <div className="w-72 flex-shrink-0 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-800">Notes</h2>
            <div>
              <Label>Notes</Label>
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Enter any notes about this component routing"
                rows={5}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
              />
            </div>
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

      {/* ── Add / Edit Operation Modal ──────────────────────────────────────────── */}
      {showAddOpModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg p-6">
            <h3 className="text-sm font-bold text-slate-800 mb-4">
              {editingOp ? 'Edit Operation' : 'Add Operation'}
            </h3>
            <div className="space-y-3">
              {/* Row 1: Operation (from Operations Master) */}
              <div>
                <Label required>Operation</Label>
                <SelectWrap>
                  <select
                    value={opForm.opMasterId}
                    onChange={e => handleOpChange(e.target.value)}
                    className={selectCls}
                    disabled={masterLoading}
                  >
                    <option value="">— Select operation —</option>
                    {activeOperationMasters.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.operation_code} — {m.operation_name}
                      </option>
                    ))}
                  </select>
                </SelectWrap>
              </div>
              {/* Row 2: Op Code + Op Name (read-only, from Operations Master) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Operation Code</Label>
                  <input value={opForm.opCode || '-'} disabled className={disabledCls} />
                </div>
                <div>
                  <Label>Operation Name</Label>
                  <input value={opForm.opName || '-'} disabled className={disabledCls} />
                </div>
              </div>
              {/* Row 3: Work Centre dropdown (only Active centres that allow the Operation) */}
              <div>
                <Label required>Work Centre</Label>
                <SelectWrap>
                  <select
                    value={opForm.workCentreId}
                    onChange={e => handleWcChange(e.target.value)}
                    className={selectCls}
                    disabled={masterLoading || !opForm.opMasterId}
                  >
                    <option value="">
                      {opForm.opMasterId ? '— Select work centre —' : '— Select an operation first —'}
                    </option>
                    {opForm.workCentreId && !eligibleWorkCentres.some(w => w.id === opForm.workCentreId) && (() => {
                      const cur = workCenters.find(w => w.id === opForm.workCentreId)
                      return cur ? (
                        <option key={cur.id} value={cur.id}>{cur.wc_code} — {cur.wc_name}</option>
                      ) : null
                    })()}
                    {eligibleWorkCentres.map(wc => (
                      <option key={wc.id} value={wc.id}>
                        {wc.wc_code} — {wc.wc_name}
                      </option>
                    ))}
                  </select>
                </SelectWrap>
                {opForm.opMasterId && eligibleWorkCentres.length === 0 && (
                  <p className="mt-1 text-[11px] text-amber-600">
                    No Active Work Centre allows this operation. Add it to a Work Centre&apos;s Allowed Operations first.
                  </p>
                )}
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
