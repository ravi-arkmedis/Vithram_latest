'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Info, Calendar, Upload, ChevronDown, Plus, X, Loader2 } from 'lucide-react'
import { WorkCentreOperationMultiSelect, joinOperationCodes } from './WorkCentreOperationMultiSelect'

// ─── Reusable primitives ─────────────────────────────────────────────────────

function SectionCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-white border border-slate-200 rounded-lg p-5 ${className}`}>
      {children}
    </div>
  )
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

function SelectField({
  label, placeholder, required, options = [], value, onChange,
}: {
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

function InputField({
  label, placeholder, required, value, onChange, type = 'text', disabled, icon,
}: {
  label: string; placeholder: string; required?: boolean
  value: string; onChange?: (v: string) => void
  type?: string; disabled?: boolean; icon?: React.ReactNode
}) {
  return (
    <div>
      <Label required={required}>{label}</Label>
      <div className="relative">
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={e => onChange?.(e.target.value)}
          disabled={disabled}
          className={disabled ? disabledInputCls : inputCls}
        />
        {icon && (
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            {icon}
          </span>
        )}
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
        <input
          type="date"
          value={value}
          onChange={e => onChange(e.target.value)}
          className={`${inputCls} pr-8`}
        />
        <Calendar className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
      </div>
    </div>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <button
        type="button"
        onClick={() => onChange(!value)}
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${value ? 'bg-blue-500' : 'bg-slate-300'}`}
      >
        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${value ? 'translate-x-4' : 'translate-x-1'}`} />
      </button>
      <p className={`text-xs mt-0.5 ${value ? 'text-blue-600 font-medium' : 'text-slate-500'}`}>{value ? 'Yes' : label}</p>
    </div>
  )
}

// ─── Inline Category Add ──────────────────────────────────────────────────────
function CategorySelectWithAdd({
  value, onChange, categories, onAddCategory,
}: {
  value: string
  onChange: (v: string) => void
  categories: string[]
  onAddCategory: (cat: string) => void
}) {
  const [showInput, setShowInput] = useState(false)
  const [newCat, setNewCat] = useState('')

  const handleAdd = () => {
    const trimmed = newCat.trim()
    if (!trimmed) return
    onAddCategory(trimmed)
    onChange(trimmed)
    setNewCat('')
    setShowInput(false)
  }

  return (
    <div>
      <Label required>Category</Label>
      {!showInput ? (
        <div className="flex gap-1">
          <div className="relative flex-1">
            <select value={value} onChange={e => onChange(e.target.value)} className={selectCls}>
              <option value="">Select category</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          </div>
          <button
            type="button"
            onClick={() => setShowInput(true)}
            className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors flex-shrink-0"
            title="Add new category"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex gap-1">
          <input
            autoFocus
            type="text"
            value={newCat}
            onChange={e => setNewCat(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleAdd(); if (e.key === 'Escape') setShowInput(false) }}
            placeholder="New category name"
            className={inputCls}
          />
          <button
            type="button"
            onClick={handleAdd}
            className="h-8 px-2 bg-blue-600 text-white text-xs rounded hover:bg-blue-700 transition-colors flex-shrink-0"
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => { setShowInput(false); setNewCat('') }}
            className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded text-slate-400 hover:bg-slate-100 transition-colors flex-shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface UserOption { id: string; name: string; role: string }
interface DeptOption { id: string; name: string; display_name: string }
interface OperationOption { id: string; operation_code: string; operation_name: string; status: string }
interface ProductFamilyOption { family: string }

// ─── Main Component ───────────────────────────────────────────────────────────

export function WorkCenterNew() {
  const router = useRouter()

  // ── Dynamic data ────────────────────────────────────────────────────────────
  const [departments, setDepartments] = useState<DeptOption[]>([])
  const [users, setUsers] = useState<UserOption[]>([])
  const [operationOptions, setOperationOptions] = useState<OperationOption[]>([])
  const [productFamilies, setProductFamilies] = useState<ProductFamilyOption[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [categories, setCategories] = useState<string[]>(['Machining', 'Welding', 'Assembly', 'Inspection', 'Cutting', 'Fabrication', 'Finishing', 'Painting'])

  const loadData = useCallback(async () => {
    setDataLoading(true)
    try {
      const [deptRes, userRes, opsRes, prodRes] = await Promise.allSettled([
        fetch('/api/admin/departments').then(r => r.json()),
        fetch('/api/admin/users').then(r => r.json()),
        fetch('/api/admin/operations').then(r => r.json()),
        fetch('/api/admin/products').then(r => r.json()),
      ])
      if (deptRes.status === 'fulfilled' && deptRes.value.departments) setDepartments(deptRes.value.departments)
      if (userRes.status === 'fulfilled' && userRes.value.users) setUsers(userRes.value.users)
      if (opsRes.status === 'fulfilled' && opsRes.value.operations) setOperationOptions(opsRes.value.operations)
      if (prodRes.status === 'fulfilled' && prodRes.value.products) {
        const families = Array.from(new Set(
          (prodRes.value.products as { product_family: string | null }[])
            .map(p => p.product_family)
            .filter((f): f is string => !!f)
        )).map(f => ({ family: f }))
        setProductFamilies(families)
      }
    } finally {
      setDataLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const userOptions = users.map(u => ({ label: u.name, value: u.id }))
  const deptOptions = departments.map(d => ({ label: d.display_name, value: d.name }))
  const operationChoices = operationOptions.map(o => ({ code: o.operation_code, name: o.operation_name, status: o.status }))
  const familyOptions = productFamilies.map(f => ({ label: f.family, value: f.family }))

  // ── 1. Basic Information ─────────────────────────────────────────────────────
  const [wcName, setWcName] = useState('')
  const [shortName, setShortName] = useState('')
  const [description, setDescription] = useState('')
  const [department, setDepartment] = useState('')
  const [category, setCategory] = useState('')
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
  const [numShifts, setNumShifts] = useState('')
  const [workingDays, setWorkingDays] = useState('6')
  const [efficiencyTarget, setEfficiencyTarget] = useState('')
  const [oeeTarget, setOeeTarget] = useState('')
  const [monthlyCapacityOverride, setMonthlyCapacityOverride] = useState<string | null>(null)

  const capacityPerDay = (() => {
    const c = parseFloat(capacityPerShift) || 0
    const s = parseInt(numShifts) || 0
    return (c * s).toFixed(2)
  })()

  const computedMonthly = (() => {
    const cpd = parseFloat(capacityPerDay) || 0
    const wd = parseInt(workingDays) || 0
    return (cpd * wd * 4).toFixed(2)
  })()

  const monthlyCapacity = monthlyCapacityOverride !== null ? monthlyCapacityOverride : computedMonthly

  // Reset override when computed value changes (only if user hasn't manually typed)
  useEffect(() => {
    if (monthlyCapacityOverride !== null) {
      // keep the override
    }
  }, [computedMonthly, monthlyCapacityOverride])

  // ── 4. Machine Details ────────────────────────────────────────────────────────
  const [machineCode, setMachineCode] = useState('')
  const [machineName, setMachineName] = useState('')
  const [machineType, setMachineType] = useState('')
  const [make, setMake] = useState('')
  const [model, setModel] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [installationDate, setInstallationDate] = useState('')
  const [machineCapacity, setMachineCapacity] = useState('')
  const [machineStatus, setMachineStatus] = useState('')

  // ── 5. Operation Mapping ──────────────────────────────────────────────────────
  const [allowedOps, setAllowedOps] = useState<string[]>([])
  const [selectedFamily, setSelectedFamily] = useState('')
  const [materials, setMaterials] = useState('')
  const [criticalJobs, setCriticalJobs] = useState(false)
  const [reworkJobs, setReworkJobs] = useState(false)

  // ── 6. Costing ────────────────────────────────────────────────────────────────
  const [machineHourRate, setMachineHourRate] = useState('')
  const [labourHourRate, setLabourHourRate] = useState('')
  const [setupCost, setSetupCost] = useState('')
  const [powerCostPerHour, setPowerCostPerHour] = useState('')
  const [overheadCostPerHour, setOverheadCostPerHour] = useState('')
  const [outsourceBenchmark, setOutsourceBenchmark] = useState('')

  // ── 7. Scheduling Rules ───────────────────────────────────────────────────────
  const [canSchedule, setCanSchedule] = useState(true)
  const [allowParallel, setAllowParallel] = useState(true)
  const [maxConcurrent, setMaxConcurrent] = useState('1')
  const [allowOvertime, setAllowOvertime] = useState(false)
  const [allowOutsourcing, setAllowOutsourcing] = useState(false)
  const [bottleneck, setBottleneck] = useState(false)

  // ── 8. Quality ────────────────────────────────────────────────────────────────
  const [qcCheckpoint, setQcCheckpoint] = useState(true)
  const [inspectionEquipment, setInspectionEquipment] = useState(true)
  const [calibrationRequired, setCalibrationRequired] = useState(true)
  const [specialInspection, setSpecialInspection] = useState('')
  const [controlPlan, setControlPlan] = useState('')

  // ── 9. Maintenance ────────────────────────────────────────────────────────────
  const [preventiveMaint, setPreventiveMaint] = useState('')
  const [maintFrequency, setMaintFrequency] = useState('')
  const [lastMaintDate, setLastMaintDate] = useState('')
  const [nextMaintDate, setNextMaintDate] = useState('')
  const [amcAvailable, setAmcAvailable] = useState('')
  const [maintVendor, setMaintVendor] = useState('')

  // ── 10. Safety ────────────────────────────────────────────────────────────────
  const [ppeRequired, setPpeRequired] = useState('')
  const [safetySop, setSafetySop] = useState('')
  const [specialProcess, setSpecialProcess] = useState('')
  const [certifiedOperator, setCertifiedOperator] = useState('')
  const [riskCategory, setRiskCategory] = useState('')

  // ── 12. Integration Settings ──────────────────────────────────────────────────
  const [defaultDept, setDefaultDept] = useState('')
  const [defaultChecklist, setDefaultChecklist] = useState('')
  const [autoAssignSupervisor, setAutoAssignSupervisor] = useState(true)
  const [autoCreateMaintAlerts, setAutoCreateMaintAlerts] = useState(true)
  const [autoCreateCalibAlerts, setAutoCreateCalibAlerts] = useState(true)

  // ── Save state ────────────────────────────────────────────────────────────────
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedCode, setSavedCode] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)

  const buildPayload = (mode: 'active' | 'draft') => ({
    record_mode: mode,
    wc_name: wcName,
    short_name: shortName,
    description,
    department,
    category,
    location,
    status,
    dept_head: deptHead || null,
    supervisor: supervisor || null,
    shift_incharge: shiftIncharge || null,
    primary_operator: primaryOperator || null,
    backup_operator: backupOperator || null,
    capacity_per_shift: capacityPerShift,
    num_shifts: numShifts,
    working_days_per_week: workingDays,
    monthly_capacity: monthlyCapacity,
    efficiency_target: efficiencyTarget,
    oee_target: oeeTarget,
    machine_code: machineCode,
    machine_name: machineName,
    machine_type: machineType,
    make,
    model,
    serial_number: serialNumber,
    installation_date: installationDate || null,
    machine_capacity: machineCapacity,
    machine_status: machineStatus,
    allowed_operations: joinOperationCodes(allowedOps),
    supported_families: selectedFamily,
    supported_materials: materials,
    can_handle_critical: criticalJobs,
    can_handle_rework: reworkJobs,
    machine_hour_rate: machineHourRate,
    labour_hour_rate: labourHourRate,
    setup_cost: setupCost,
    power_cost_per_hour: powerCostPerHour,
    overhead_cost_per_hour: overheadCostPerHour,
    outsource_benchmark: outsourceBenchmark,
    can_schedule: canSchedule,
    allow_parallel: allowParallel,
    max_concurrent_jobs: maxConcurrent,
    allow_overtime: allowOvertime,
    allow_outsourcing: allowOutsourcing,
    is_bottleneck: bottleneck,
    qc_checkpoint: qcCheckpoint,
    inspection_equipment: inspectionEquipment,
    calibration_required: calibrationRequired,
    special_inspection: specialInspection,
    control_plan: controlPlan,
    preventive_maint: preventiveMaint,
    maint_frequency: maintFrequency,
    last_maint_date: lastMaintDate || null,
    next_maint_date: nextMaintDate || null,
    amc_available: amcAvailable,
    maint_vendor: maintVendor,
    ppe_required: ppeRequired,
    safety_sop: safetySop,
    special_process: specialProcess,
    certified_operator: certifiedOperator,
    risk_category: riskCategory,
    default_dept: defaultDept,
    default_checklist: defaultChecklist,
    auto_assign_supervisor: autoAssignSupervisor,
    auto_maint_alerts: autoCreateMaintAlerts,
    auto_calib_alerts: autoCreateCalibAlerts,
  })

  const handleSave = async (mode: 'active' | 'draft') => {
    setSaveError(null)
    if (mode === 'active') {
      if (!wcName.trim()) { setSaveError('Work Centre Name is required.'); return }
      if (!department) { setSaveError('Department is required.'); return }
    }
    setIsSaving(true)
    try {
      const res = await fetch('/api/work-centers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(mode)),
      })
      const json = await res.json()
      if (!res.ok) {
        setSaveError(json.error ?? 'Failed to save. Please try again.')
        return
      }
      setSavedCode(json.wc_code)
      setSavedAt(new Date().toLocaleString('en-IN'))
      if (mode === 'active') {
        router.push('/dashboard/work-center-master')
      }
    } catch {
      setSaveError('Network error. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Page header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <h1 className="text-base font-semibold text-slate-800">Add New Work Centre</h1>
        <div className="flex items-center gap-3">
          {dataLoading && (
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading master data…
            </span>
          )}
          {savedCode && (
            <span className="text-xs text-green-600 font-medium bg-green-50 border border-green-200 rounded px-2.5 py-1">
              Saved as draft — {savedCode}
            </span>
          )}
        </div>
      </div>

      {saveError && (
        <div className="mx-6 mt-4 flex items-center gap-2 bg-red-50 border border-red-200 rounded px-4 py-2.5 text-xs text-red-700">
          <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          </svg>
          {saveError}
          <button onClick={() => setSaveError(null)} className="ml-auto text-red-400 hover:text-red-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="px-6 py-5 space-y-4 pb-28">

        {/* ── Row 1: Basic Info | Ownership | Code Preview ── */}
        <div className="grid grid-cols-[1fr_1fr_300px] gap-4 items-start">

          {/* 1. Basic Information */}
          <SectionCard>
            <SectionTitle number={1} title="Basic Information" />
            <div className="grid grid-cols-4 gap-3 mb-3">
              <InputField label="Work Centre Code" placeholder="Auto generated" value="" disabled />
              <InputField label="Work Centre Name" placeholder="Enter work centre name" required value={wcName} onChange={setWcName} />
              <InputField label="Short Name" placeholder="Enter short name" value={shortName} onChange={setShortName} />
              <InputField label="Description" placeholder="Enter description" value={description} onChange={setDescription} />
            </div>
            <div className="grid grid-cols-4 gap-3">
              {/* Department — fetched from DB */}
              <SelectField
                label="Department"
                placeholder={dataLoading ? 'Loading…' : 'Select department'}
                required
                value={department}
                onChange={setDepartment}
                options={deptOptions}
              />
              {/* Category — with inline add */}
              <CategorySelectWithAdd
                value={category}
                onChange={setCategory}
                categories={categories}
                onAddCategory={cat => setCategories(prev => Array.from(new Set([...prev, cat])))}
              />
              <SelectField
                label="Location / Shop Floor Area"
                placeholder="Select location"
                required
                value={location}
                onChange={setLocation}
                options={[
                  { label: 'Shop Floor - A1', value: 'Shop Floor - A1' },
                  { label: 'Shop Floor - A2', value: 'Shop Floor - A2' },
                  { label: 'Shop Floor - B1', value: 'Shop Floor - B1' },
                  { label: 'QC Lab', value: 'QC Lab' },
                  { label: 'Maintenance Bay', value: 'Maintenance Bay' },
                ]}
              />
              <div>
                <Label required>Status</Label>
                <div className="relative">
                  <select value={status} onChange={e => setStatus(e.target.value)} className={selectCls}>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                </div>
              </div>
            </div>
          </SectionCard>

          {/* 2. Ownership — all five fields from real users */}
          <SectionCard>
            <SectionTitle number={2} title="Ownership" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <SelectField
                label="Department Head"
                placeholder={dataLoading ? 'Loading…' : 'Select department head'}
                value={deptHead}
                onChange={setDeptHead}
                options={userOptions}
              />
              <SelectField
                label="Supervisor"
                placeholder={dataLoading ? 'Loading…' : 'Select supervisor'}
                required
                value={supervisor}
                onChange={setSupervisor}
                options={userOptions}
              />
              <SelectField
                label="Shift Incharge"
                placeholder={dataLoading ? 'Loading…' : 'Select shift incharge'}
                value={shiftIncharge}
                onChange={setShiftIncharge}
                options={userOptions}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField
                label="Primary Operator"
                placeholder={dataLoading ? 'Loading…' : 'Select operator'}
                value={primaryOperator}
                onChange={setPrimaryOperator}
                options={userOptions}
              />
              <SelectField
                label="Backup Operator"
                placeholder={dataLoading ? 'Loading…' : 'Select backup operator'}
                value={backupOperator}
                onChange={setBackupOperator}
                options={userOptions}
              />
            </div>
          </SectionCard>

          {/* Work Centre Code Preview */}
          <SectionCard>
            <h2 className="text-sm font-semibold text-slate-800 mb-3">Work Centre Code Preview</h2>
            <div className="flex items-start gap-2 bg-blue-50 border border-blue-100 rounded p-3">
              <Info className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-blue-700">
                A unique Work Centre Code will be auto generated when you save this record.
              </p>
            </div>
          </SectionCard>
        </div>

        {/* ── Row 2: Capacity Planning | Machine Details | Operation Mapping ── */}
        <div className="grid grid-cols-[1fr_1fr_300px] gap-4 items-start">

          {/* 3. Capacity Planning */}
          <SectionCard>
            <SectionTitle number={3} title="Capacity Planning" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <InputField label="Capacity Per Shift (Hours)" placeholder="8.00" required value={capacityPerShift} onChange={setCapacityPerShift} type="number" />
              <SelectField label="Number of Shifts" placeholder="Select shifts" required value={numShifts} onChange={setNumShifts}
                options={[{ label: '1', value: '1' }, { label: '2', value: '2' }, { label: '3', value: '3' }]} />
              <SelectField label="Working Days Per Week" placeholder="Select days" required value={workingDays} onChange={v => { setWorkingDays(v); setMonthlyCapacityOverride(null) }}
                options={[{ label: '5 Days', value: '5' }, { label: '6 Days', value: '6' }, { label: '7 Days', value: '7' }]} />
            </div>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <Label>Capacity Per Day</Label>
                <input type="text" value={capacityPerDay} readOnly className={disabledInputCls} />
              </div>
              <div>
                <Label>Monthly Capacity (Hours)</Label>
                <input
                  type="number"
                  value={monthlyCapacity}
                  onChange={e => setMonthlyCapacityOverride(e.target.value)}
                  className={inputCls}
                  placeholder="Auto-calculated"
                />
              </div>
              <InputField label="Efficiency Target (%)" placeholder="Enter %" value={efficiencyTarget} onChange={setEfficiencyTarget} type="number" />
              <InputField label="OEE Target (%)" placeholder="Enter %" value={oeeTarget} onChange={setOeeTarget} type="number" />
            </div>
          </SectionCard>

          {/* 4. Machine Details */}
          <SectionCard>
            <SectionTitle number={4} title="Machine Details" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <InputField label="Machine Code" placeholder="Enter machine code" required value={machineCode} onChange={setMachineCode} />
              <InputField label="Machine Name" placeholder="Enter machine name" required value={machineName} onChange={setMachineName} />
              <SelectField label="Machine Type" placeholder="Select machine type" required value={machineType} onChange={setMachineType}
                options={['CNC', 'Manual', 'Semi-Auto', 'Automatic', 'Hydraulic', 'Pneumatic'].map(v => ({ label: v, value: v }))} />
            </div>
            <div className="grid grid-cols-3 gap-3 mb-3">
              <InputField label="Make" placeholder="Enter make" value={make} onChange={setMake} />
              <InputField label="Model" placeholder="Enter model" value={model} onChange={setModel} />
              <InputField label="Serial Number" placeholder="Enter serial number" value={serialNumber} onChange={setSerialNumber} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <DateField label="Installation Date" value={installationDate} onChange={setInstallationDate} />
              <InputField label="Machine Capacity (Per Hr)" placeholder="Enter capacity" value={machineCapacity} onChange={setMachineCapacity} />
              <SelectField label="Machine Status" placeholder="Select status" required value={machineStatus} onChange={setMachineStatus}
                options={['Active', 'Inactive', 'Under Maintenance'].map(v => ({ label: v, value: v }))} />
            </div>
          </SectionCard>

          {/* 5. Operation Mapping — operations from DB, product families from product_master */}
          <SectionCard>
            <SectionTitle number={5} title="Operation Mapping" />
            <div className="space-y-3">
              <WorkCentreOperationMultiSelect
                label="Allowed Operations"
                placeholder={dataLoading ? 'Loading…' : 'Select operations'}
                required
                operations={operationChoices}
                selected={allowedOps}
                onChange={setAllowedOps}
              />
              <SelectField
                label="Supported Product Families"
                placeholder={dataLoading ? 'Loading…' : 'Select product families'}
                value={selectedFamily}
                onChange={setSelectedFamily}
                options={familyOptions}
              />
              <SelectField
                label="Supported Materials"
                placeholder="Select materials"
                value={materials}
                onChange={setMaterials}
                options={['Steel', 'Aluminium', 'Brass', 'Stainless Steel', 'Cast Iron', 'Copper', 'Titanium'].map(v => ({ label: v, value: v }))}
              />
              <div className="grid grid-cols-2 gap-4 pt-1">
                <div>
                  <p className="text-xs text-slate-500 mb-1.5">Can Handle Critical Jobs</p>
                  <Toggle label="No" value={criticalJobs} onChange={setCriticalJobs} />
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1.5">Can Handle Rework Jobs</p>
                  <Toggle label="No" value={reworkJobs} onChange={setReworkJobs} />
                </div>
              </div>
            </div>
          </SectionCard>
        </div>

        {/* ── Row 3: Costing | Scheduling Rules | Quality ── */}
        <div className="grid grid-cols-3 gap-4 items-start">

          {/* 6. Costing */}
          <SectionCard>
            <SectionTitle number={6} title="Costing" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <InputField label="Machine Hour Rate (₹)" placeholder="Enter amount" value={machineHourRate} onChange={setMachineHourRate} type="number" />
              <InputField label="Labour Hour Rate (₹)" placeholder="Enter amount" value={labourHourRate} onChange={setLabourHourRate} type="number" />
              <InputField label="Setup Cost (₹)" placeholder="Enter amount" value={setupCost} onChange={setSetupCost} type="number" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <InputField label="Power Cost Per Hour (₹)" placeholder="Enter amount" value={powerCostPerHour} onChange={setPowerCostPerHour} type="number" />
              <InputField label="Overhead Cost Per Hour (₹)" placeholder="Enter amount" value={overheadCostPerHour} onChange={setOverheadCostPerHour} type="number" />
              <InputField label="Outsource Benchmark Rate (₹)" placeholder="Enter amount" value={outsourceBenchmark} onChange={setOutsourceBenchmark} type="number" />
            </div>
          </SectionCard>

          {/* 7. Scheduling Rules */}
          <SectionCard>
            <SectionTitle number={7} title="Scheduling Rules" />
            <div className="grid grid-cols-3 gap-x-4 gap-y-4 mb-4">
              <div><p className="text-xs text-slate-500 mb-1.5">Can Schedule Jobs</p><Toggle label="No" value={canSchedule} onChange={setCanSchedule} /></div>
              <div><p className="text-xs text-slate-500 mb-1.5">Allow Parallel Jobs</p><Toggle label="No" value={allowParallel} onChange={setAllowParallel} /></div>
              <div>
                <Label>Maximum Concurrent Jobs</Label>
                <input type="number" value={maxConcurrent} onChange={e => setMaxConcurrent(e.target.value)} className={inputCls} min="1" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-x-4 gap-y-4">
              <div><p className="text-xs text-slate-500 mb-1.5">Allow Overtime</p><Toggle label="No" value={allowOvertime} onChange={setAllowOvertime} /></div>
              <div><p className="text-xs text-slate-500 mb-1.5">Allow Outsourcing Backup</p><Toggle label="No" value={allowOutsourcing} onChange={setAllowOutsourcing} /></div>
              <div><p className="text-xs text-slate-500 mb-1.5">Bottleneck Work Centre</p><Toggle label="No" value={bottleneck} onChange={setBottleneck} /></div>
            </div>
          </SectionCard>

          {/* 8. Quality */}
          <SectionCard>
            <SectionTitle number={8} title="Quality" />
            <div className="grid grid-cols-3 gap-x-4 gap-y-4 mb-4">
              <div><p className="text-xs text-slate-500 mb-1.5">QC Checkpoint Available</p><Toggle label="No" value={qcCheckpoint} onChange={setQcCheckpoint} /></div>
              <div><p className="text-xs text-slate-500 mb-1.5">Inspection Equipment Available</p><Toggle label="No" value={inspectionEquipment} onChange={setInspectionEquipment} /></div>
              <div><p className="text-xs text-slate-500 mb-1.5">Calibration Required</p><Toggle label="No" value={calibrationRequired} onChange={setCalibrationRequired} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Special Inspection Required" placeholder="Select option" value={specialInspection} onChange={setSpecialInspection}
                options={['Yes', 'No', 'Conditional'].map(v => ({ label: v, value: v }))} />
              <SelectField label="Control Plan Required" placeholder="Select option" value={controlPlan} onChange={setControlPlan}
                options={['Yes', 'No'].map(v => ({ label: v, value: v }))} />
            </div>
          </SectionCard>
        </div>

        {/* ── Row 4: Maintenance | Safety | Documents ── */}
        <div className="grid grid-cols-3 gap-4 items-start">

          {/* 9. Maintenance */}
          <SectionCard>
            <SectionTitle number={9} title="Maintenance" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <SelectField label="Preventive Maintenance Required" placeholder="Select option" value={preventiveMaint} onChange={setPreventiveMaint}
                options={['Yes', 'No'].map(v => ({ label: v, value: v }))} />
              <SelectField label="Maintenance Frequency" placeholder="Select frequency" value={maintFrequency} onChange={setMaintFrequency}
                options={['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Half-Yearly', 'Annual'].map(v => ({ label: v, value: v }))} />
              <DateField label="Last Maintenance Date" value={lastMaintDate} onChange={setLastMaintDate} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <DateField label="Next Maintenance Date" value={nextMaintDate} onChange={setNextMaintDate} />
              <SelectField label="AMC Available" placeholder="Select option" value={amcAvailable} onChange={setAmcAvailable}
                options={['Yes', 'No'].map(v => ({ label: v, value: v }))} />
              <SelectField label="Maintenance Vendor" placeholder="Select vendor" value={maintVendor} onChange={setMaintVendor}
                options={['Vendor A', 'Vendor B', 'Vendor C'].map(v => ({ label: v, value: v }))} />
            </div>
          </SectionCard>

          {/* 10. Safety */}
          <SectionCard>
            <SectionTitle number={10} title="Safety" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <SelectField label="PPE Required" placeholder="Select option" value={ppeRequired} onChange={setPpeRequired}
                options={['Yes', 'No'].map(v => ({ label: v, value: v }))} />
              <SelectField label="Safety SOP Available" placeholder="Select option" value={safetySop} onChange={setSafetySop}
                options={['Yes', 'No'].map(v => ({ label: v, value: v }))} />
              <SelectField label="Special Process" placeholder="Select option" value={specialProcess} onChange={setSpecialProcess}
                options={['Yes', 'No'].map(v => ({ label: v, value: v }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Certified Operator Required" placeholder="Select option" value={certifiedOperator} onChange={setCertifiedOperator}
                options={['Yes', 'No'].map(v => ({ label: v, value: v }))} />
              <SelectField label="Risk Category" placeholder="Select risk category" value={riskCategory} onChange={setRiskCategory}
                options={['Low', 'Medium', 'High', 'Critical'].map(v => ({ label: v, value: v }))} />
            </div>
          </SectionCard>

          {/* 11. Documents */}
          {/* <SectionCard>
            <SectionTitle number={11} title="Documents" optional />
            <div className="border-2 border-dashed border-slate-200 rounded-lg p-6 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-10 h-10 flex items-center justify-center">
                <Upload className="w-8 h-8 text-slate-300" strokeWidth={1.5} />
              </div>
              <p className="text-xs text-slate-500">Drag and drop files here or</p>
              <button type="button" className="text-xs font-medium text-blue-600 border border-blue-500 rounded px-3 py-1.5 hover:bg-blue-50 transition-colors">
                Browse Files
              </button>
              <p className="text-[10px] text-slate-400">Max file size: 10MB. Allowed types: PDF, JPG, PNG, DOCX, XLSX</p>
            </div>
          </SectionCard> */}
        </div>

        {/* ── Row 5: Integration Settings | Audit Information ── */}
        {/* <div className="grid grid-cols-[1fr_420px] gap-4 items-start"> */}
        <div className="flex flex-col gap-4 items-start">

          {/* 12. Integration Settings */}
          <SectionCard>
            <SectionTitle number={11} title="Integration Settings" />
            <div className="flex items-end gap-4">
              <div className="flex-1 grid grid-cols-3 gap-3">
                <SelectField
                  label="Default Department"
                  placeholder={dataLoading ? 'Loading…' : 'Select department'}
                  value={defaultDept}
                  onChange={setDefaultDept}
                  options={deptOptions}
                />
                <SelectField label="Default Checklist" placeholder="Select checklist" value={defaultChecklist} onChange={setDefaultChecklist}
                  options={['Pre-Op Checklist', 'Post-Op Checklist', 'Safety Checklist'].map(v => ({ label: v, value: v }))} />
              </div>
              <div className="flex items-end gap-6 pb-0.5">
                <div><p className="text-xs text-slate-500 mb-1.5">Auto Assign Supervisor</p><Toggle label="No" value={autoAssignSupervisor} onChange={setAutoAssignSupervisor} /></div>
                <div><p className="text-xs text-slate-500 mb-1.5">Auto Create Maintenance Alerts</p><Toggle label="No" value={autoCreateMaintAlerts} onChange={setAutoCreateMaintAlerts} /></div>
                <div><p className="text-xs text-slate-500 mb-1.5">Auto Create Calibration Alerts</p><Toggle label="No" value={autoCreateCalibAlerts} onChange={setAutoCreateCalibAlerts} /></div>
              </div>
            </div>
          </SectionCard>

          {/* Audit Information */}
          <SectionCard>
            <h2 className="text-sm font-semibold text-slate-800 mb-4">Audit Information</h2>
            <div className="grid grid-cols-4 gap-4">
              {[
                { label: 'WC Code', value: savedCode ?? '-' },
                { label: 'Created On', value: savedAt ?? '-' },
                { label: 'Last Updated By', value: savedAt ? 'Current User' : '-' },
                { label: 'Last Updated On', value: savedAt ?? '-' },
              ].map(item => (
                <div key={item.label}>
                  <p className="text-xs text-slate-500 mb-1">{item.label}</p>
                  <p className={`text-xs font-medium ${savedCode && item.label === 'WC Code' ? 'text-blue-600' : 'text-slate-700'}`}>{item.value}</p>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      </div>

      {/* ── Sticky Bottom Action Bar ── */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-between z-30">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={isSaving}
          className="text-sm text-slate-600 font-medium hover:text-slate-800 transition-colors px-4 py-2 disabled:opacity-50"
        >
          Cancel
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleSave('draft')}
            disabled={isSaving}
            className="flex items-center gap-2 text-sm font-medium text-slate-700 border border-slate-300 rounded px-4 py-2 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
            )}
            Save as Draft
          </button>
          <button
            type="button"
            onClick={() => handleSave('active')}
            disabled={isSaving}
            className="flex items-center gap-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded px-4 py-2 transition-colors disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
            )}
            Save Work Centre
          </button>
        </div>
      </div>
    </div>
  )
}
