'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Info, Calendar, Upload, ChevronDown, Plus, X, Loader2, ArrowLeft, AlertCircle } from 'lucide-react'
import { WorkCentreOperationMultiSelect, parseOperationCodes, joinOperationCodes, type OperationChoice } from './WorkCentreOperationMultiSelect'

// ─── Reusable primitives (identical to WorkCenterNew) ────────────────────────

function SectionCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-white border border-slate-200 rounded-lg p-5 ${className}`}>{children}</div>
}

function SectionTitle({ number, title, optional }: { number: number; title: string; optional?: boolean }) {
  return (
    <h2 className="text-sm font-semibold text-slate-800 mb-4">
      <span className="text-slate-800">{number}. {title}</span>
      {optional && <span className="text-slate-400 font-normal ml-1">(Optional)</span>}
    </h2>
  )
}

function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block text-xs text-slate-500 mb-1">
      {children}{required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  )
}

const inputCls = 'w-full h-8 px-2.5 text-xs border border-slate-300 rounded text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white'
const selectCls = `${inputCls} appearance-none pr-7 cursor-pointer`
const disabledInputCls = 'w-full h-8 px-2.5 text-xs border border-slate-200 rounded text-slate-500 bg-slate-50'

function SelectField({ label, placeholder, required, options = [], value, onChange }: {
  label: string; placeholder: string; required?: boolean
  options?: { label: string; value: string }[]
  value: string; onChange: (v: string) => void
}) {
  return (
    <div>
      <Label required={required}>{label}</Label>
      <div className="relative">
        <select value={value} onChange={e => onChange(e.target.value)} className={selectCls}>
          <option value="">{placeholder}</option>
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
      </div>
    </div>
  )
}

function InputField({ label, placeholder, required, value, onChange, type = 'text', disabled, icon }: {
  label: string; placeholder: string; required?: boolean
  value: string; onChange?: (v: string) => void
  type?: string; disabled?: boolean; icon?: React.ReactNode
}) {
  return (
    <div>
      <Label required={required}>{label}</Label>
      <div className="relative">
        <input
          type={type} placeholder={placeholder} value={value}
          onChange={e => onChange?.(e.target.value)} disabled={disabled}
          className={disabled ? disabledInputCls : inputCls}
        />
        {icon && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">{icon}</span>}
      </div>
    </div>
  )
}

function DateField({ label, required, value, onChange }: {
  label: string; required?: boolean; value: string; onChange: (v: string) => void
}) {
  return (
    <div>
      <Label required={required}>{label}</Label>
      <div className="relative">
        <input type="date" value={value} onChange={e => onChange(e.target.value)} className={`${inputCls} pr-8`} />
        <Calendar className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
      </div>
    </div>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <button type="button" onClick={() => onChange(!value)}
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${value ? 'bg-blue-500' : 'bg-slate-300'}`}>
        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${value ? 'translate-x-4' : 'translate-x-1'}`} />
      </button>
      <p className={`text-xs mt-0.5 ${value ? 'text-blue-600 font-medium' : 'text-slate-500'}`}>{value ? 'Yes' : label}</p>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function WorkCenterEdit({ id }: { id: string }) {
  const router = useRouter()

  // ── Page loading state ───────────────────────────────────────────────────────
  const [pageLoading, setPageLoading] = useState(true)
  const [pageError, setPageError] = useState<string | null>(null)

  // ── Master data ──────────────────────────────────────────────────────────────
  const [departments, setDepartments] = useState<{ label: string; value: string }[]>([])
  const [users, setUsers] = useState<{ label: string; value: string }[]>([])
  const [operations, setOperations] = useState<OperationChoice[]>([])
  const [productFamilies, setProductFamilies] = useState<{ label: string; value: string }[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [wcCode, setWcCode] = useState('')

  // ── 1. Basic Information ─────────────────────────────────────────────────────
  const [wcName, setWcName] = useState('')
  const [shortName, setShortName] = useState('')
  const [description, setDescription] = useState('')
  const [department, setDepartment] = useState('')
  const [category, setCategory] = useState('')
  const [categories, setCategories] = useState<string[]>(['Machining', 'Welding', 'Assembly', 'Testing', 'QC', 'Packaging', 'Maintenance'])
  const [showAddCategory, setShowAddCategory] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [location, setLocation] = useState('')
  const [status, setStatus] = useState('Active')

  // ── 2. Ownership ─────────────────────────────────────────────────────────────
  const [deptHead, setDeptHead] = useState('')
  const [supervisor, setSupervisor] = useState('')
  const [shiftIncharge, setShiftIncharge] = useState('')
  const [primaryOperator, setPrimaryOperator] = useState('')
  const [backupOperator, setBackupOperator] = useState('')

  // ── 3. Capacity Planning ──────────────────────────────────────────────────────
  const [capacityPerShift, setCapacityPerShift] = useState('8.00')
  const [numShifts, setNumShifts] = useState('1')
  const [workingDays, setWorkingDays] = useState('6')
  const capacityPerDay = (parseFloat(capacityPerShift) || 0) * (parseInt(numShifts) || 1)
  const [monthlyCapacity, setMonthlyCapacity] = useState('')
  const [efficiencyTarget, setEfficiencyTarget] = useState('')
  const [oeeTarget, setOeeTarget] = useState('')

  // ── 4. Machine Details ───────────────────────────────────────────────────────
  const [machineCode, setMachineCode] = useState('')
  const [machineName, setMachineName] = useState('')
  const [machineType, setMachineType] = useState('')
  const [make, setMake] = useState('')
  const [model, setModel] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [installationDate, setInstallationDate] = useState('')
  const [machineCapacity, setMachineCapacity] = useState('')
  const [machineStatus, setMachineStatus] = useState('')

  // ── 5. Operation Mapping ─────────────────────────────────────────────────────
  const [allowedOps, setAllowedOps] = useState<string[]>([])
  const [selectedFamily, setSelectedFamily] = useState('')
  const [materials, setMaterials] = useState('')
  const [criticalJobs, setCriticalJobs] = useState(false)
  const [reworkJobs, setReworkJobs] = useState(false)

  // ── 6. Costing ────────────────────────────────────────────��──────────────────
  const [machineHourRate, setMachineHourRate] = useState('')
  const [labourHourRate, setLabourHourRate] = useState('')
  const [setupCost, setSetupCost] = useState('')
  const [powerCostPerHour, setPowerCostPerHour] = useState('')
  const [overheadCostPerHour, setOverheadCostPerHour] = useState('')
  const [outsourceBenchmark, setOutsourceBenchmark] = useState('')

  // ── 7. Scheduling Rules ──────────────────────────────────────────────────────
  const [canSchedule, setCanSchedule] = useState(true)
  const [allowParallel, setAllowParallel] = useState(true)
  const [maxConcurrent, setMaxConcurrent] = useState('1')
  const [allowOvertime, setAllowOvertime] = useState(false)
  const [allowOutsourcing, setAllowOutsourcing] = useState(false)
  const [bottleneck, setBottleneck] = useState(false)

  // ── 8. Quality ───────────────────────────────────────────────────────────────
  const [qcCheckpoint, setQcCheckpoint] = useState(true)
  const [inspectionEquipment, setInspectionEquipment] = useState(true)
  const [calibrationRequired, setCalibrationRequired] = useState(true)
  const [specialInspection, setSpecialInspection] = useState('')
  const [controlPlan, setControlPlan] = useState('')

  // ── 9. Maintenance ───────────────────────────────────────────────────────────
  const [preventiveMaint, setPreventiveMaint] = useState('')
  const [maintFrequency, setMaintFrequency] = useState('')
  const [lastMaintDate, setLastMaintDate] = useState('')
  const [nextMaintDate, setNextMaintDate] = useState('')
  const [amcAvailable, setAmcAvailable] = useState('')
  const [maintVendor, setMaintVendor] = useState('')

  // ── 10. Safety ───────────────────────────────────────────────────────────────
  const [ppeRequired, setPpeRequired] = useState('')
  const [safetySop, setSafetySop] = useState('')
  const [specialProcess, setSpecialProcess] = useState('')
  const [certifiedOperator, setCertifiedOperator] = useState('')
  const [riskCategory, setRiskCategory] = useState('')

  // ── 12. Integration Settings ─────────────────────────────────────────────────
  const [defaultRoutingOps, setDefaultRoutingOps] = useState('')
  const [defaultDept, setDefaultDept] = useState('')
  const [defaultChecklist, setDefaultChecklist] = useState('')
  const [autoAssignSupervisor, setAutoAssignSupervisor] = useState(true)
  const [autoCreateMaintAlerts, setAutoCreateMaintAlerts] = useState(true)
  const [autoCreateCalibAlerts, setAutoCreateCalibAlerts] = useState(true)

  // ── Save state ───────────────────────────────────────────────────────────────
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)

  // ── Fetch master data ────────────────────────────────────────────────────────
  const fetchMasterData = useCallback(async () => {
    setDataLoading(true)
    try {
      const [dRes, uRes, opRes, prRes] = await Promise.all([
        fetch('/api/admin/departments'),
        fetch('/api/admin/users'),
        fetch('/api/admin/operations'),
        fetch('/api/admin/products'),
      ])
      const [dJson, uJson, opJson, prJson] = await Promise.all([dRes.json(), uRes.json(), opRes.json(), prRes.json()])
      if (dJson.departments) setDepartments(dJson.departments.map((d: { name: string }) => ({ label: d.name, value: d.name })))
      if (uJson.users) setUsers(uJson.users.map((u: { name: string; email: string }) => ({ label: u.name || u.email, value: u.name || u.email })))
      if (opJson.operations) setOperations(opJson.operations.map((o: { operation_code: string; operation_name: string; status: string }) => ({ code: o.operation_code, name: o.operation_name, status: o.status })))
      if (prJson.products) {
        const families = [...new Set(prJson.products.map((p: { product_family: string }) => p.product_family).filter(Boolean))] as string[]
        setProductFamilies(families.map(f => ({ label: f, value: f })))
      }
    } catch { /* silently continue */ }
    finally { setDataLoading(false) }
  }, [])

  // ── Fetch existing work center and pre-populate ──────────────────────────────
  useEffect(() => {
    Promise.all([
      fetch(`/api/work-centers/${id}`).then(r => r.json()),
      fetchMasterData(),
    ]).then(([j]) => {
      if (j.error) { setPageError(j.error); return }
      const r = j.workCenter
      setWcCode(r.wc_code || '')
      setWcName(r.wc_name || '')
      setShortName(r.short_name || '')
      setDescription(r.description || '')
      setDepartment(r.department || '')
      setCategory(r.category || '')
      setLocation(r.location || '')
      setStatus(r.status || 'Active')
      setDeptHead(r.dept_head || '')
      setSupervisor(r.supervisor || '')
      setShiftIncharge(r.shift_incharge || '')
      setPrimaryOperator(r.primary_operator || '')
      setBackupOperator(r.backup_operator || '')
      setCapacityPerShift(r.capacity_per_shift != null ? String(r.capacity_per_shift) : '8.00')
      setNumShifts(r.num_shifts != null ? String(r.num_shifts) : '1')
      setWorkingDays(r.working_days_per_week != null ? String(r.working_days_per_week) : '6')
      setMonthlyCapacity(r.monthly_capacity != null ? String(r.monthly_capacity) : '')
      setEfficiencyTarget(r.efficiency_target != null ? String(r.efficiency_target) : '')
      setOeeTarget(r.oee_target != null ? String(r.oee_target) : '')
      setMachineCode(r.machine_code || '')
      setMachineName(r.machine_name || '')
      setMachineType(r.machine_type || '')
      setMake(r.make || '')
      setModel(r.model || '')
      setSerialNumber(r.serial_number || '')
      setInstallationDate(r.installation_date ? r.installation_date.split('T')[0] : '')
      setMachineCapacity(r.machine_capacity || '')
      setMachineStatus(r.machine_status || '')
      setAllowedOps(parseOperationCodes(r.allowed_operations))
      setSelectedFamily(r.supported_families || '')
      setMaterials(r.supported_materials || '')
      setCriticalJobs(!!r.can_handle_critical)
      setReworkJobs(!!r.can_handle_rework)
      setMachineHourRate(r.machine_hour_rate != null ? String(r.machine_hour_rate) : '')
      setLabourHourRate(r.labour_hour_rate != null ? String(r.labour_hour_rate) : '')
      setSetupCost(r.setup_cost != null ? String(r.setup_cost) : '')
      setPowerCostPerHour(r.power_cost_per_hour != null ? String(r.power_cost_per_hour) : '')
      setOverheadCostPerHour(r.overhead_cost_per_hour != null ? String(r.overhead_cost_per_hour) : '')
      setOutsourceBenchmark(r.outsource_benchmark != null ? String(r.outsource_benchmark) : '')
      setCanSchedule(r.can_schedule ?? true)
      setAllowParallel(r.allow_parallel ?? true)
      setMaxConcurrent(r.max_concurrent_jobs != null ? String(r.max_concurrent_jobs) : '1')
      setAllowOvertime(r.allow_overtime ?? false)
      setAllowOutsourcing(r.allow_outsourcing ?? false)
      setBottleneck(r.is_bottleneck ?? false)
      setQcCheckpoint(r.qc_checkpoint ?? true)
      setInspectionEquipment(r.inspection_equipment ?? true)
      setCalibrationRequired(r.calibration_required ?? true)
      setSpecialInspection(r.special_inspection || '')
      setControlPlan(r.control_plan || '')
      setPreventiveMaint(r.preventive_maint || '')
      setMaintFrequency(r.maint_frequency || '')
      setLastMaintDate(r.last_maint_date ? r.last_maint_date.split('T')[0] : '')
      setNextMaintDate(r.next_maint_date ? r.next_maint_date.split('T')[0] : '')
      setAmcAvailable(r.amc_available || '')
      setMaintVendor(r.maint_vendor || '')
      setPpeRequired(r.ppe_required || '')
      setSafetySop(r.safety_sop || '')
      setSpecialProcess(r.special_process || '')
      setCertifiedOperator(r.certified_operator || '')
      setRiskCategory(r.risk_category || '')
      setDefaultRoutingOps(r.default_routing_ops || '')
      setDefaultDept(r.default_dept || '')
      setDefaultChecklist(r.default_checklist || '')
      setAutoAssignSupervisor(r.auto_assign_supervisor ?? true)
      setAutoCreateMaintAlerts(r.auto_maint_alerts ?? true)
      setAutoCreateCalibAlerts(r.auto_calib_alerts ?? true)
      if (r.category && !categories.includes(r.category)) setCategories(prev => [...prev, r.category])
    }).catch(() => setPageError('Failed to load work centre.'))
      .finally(() => setPageLoading(false))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const buildPayload = () => ({
    wc_name: wcName, short_name: shortName, description, department, category, location, status,
    dept_head: deptHead || null, supervisor: supervisor || null, shift_incharge: shiftIncharge || null,
    primary_operator: primaryOperator || null, backup_operator: backupOperator || null,
    capacity_per_shift: capacityPerShift, num_shifts: numShifts, working_days_per_week: workingDays,
    monthly_capacity: monthlyCapacity, efficiency_target: efficiencyTarget, oee_target: oeeTarget,
    machine_code: machineCode, machine_name: machineName, machine_type: machineType,
    make, model, serial_number: serialNumber, installation_date: installationDate || null,
    machine_capacity: machineCapacity, machine_status: machineStatus,
    allowed_operations: joinOperationCodes(allowedOps), supported_families: selectedFamily, supported_materials: materials,
    can_handle_critical: criticalJobs, can_handle_rework: reworkJobs,
    machine_hour_rate: machineHourRate, labour_hour_rate: labourHourRate, setup_cost: setupCost,
    power_cost_per_hour: powerCostPerHour, overhead_cost_per_hour: overheadCostPerHour, outsource_benchmark: outsourceBenchmark,
    can_schedule: canSchedule, allow_parallel: allowParallel, max_concurrent_jobs: maxConcurrent,
    allow_overtime: allowOvertime, allow_outsourcing: allowOutsourcing, is_bottleneck: bottleneck,
    qc_checkpoint: qcCheckpoint, inspection_equipment: inspectionEquipment, calibration_required: calibrationRequired,
    special_inspection: specialInspection, control_plan: controlPlan,
    preventive_maint: preventiveMaint, maint_frequency: maintFrequency,
    last_maint_date: lastMaintDate || null, next_maint_date: nextMaintDate || null,
    amc_available: amcAvailable, maint_vendor: maintVendor,
    ppe_required: ppeRequired, safety_sop: safetySop, special_process: specialProcess,
    certified_operator: certifiedOperator, risk_category: riskCategory,
    default_routing_ops: defaultRoutingOps, default_dept: defaultDept, default_checklist: defaultChecklist,
    auto_assign_supervisor: autoAssignSupervisor, auto_maint_alerts: autoCreateMaintAlerts, auto_calib_alerts: autoCreateCalibAlerts,
  })

  const handleSave = async () => {
    setSaveError(null)
    if (!wcName.trim()) { setSaveError('Work Centre Name is required.'); return }
    if (!department) { setSaveError('Department is required.'); return }
    setIsSaving(true)
    try {
      const res = await fetch(`/api/work-centers/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload()),
      })
      const json = await res.json()
      if (!res.ok) { setSaveError(json.error ?? 'Failed to save.'); return }
      setSavedAt(new Date().toLocaleString('en-IN'))
      router.push(`/dashboard/work-center-master/${id}`)
    } catch { setSaveError('Network error. Please try again.') }
    finally { setIsSaving(false) }
  }

  if (pageLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading work centre…
        </div>
      </div>
    )
  }

  if (pageError) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <AlertCircle className="w-8 h-8 text-red-400" />
        <p className="text-sm text-slate-600">{pageError}</p>
        <button onClick={() => router.back()} className="text-xs text-blue-600 hover:underline">Go back</button>
      </div>
    )
  }

  const inp = inputCls

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Page header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={() => router.push(`/dashboard/work-center-master/${id}`)}
            className="text-slate-400 hover:text-slate-600 mr-1">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-base font-semibold text-slate-800">
            Edit Work Centre{wcCode ? ` — ${wcCode}` : ''}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {(dataLoading) && (
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading master data…
            </span>
          )}
          {savedAt && (
            <span className="text-xs text-green-600 font-medium bg-green-50 border border-green-200 rounded px-2.5 py-1">
              Saved at {savedAt}
            </span>
          )}
        </div>
      </div>

      {saveError && (
        <div className="mx-6 mt-4 flex items-center gap-2 bg-red-50 border border-red-200 rounded px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {saveError}
          <button onClick={() => setSaveError(null)} className="ml-auto text-red-400 hover:text-red-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="px-6 py-5 pb-24 space-y-4">

        {/* ── 1. Basic Information ─────────────────────────────────────────── */}
        <SectionCard>
          <SectionTitle number={1} title="Basic Information" />
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 mb-3">
            <InputField label="Work Centre Code" placeholder="Auto generated" value={wcCode} disabled />
            <InputField label="Work Centre Name" placeholder="Enter work centre name" required value={wcName} onChange={setWcName} />
            <InputField label="Short Name" placeholder="Enter short name" value={shortName} onChange={setShortName} />
            <div className="col-span-2">
              <InputField label="Description" placeholder="Enter description" value={description} onChange={setDescription} />
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <SelectField label="Department" placeholder="Select department" required options={departments} value={department} onChange={setDepartment} />
            <div>
              <Label>Category</Label>
              {showAddCategory ? (
                <div className="flex gap-1">
                  <input value={newCategory} onChange={e => setNewCategory(e.target.value)} placeholder="New category" className={inp} />
                  <button onClick={() => {
                    if (newCategory.trim()) { setCategories(p => [...p, newCategory.trim()]); setCategory(newCategory.trim()) }
                    setNewCategory(''); setShowAddCategory(false)
                  }} className="px-2 py-1 bg-blue-600 text-white rounded text-xs">Add</button>
                  <button onClick={() => setShowAddCategory(false)} className="px-2 py-1 border border-slate-300 rounded text-xs"><X className="w-3 h-3" /></button>
                </div>
              ) : (
                <div className="flex gap-1">
                  <div className="relative flex-1">
                    <select value={category} onChange={e => setCategory(e.target.value)} className={selectCls}>
                      <option value="">Select category</option>
                      {categories.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                  </div>
                  <button onClick={() => setShowAddCategory(true)} title="Add new category" className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded hover:bg-slate-50 text-slate-500">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            <SelectField label="Location / Shop Floor Area" placeholder="Select location" options={[
              { label: 'Shop Floor - A1', value: 'Shop Floor - A1' },
              { label: 'Shop Floor - A2', value: 'Shop Floor - A2' },
              { label: 'Shop Floor - B1', value: 'Shop Floor - B1' },
              { label: 'Quality Lab', value: 'Quality Lab' },
              { label: 'Maintenance Bay', value: 'Maintenance Bay' },
            ]} value={location} onChange={setLocation} />
            <SelectField label="Status" placeholder="Active" required options={[
              { label: 'Active', value: 'Active' },
              { label: 'Inactive', value: 'Inactive' },
            ]} value={status} onChange={setStatus} />
          </div>
        </SectionCard>

        {/* ── 2. Ownership + Code Preview ──────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <SectionCard className="h-full">
              <SectionTitle number={2} title="Ownership" />
              <div className="grid grid-cols-3 gap-3 mb-3">
                <SelectField label="Department Head" placeholder="Select department head" options={users} value={deptHead} onChange={setDeptHead} />
                <SelectField label="Supervisor" placeholder="Select supervisor" required options={users} value={supervisor} onChange={setSupervisor} />
                <SelectField label="Shift Incharge" placeholder="Select shift incharge" options={users} value={shiftIncharge} onChange={setShiftIncharge} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <SelectField label="Primary Operator" placeholder="Select operator" options={users} value={primaryOperator} onChange={setPrimaryOperator} />
                <SelectField label="Backup Operator" placeholder="Select backup operator" options={users} value={backupOperator} onChange={setBackupOperator} />
              </div>
            </SectionCard>
          </div>
          <SectionCard>
            <h2 className="text-sm font-semibold text-slate-800 mb-3">Work Centre Code Preview</h2>
            <div className="bg-blue-50 border border-blue-200 rounded p-3 flex items-start gap-2">
              <Info className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-blue-700 leading-relaxed">
                {wcCode ? <span>Current code: <span className="font-mono font-bold">{wcCode}</span></span>
                  : 'A unique Work Centre Code will be auto generated when you save this record.'}
              </p>
            </div>
          </SectionCard>
        </div>

        {/* ── 3. Capacity Planning ─────────────────────────────────────────── */}
        <SectionCard>
          <SectionTitle number={3} title="Capacity Planning" />
          <div className="grid grid-cols-3 md:grid-cols-7 gap-3">
            <InputField label="Capacity Per Shift (Hours)" placeholder="8.00" required value={capacityPerShift} onChange={setCapacityPerShift} type="number" />
            <SelectField label="Number of Shifts" placeholder="Select shifts" required options={[
              { label: '1', value: '1' }, { label: '2', value: '2' }, { label: '3', value: '3' },
            ]} value={numShifts} onChange={setNumShifts} />
            <SelectField label="Working Days Per Week" placeholder="" required options={[
              { label: '5', value: '5' }, { label: '6', value: '6' }, { label: '7', value: '7' },
            ]} value={workingDays} onChange={setWorkingDays} />
            <InputField label="Capacity Per Day" placeholder="0.00" value={String(capacityPerDay.toFixed(2))} disabled />
            <InputField label="Monthly Capacity (Hours)" placeholder="0.00" value={monthlyCapacity} onChange={setMonthlyCapacity} type="number" />
            <InputField label="Efficiency Target (%)" placeholder="Enter %" value={efficiencyTarget} onChange={setEfficiencyTarget} type="number" />
            <InputField label="OEE Target (%)" placeholder="Enter %" value={oeeTarget} onChange={setOeeTarget} type="number" />
          </div>
        </SectionCard>

        {/* ── 4. Machine Details + 5. Operation Mapping ────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <SectionCard className="h-full">
              <SectionTitle number={4} title="Machine Details" />
              <div className="grid grid-cols-3 gap-3 mb-3">
                <InputField label="Machine Code" placeholder="Enter machine code" required value={machineCode} onChange={setMachineCode} />
                <InputField label="Machine Name" placeholder="Enter machine name" required value={machineName} onChange={setMachineName} />
                <SelectField label="Machine Type" placeholder="Select machine type" required options={[
                  { label: 'CNC', value: 'CNC' }, { label: 'VMC', value: 'VMC' }, { label: 'Lathe', value: 'Lathe' },
                  { label: 'Drill Press', value: 'Drill Press' }, { label: 'Welding', value: 'Welding' },
                  { label: 'Grinder', value: 'Grinder' }, { label: 'Press', value: 'Press' }, { label: 'Other', value: 'Other' },
                ]} value={machineType} onChange={setMachineType} />
              </div>
              <div className="grid grid-cols-3 gap-3 mb-3">
                <InputField label="Make" placeholder="Enter make" value={make} onChange={setMake} />
                <InputField label="Model" placeholder="Enter model" value={model} onChange={setModel} />
                <InputField label="Serial Number" placeholder="Enter serial number" value={serialNumber} onChange={setSerialNumber} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <DateField label="Installation Date" value={installationDate} onChange={setInstallationDate} />
                <InputField label="Machine Capacity (Per Hr)" placeholder="Enter capacity" value={machineCapacity} onChange={setMachineCapacity} />
                <SelectField label="Machine Status" placeholder="Select status" required options={[
                  { label: 'Active', value: 'Active' }, { label: 'Under Maintenance', value: 'Under Maintenance' },
                  { label: 'Breakdown', value: 'Breakdown' }, { label: 'Inactive', value: 'Inactive' },
                ]} value={machineStatus} onChange={setMachineStatus} />
              </div>
            </SectionCard>
          </div>
          <SectionCard>
            <SectionTitle number={5} title="Operation Mapping" />
            <div className="space-y-3">
              <WorkCentreOperationMultiSelect label="Allowed Operations" placeholder="Select operations" required operations={operations} selected={allowedOps} onChange={setAllowedOps} />
              <SelectField label="Supported Product Families" placeholder="Select product families" options={productFamilies} value={selectedFamily} onChange={setSelectedFamily} />
              <InputField label="Supported Materials" placeholder="Select materials" value={materials} onChange={setMaterials} />
              <div className="grid grid-cols-2 gap-3 pt-1">
                <Toggle label="No" value={criticalJobs} onChange={setCriticalJobs} />
                <Toggle label="No" value={reworkJobs} onChange={setReworkJobs} />
              </div>
              <div className="grid grid-cols-2 gap-0 -mt-2">
                <p className="text-[10px] text-slate-400">Can Handle Critical Jobs</p>
                <p className="text-[10px] text-slate-400">Can Handle Rework Jobs</p>
              </div>
            </div>
          </SectionCard>
        </div>

        {/* ── 6. Costing ───────────────────────────────────────────────────── */}
        <SectionCard>
          <SectionTitle number={6} title="Costing" />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <InputField label="Machine Hour Rate (₹)" placeholder="Enter amount" value={machineHourRate} onChange={setMachineHourRate} type="number" />
            <InputField label="Labour Hour Rate (₹)" placeholder="Enter amount" value={labourHourRate} onChange={setLabourHourRate} type="number" />
            <InputField label="Setup Cost (₹)" placeholder="Enter amount" value={setupCost} onChange={setSetupCost} type="number" />
            <InputField label="Power Cost Per Hour (₹)" placeholder="Enter amount" value={powerCostPerHour} onChange={setPowerCostPerHour} type="number" />
            <InputField label="Overhead Cost Per Hour (₹)" placeholder="Enter amount" value={overheadCostPerHour} onChange={setOverheadCostPerHour} type="number" />
            <InputField label="Outsource Benchmark Rate (₹)" placeholder="Enter amount" value={outsourceBenchmark} onChange={setOutsourceBenchmark} type="number" />
          </div>
        </SectionCard>

        {/* ── 7. Scheduling + 8. Quality ───────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SectionCard>
            <SectionTitle number={7} title="Scheduling Rules" />
            <div className="grid grid-cols-3 gap-3 mb-4">
              <Toggle label="Can Schedule Jobs" value={canSchedule} onChange={setCanSchedule} />
              <Toggle label="Allow Parallel Jobs" value={allowParallel} onChange={setAllowParallel} />
              <div>
                <Label>Maximum Concurrent Jobs</Label>
                <input type="number" value={maxConcurrent} onChange={e => setMaxConcurrent(e.target.value)} min="1" className={inp} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Toggle label="Allow Overtime" value={allowOvertime} onChange={setAllowOvertime} />
              <Toggle label="Allow Outsourcing Backup" value={allowOutsourcing} onChange={setAllowOutsourcing} />
              <Toggle label="Bottleneck Work Centre" value={bottleneck} onChange={setBottleneck} />
            </div>
          </SectionCard>

          <SectionCard>
            <SectionTitle number={8} title="Quality" />
            <div className="grid grid-cols-3 gap-3 mb-4">
              <Toggle label="QC Checkpoint Available" value={qcCheckpoint} onChange={setQcCheckpoint} />
              <Toggle label="Inspection Equipment Available" value={inspectionEquipment} onChange={setInspectionEquipment} />
              <Toggle label="Calibration Required" value={calibrationRequired} onChange={setCalibrationRequired} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Special Inspection Required" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={specialInspection} onChange={setSpecialInspection} />
              <SelectField label="Control Plan Required" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={controlPlan} onChange={setControlPlan} />
            </div>
          </SectionCard>
        </div>

        {/* ── 9. Maintenance + 10. Safety ──────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SectionCard>
            <SectionTitle number={9} title="Maintenance" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <SelectField label="Preventive Maintenance Required" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={preventiveMaint} onChange={setPreventiveMaint} />
              <SelectField label="Maintenance Frequency" placeholder="Select frequency" options={[
                { label: 'Daily', value: 'Daily' }, { label: 'Weekly', value: 'Weekly' },
                { label: 'Monthly', value: 'Monthly' }, { label: 'Quarterly', value: 'Quarterly' },
              ]} value={maintFrequency} onChange={setMaintFrequency} />
              <DateField label="Last Maintenance Date" value={lastMaintDate} onChange={setLastMaintDate} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <DateField label="Next Maintenance Date" value={nextMaintDate} onChange={setNextMaintDate} />
              <SelectField label="AMC Available" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={amcAvailable} onChange={setAmcAvailable} />
              <InputField label="Maintenance Vendor" placeholder="Select vendor" value={maintVendor} onChange={setMaintVendor} />
            </div>
          </SectionCard>

          <SectionCard>
            <SectionTitle number={10} title="Safety" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <SelectField label="PPE Required" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={ppeRequired} onChange={setPpeRequired} />
              <SelectField label="Safety SOP Available" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={safetySop} onChange={setSafetySop} />
              <SelectField label="Special Process" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={specialProcess} onChange={setSpecialProcess} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Certified Operator Required" placeholder="Select option" options={[
                { label: 'Yes', value: 'Yes' }, { label: 'No', value: 'No' },
              ]} value={certifiedOperator} onChange={setCertifiedOperator} />
              <SelectField label="Risk Category" placeholder="Select risk category" options={[
                { label: 'Low', value: 'Low' }, { label: 'Medium', value: 'Medium' }, { label: 'High', value: 'High' },
              ]} value={riskCategory} onChange={setRiskCategory} />
            </div>
          </SectionCard>
        </div>

        {/* ── 12. Integration Settings + Audit ─────────────────────────────── */}
        <SectionCard>
          <SectionTitle number={12} title="Integration Settings" />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <SelectField label="Default Department" placeholder="Select department" options={departments} value={defaultDept} onChange={setDefaultDept} />
            <InputField label="Default Checklist" placeholder="Select checklist" value={defaultChecklist} onChange={setDefaultChecklist} />
            <Toggle label="Auto Assign Supervisor" value={autoAssignSupervisor} onChange={setAutoAssignSupervisor} />
            <Toggle label="Auto Create Maintenance Alerts" value={autoCreateMaintAlerts} onChange={setAutoCreateMaintAlerts} />
            <Toggle label="Auto Create Calibration Alerts" value={autoCreateCalibAlerts} onChange={setAutoCreateCalibAlerts} />
          </div>
        </SectionCard>

        {/* ── Audit Information ─────────────────────────────────────────────── */}
        <SectionCard>
          <h2 className="text-sm font-semibold text-slate-800 mb-4">Audit Information</h2>
          <div className="grid grid-cols-4 gap-4">
            {[
              { label: 'WC Code', value: wcCode || '-' },
              { label: 'Last Saved', value: savedAt ?? '-' },
              { label: 'Mode', value: 'Edit' },
              { label: 'Last Updated On', value: savedAt ?? '-' },
            ].map(item => (
              <div key={item.label}>
                <p className="text-xs text-slate-500 mb-1">{item.label}</p>
                <p className={`text-xs font-medium ${item.label === 'WC Code' && wcCode ? 'text-blue-600 font-mono' : 'text-slate-700'}`}>{item.value}</p>
              </div>
            ))}
          </div>
        </SectionCard>

      </div>

      {/* ── Sticky Bottom Action Bar ─────────────────────────────────────────── */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-between z-30">
        <button type="button" onClick={() => router.push(`/dashboard/work-center-master/${id}`)} disabled={isSaving}
          className="text-sm text-slate-600 font-medium hover:text-slate-800 transition-colors px-4 py-2 disabled:opacity-50">
          Cancel
        </button>
        <button type="button" onClick={handleSave} disabled={isSaving}
          className="flex items-center gap-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded px-5 py-2 transition-colors disabled:opacity-60">
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
            </svg>
          )}
          Save Changes
        </button>
      </div>
    </div>
  )
}
