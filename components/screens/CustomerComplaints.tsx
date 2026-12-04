'use client'

import React, { useState, useEffect } from 'react'
import { ChevronDown, AlertTriangle, X, Paperclip } from 'lucide-react'
import { StatCard } from '@/components/shared/StatCard'
import { TableSkeleton, EmptyTableState } from '@/components/shared/TableStates'
import { SuccessConfirmation } from '@/components/shared/SuccessConfirmation'

// ── Types ────────────────────────────────────────────────────────────────────

type Severity = 'Critical' | 'Major' | 'Minor'
type Status = 'Open' | 'Under Investigation' | 'CAPA Created' | 'Closed'
type StepStatus = 'Done' | 'Progress' | 'Pending'

interface Complaint {
  id: string
  date: string
  customer: string
  order: string
  product: string
  type: string
  severity: Severity
  assignedDept: string
  issue: string
  status: Status
  owner: string
}

interface InvestigationStep {
  label: string
  status: StepStatus
  // Present only for steps backed by a dedicated DB column that has no other
  // write path (added via scripts/049_...sql) — these are the only ones the
  // checkbox toggle in the UI is allowed to write to. Steps without a
  // dbField (e.g. ones already filled in from the complaint creation form)
  // stay read-only here to avoid clobbering data entered elsewhere.
  dbField?: keyof DbComplaint
  kind?: 'text' | 'timestamp'
}

interface CommStep {
  label: string
  status: StepStatus
  dbField?: keyof DbComplaint
  kind?: 'text' | 'timestamp'
}

interface OrderOption {
  id: string
  order_number: string
  customer_name: string | null
  product?: string | null
}

interface DepartmentOption {
  id: string
  name: string
}

// ── Static mock data ──────────────────────────────────────────────────────────

const COMPLAINTS: Complaint[] = [
  {
    id: 'CC-2405-001',
    date: '20 May',
    customer: 'FlowTech Industries',
    order: 'VT-2401',
    product: 'Chemical Process Pump',
    type: 'Leakage',
    severity: 'Critical',
    assignedDept: 'QC / Assembly',
    issue: 'Leakage reported after installation',
    status: 'Under Investigation',
    owner: 'QC / Assembly',
  },
  {
    id: 'CC-2405-002',
    date: '22 May',
    customer: 'AquaPure Systems',
    order: 'VT-2402',
    product: 'Pump Assembly',
    type: 'Noise / Vibration',
    severity: 'Major',
    assignedDept: 'Production',
    issue: 'Excessive noise during operation',
    status: 'CAPA Created',
    owner: 'Production',
  },
  {
    id: 'CC-2405-003',
    date: '24 May',
    customer: 'ChemLine Process',
    order: 'VT-2403',
    product: 'SS Process Pump',
    type: 'Documentation Missing',
    severity: 'Minor',
    assignedDept: 'Dispatch',
    issue: 'Missing documentation in shipment',
    status: 'Open',
    owner: 'Dispatch',
  },
]

const INVESTIGATION_STEPS: InvestigationStep[] = [
  { label: 'Root cause category selected', status: 'Done' },
  { label: 'Initial findings recorded', status: 'Done' },
  { label: 'Containment action assigned', status: 'Done' },
  { label: 'Corrective action pending', status: 'Progress' },
  { label: 'Preventive action pending', status: 'Progress' },
  { label: 'Target date pending', status: 'Pending' },
]

const COMM_STEPS: CommStep[] = [
  { label: 'Complaint received', status: 'Done' },
  { label: 'Acknowledgement sent', status: 'Done' },
  { label: 'Investigation started', status: 'Progress' },
  { label: 'Interim update pending', status: 'Pending' },
  { label: 'Resolution pending', status: 'Pending' },
  { label: 'Customer closure confirmation pending', status: 'Pending' },
]

const DOCUMENTS = [
  'Customer complaint email',
  'Complaint photos / videos',
  'Service report',
  'NCR record',
  'CAPA evidence',
  'Customer closure confirmation',
]

const RISK_ALERTS = [
  { id: 'CC-2405-001', desc: 'Leakage - Under Investigation' },
  { id: 'CC-2405-002', desc: 'Noise / Vibration - CAPA Created' },
  { id: 'CC-2405-003', desc: 'Documentation Missing - Open' },
]

const DEFAULT_COMPLAINT_TYPES = [
  'Leakage',
  'Noise / Vibration',
  'Performance Issue',
  'Documentation Missing',
  'Damage in Transit',
  'Other',
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function SeverityBadge({ severity }: { severity: Severity }) {
  const styles: Record<Severity, string> = {
    Critical: 'bg-red-100 text-red-600 border border-red-200',
    Major: 'bg-orange-100 text-orange-600 border border-orange-200',
    Minor: 'bg-slate-100 text-slate-500 border border-slate-200',
  }
  return (
    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${styles[severity]}`}>
      {severity}
    </span>
  )
}

function LiveBadge({ color }: { color: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${color}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      Live
    </span>
  )
}

function StepIcon({ status }: { status: StepStatus }) {
  if (status === 'Done') {
    return (
      <span className="flex-shrink-0 w-5 h-5 rounded flex items-center justify-center bg-green-500 text-white text-xs font-bold">
        ✓
      </span>
    )
  }
  if (status === 'Progress') {
    return <span className="flex-shrink-0 w-5 h-5 rounded-full bg-orange-500" />
  }
  return <span className="flex-shrink-0 w-5 h-5 rounded-full border-2 border-slate-300 bg-white" />
}

function StepBadge({ status }: { status: StepStatus }) {
  const styles: Record<StepStatus, string> = {
    Done: 'bg-green-100 text-green-700 border border-green-200',
    Progress: 'bg-orange-100 text-orange-600 border border-orange-200',
    Pending: 'bg-slate-100 text-slate-500 border border-slate-200',
  }
  return (
    <span className={`ml-auto px-2.5 py-0.5 rounded-full text-xs font-semibold ${styles[status]}`}>
      {status}
    </span>
  )
}

function FilterSelect({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (v: string) => void
  options: string[]
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none w-full border border-slate-300 rounded-lg px-4 py-2.5 pr-9 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
    </div>
  )
}

// ── Field components used in the modal ───────────────────────────────────────

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-sm font-bold text-slate-800 mb-1.5">
      {children}
    </label>
  )
}

function TextInput({
  value,
  onChange,
  placeholder,
  readOnly,
}: {
  value: string
  onChange?: (v: string) => void
  placeholder?: string
  readOnly?: boolean
}) {
  return (
    <input
      type="text"
      value={value}
      readOnly={readOnly}
      onChange={e => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 ${readOnly ? 'bg-slate-50 text-slate-500' : 'bg-white'}`}
    />
  )
}

function DateInput({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  return (
    <input
      type="date"
      value={value}
      onChange={e => onChange(e.target.value)}
      className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
    />
  )
}

function ModalSelect({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (v: string) => void
  options: string[]
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="appearance-none w-full border border-slate-300 rounded-lg px-3 py-2.5 pr-8 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
      >
        <option value="">-- Select --</option>
        {options.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
    </div>
  )
}

// ── Register Complaint Modal ──────────────────────────────────────────────────

function generateComplaintNo() {
  const now = new Date()
  const yy = String(now.getFullYear()).slice(2)
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const rand = String(Math.floor(Math.random() * 900) + 100)
  return `CC-${yy}${mm}-${rand}`
}

function todayISO() {
  return new Date().toISOString().split('T')[0]
}

interface RegisterModalProps {
  onClose: () => void
  onCreated: () => void
}

function RegisterComplaintModal({ onClose, onCreated }: RegisterModalProps) {
  const [orders, setOrders] = useState<OrderOption[]>([])
  const [departments, setDepartments] = useState<DepartmentOption[]>([])
  const [complaintTypes, setComplaintTypes] = useState<string[]>(DEFAULT_COMPLAINT_TYPES)
  const [newTypeInput, setNewTypeInput] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [showSuccess, setShowSuccess] = useState(false)

  // Form fields
  const [complaintNo] = useState(generateComplaintNo())
  const [date, setDate] = useState(todayISO())
  const [customer, setCustomer] = useState('')
  const [selectedOrderNo, setSelectedOrderNo] = useState('')
  const [product, setProduct] = useState('')
  const [pumpSerial, setPumpSerial] = useState('')
  const [complaintType, setComplaintType] = useState('')
  const [severity, setSeverity] = useState('')
  const [assignedDept, setAssignedDept] = useState('')
  const [targetClosureDate, setTargetClosureDate] = useState('')
  const [warrantyStatus, setWarrantyStatus] = useState('')
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null)
  const [description, setDescription] = useState('')
  const [containmentAction, setContainmentAction] = useState('')

  // Fetch orders and departments on mount
  useEffect(() => {
    fetch('/api/orders')
      .then(r => r.json())
      .then(data => {
        if (data.orders) setOrders(data.orders)
      })
      .catch(() => { })

    fetch('/api/admin/departments')
      .then(r => r.json())
      .then(data => {
        if (data.departments) setDepartments(data.departments)
      })
      .catch(() => { })
  }, [])

  // When order is selected, autofill customer
  function handleOrderSelect(orderNo: string) {
    setSelectedOrderNo(orderNo)
    const found = orders.find(o => o.order_number === orderNo)
    if (found) {
      setCustomer(found.customer_name ?? '')
    } else {
      setCustomer('')
    }
  }

  async function handleSubmit() {
    setSubmitError('')
    setSubmitting(true)
    try {
      // Upload evidence file if present
      let evidenceFilePath: string | null = null
      if (evidenceFile) {
        const formData = new FormData()
        formData.append('file', evidenceFile)
        formData.append('folder', 'complaints')
        const uploadRes = await fetch('/api/orders/upload', { method: 'POST', body: formData })
        const uploadData = await uploadRes.json()
        if (uploadRes.ok) evidenceFilePath = uploadData.filePath ?? null
      }

      // Find order_id from selected order number
      const selectedOrder = orders.find(o => o.order_number === selectedOrderNo)

      const res = await fetch('/api/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          complaint_no: complaintNo,
          date,
          customer: customer || null,
          order_id: selectedOrder?.id ?? null,
          order_number: selectedOrderNo || null,
          product: product || null,
          pump_serial_no: pumpSerial || null,
          complaint_type: complaintType || null,
          severity: severity || null,
          assigned_department: assignedDept || null,
          target_closure_date: targetClosureDate || null,
          warranty_status: warrantyStatus || null,
          description: description || null,
          initial_containment_action: containmentAction || null,
          evidence_file_path: evidenceFilePath,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setSubmitError(json.error ?? 'Failed to register complaint')
        return
      }
      setShowSuccess(true)
      setTimeout(() => {
        onCreated()
        onClose()
      }, 2500)
    } catch {
      setSubmitError('Unexpected error. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function handleAddComplaintType() {
    const trimmed = newTypeInput.trim()
    if (trimmed && !complaintTypes.includes(trimmed)) {
      setComplaintTypes(prev => [...prev, trimmed])
      setComplaintType(trimmed)
      setNewTypeInput('')
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
        onClick={e => { if (e.target === e.currentTarget) onClose() }}
      >
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl mx-4 relative">

          {/* Modal Header */}
          <div className="flex items-start justify-between px-8 pt-8 pb-5 border-b border-slate-200">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900">Register New Customer Complaint</h2>
              <p className="mt-1 text-sm text-slate-500">
                Create complaint record and trigger investigation workflow.
              </p>
            </div>
            <button
              onClick={onClose}
              className="ml-6 flex-shrink-0 w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5 text-slate-600" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="px-8 py-7 space-y-6">

            {/* Row 1: Complaint No / Date / Customer */}
            <div className="grid grid-cols-3 gap-6">
              <div>
                <FieldLabel>Complaint No</FieldLabel>
                <TextInput value={complaintNo} readOnly />
              </div>
              <div>
                <FieldLabel>Date</FieldLabel>
                <DateInput value={date} onChange={setDate} />
              </div>
              <div>
                <FieldLabel>Customer</FieldLabel>
                <TextInput
                  value={customer}
                  onChange={setCustomer}
                  placeholder="Customer name"
                />
              </div>
            </div>

            {/* Row 2: Order No / Product / Pump Serial No */}
            <div className="grid grid-cols-3 gap-6">
              <div>
                <FieldLabel>Order No</FieldLabel>
                <div className="relative">
                  <select
                    value={selectedOrderNo}
                    onChange={e => handleOrderSelect(e.target.value)}
                    className="appearance-none w-full border border-slate-300 rounded-lg px-3 py-2.5 pr-8 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value="">VT-2401</option>
                    {orders.map(o => (
                      <option key={o.id} value={o.order_number}>
                        {o.order_number}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                </div>
              </div>
              <div>
                <FieldLabel>Product</FieldLabel>
                <TextInput
                  value={product}
                  onChange={setProduct}
                  placeholder="Chemical Process Pump"
                />
              </div>
              <div>
                <FieldLabel>Pump Serial No</FieldLabel>
                <TextInput
                  value={pumpSerial}
                  onChange={setPumpSerial}
                  placeholder="Pump / equipment serial"
                />
              </div>
            </div>

            {/* Row 3: Complaint Type / Severity / Assigned Department */}
            <div className="grid grid-cols-3 gap-6">
              <div>
                <FieldLabel>Complaint Type</FieldLabel>
                <ModalSelect
                  value={complaintType}
                  onChange={setComplaintType}
                  options={complaintTypes}
                />
                {/* Add dynamic type */}
                <div className="flex gap-2 mt-2">
                  <input
                    type="text"
                    value={newTypeInput}
                    onChange={e => setNewTypeInput(e.target.value)}
                    placeholder="Add custom type..."
                    className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-400"
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddComplaintType() } }}
                  />
                  <button
                    type="button"
                    onClick={handleAddComplaintType}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold text-slate-700 transition-colors"
                  >
                    + Add
                  </button>
                </div>
              </div>
              <div>
                <FieldLabel>Severity</FieldLabel>
                <ModalSelect
                  value={severity}
                  onChange={setSeverity}
                  options={['Critical', 'Major', 'Minor']}
                />
              </div>
              <div>
                <FieldLabel>Assigned Department</FieldLabel>
                <div className="relative">
                  <select
                    value={assignedDept}
                    onChange={e => setAssignedDept(e.target.value)}
                    className="appearance-none w-full border border-slate-300 rounded-lg px-3 py-2.5 pr-8 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value="">QC / Assembly</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                </div>
              </div>
            </div>

            {/* Row 4: Target Closure Date / Warranty Status / Evidence Upload */}
            <div className="grid grid-cols-3 gap-6">
              <div>
                <FieldLabel>Target Closure Date</FieldLabel>
                <DateInput value={targetClosureDate} onChange={setTargetClosureDate} />
              </div>
              <div>
                <FieldLabel>Warranty Status</FieldLabel>
                <ModalSelect
                  value={warrantyStatus}
                  onChange={setWarrantyStatus}
                  options={['Under Warranty', 'Out of Warranty', 'To Be Verified']}
                />
              </div>
              <div>
                <FieldLabel>Evidence Upload</FieldLabel>
                <div className="flex items-center gap-2 border border-slate-300 rounded-lg px-3 py-2.5 bg-white">
                  <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700">
                    <span className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 text-xs font-medium transition-colors">
                      <Paperclip className="w-3 h-3" />
                      Choose Files
                    </span>
                    <span className="text-slate-400 text-xs truncate max-w-[120px]">
                      {evidenceFile ? evidenceFile.name : 'No file chosen'}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={e => setEvidenceFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Full width: Customer Complaint Description */}
            <div>
              <FieldLabel>Customer Complaint Description</FieldLabel>
              <textarea
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Describe customer issue, site condition, reported symptoms..."
                rows={4}
                className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              />
            </div>

            {/* Full width: Initial Containment Action */}
            <div>
              <FieldLabel>Initial Containment Action</FieldLabel>
              <textarea
                value={containmentAction}
                onChange={e => setContainmentAction(e.target.value)}
                placeholder="Describe the initial containment actions taken..."
                rows={4}
                className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              />
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-3 px-8 py-5 border-t border-slate-200">
            {submitError && (
              <p className="text-sm text-red-600 mr-auto">{submitError}</p>
            )}
            <button
              onClick={onClose}
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 active:bg-slate-100 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="px-7 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-bold shadow-sm hover:shadow-md transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? 'Registering...' : 'Register Complaint'}
            </button>
          </div>
        </div>
      </div>

      {showSuccess && (
        <SuccessConfirmation
          title="Complaint Registered"
          message="Customer complaint has been successfully created and investigation workflow initiated."
          autoClose={2500}
          onClose={() => {
            setShowSuccess(false)
            onCreated()
            onClose()
          }}
        />
      )}
    </>
  )
}

// ── Main Component ───────────────────────────���────────────────────────────────

interface DbComplaint {
  id: string
  complaint_no: string
  date: string
  customer: string | null
  order_number: string | null
  product: string | null
  complaint_type: string | null
  severity: string | null
  assigned_department: string | null
  status: string
  description?: string | null
  initial_containment_action?: string | null
  target_closure_date?: string | null
  // Investigation + Action fields (added via scripts/049_complaints_investigation_communication_fields.sql)
  // Optional/nullable since they won't exist until that migration is run.
  root_cause_category?: string | null
  initial_findings?: string | null
  corrective_action?: string | null
  preventive_action?: string | null
  // Customer Communication Timeline fields (same migration)
  acknowledgement_sent_at?: string | null
  investigation_started_at?: string | null
  interim_update_sent_at?: string | null
  resolution_sent_at?: string | null
  customer_closure_confirmed_at?: string | null
}

function isDbComplaint(c: DbComplaint | Complaint): c is DbComplaint {
  return 'complaint_no' in c
}

// Normalizes either a real DB complaint or a static mock complaint into the
// shape the "Selected Complaint Detail" card renders.
function getComplaintDetail(c: DbComplaint | Complaint) {
  if (isDbComplaint(c)) {
    return {
      id: c.complaint_no,
      customer: c.customer,
      order: c.order_number,
      product: c.product,
      issue: c.description,
      severity: c.severity,
      status: c.status,
      owner: c.assigned_department,
    }
  }
  return {
    id: c.id,
    customer: c.customer,
    order: c.order,
    product: c.product,
    issue: c.issue,
    severity: c.severity,
    status: c.status,
    owner: c.owner,
  }
}

// Investigation + Action steps derived from the selected complaint's real
// fields. Falls back to the static INVESTIGATION_STEPS demo data only when
// the selection is the static mock complaint (i.e. no real complaints exist
// in the DB yet), preserving current behavior in that case.
function getInvestigationSteps(c: DbComplaint | Complaint): InvestigationStep[] {
  if (!isDbComplaint(c)) return INVESTIGATION_STEPS
  return [
    { label: 'Root cause category selected', status: c.root_cause_category ? 'Done' : 'Pending', dbField: 'root_cause_category', kind: 'text' },
    { label: 'Initial findings recorded', status: c.initial_findings ? 'Done' : 'Pending', dbField: 'initial_findings', kind: 'text' },
    // Containment action + target date are captured on the complaint
    // creation form (initial_containment_action / target_closure_date), so
    // they stay read-only here rather than toggleable, to avoid this
    // checklist clobbering data entered on that form.
    { label: 'Containment action assigned', status: c.initial_containment_action ? 'Done' : 'Pending' },
    { label: 'Corrective action pending', status: c.corrective_action ? 'Done' : 'Pending', dbField: 'corrective_action', kind: 'text' },
    { label: 'Preventive action pending', status: c.preventive_action ? 'Done' : 'Pending', dbField: 'preventive_action', kind: 'text' },
    { label: 'Target date pending', status: c.target_closure_date ? 'Done' : 'Pending' },
  ]
}

// Customer Communication Timeline steps derived from the selected
// complaint's real timestamps. Same static fallback as above.
function getCommSteps(c: DbComplaint | Complaint): CommStep[] {
  if (!isDbComplaint(c)) return COMM_STEPS
  return [
    { label: 'Complaint received', status: 'Done' }, // true as soon as the complaint record exists; not toggleable
    { label: 'Acknowledgement sent', status: c.acknowledgement_sent_at ? 'Done' : 'Pending', dbField: 'acknowledgement_sent_at', kind: 'timestamp' },
    { label: 'Investigation started', status: c.investigation_started_at ? 'Done' : 'Pending', dbField: 'investigation_started_at', kind: 'timestamp' },
    { label: 'Interim update pending', status: c.interim_update_sent_at ? 'Done' : 'Pending', dbField: 'interim_update_sent_at', kind: 'timestamp' },
    { label: 'Resolution pending', status: c.resolution_sent_at ? 'Done' : 'Pending', dbField: 'resolution_sent_at', kind: 'timestamp' },
    { label: 'Customer closure confirmation pending', status: c.customer_closure_confirmed_at ? 'Done' : 'Pending', dbField: 'customer_closure_confirmed_at', kind: 'timestamp' },
  ]
}

export function CustomerComplaints() {
  const [selectedId, setSelectedId] = useState<string>('CC-2405-001')
  const [filterStatus, setFilterStatus] = useState('All Status')
  const [filterCustomer, setFilterCustomer] = useState('All Customers')
  const [filterSeverity, setFilterSeverity] = useState('All Severity')
  const [filterDept, setFilterDept] = useState('All Departments')
  const [showRegisterModal, setShowRegisterModal] = useState(false)
  const [dbComplaints, setDbComplaints] = useState<DbComplaint[]>([])
  const [loadingComplaints, setLoadingComplaints] = useState(true)

  function fetchComplaints() {
    setLoadingComplaints(true)
    fetch('/api/complaints')
      .then(r => r.json())
      .then(data => {
        if (data.complaints) setDbComplaints(data.complaints)
      })
      .catch(() => { })
      .finally(() => setLoadingComplaints(false))
  }

  useEffect(() => {
    fetchComplaints()
  }, [])

  // Toggles a single checklist item's Done/Pending state on a real DB
  // complaint and persists it via PATCH /api/complaints/[id]. Only steps
  // with a `dbField` (see getInvestigationSteps/getCommSteps) are callable
  // from the UI, so this never touches fields owned by the creation form.
  const [togglingField, setTogglingField] = useState<string | null>(null)
  function toggleStep(complaint: DbComplaint, step: InvestigationStep | CommStep) {
    if (!step.dbField) return
    const fieldKey = step.dbField
    const previousValue = complaint[fieldKey] ?? null
    const currentlyDone = Boolean(previousValue)
    const nextValue = currentlyDone ? null : (step.kind === 'timestamp' ? new Date().toISOString() : 'Completed')

    setTogglingField(fieldKey)
    // Optimistic update so the checkbox responds immediately.
    setDbComplaints(prev => prev.map(c => c.id === complaint.id ? { ...c, [fieldKey]: nextValue } : c))

    fetch(`/api/complaints/${complaint.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [fieldKey]: nextValue }),
    })
      .then(r => r.json())
      .then(data => {
        // Revert to the original value on failure; adopt the server's
        // returned row on success (keeps updated_at etc. in sync).
        setDbComplaints(prev => prev.map(c =>
          c.id === complaint.id ? (data.complaint ?? { ...c, [fieldKey]: previousValue }) : c
        ))
      })
      .catch(() => {
        setDbComplaints(prev => prev.map(c => c.id === complaint.id ? { ...c, [fieldKey]: previousValue } : c))
      })
      .finally(() => setTogglingField(null))
  }

  // Table shows real DB complaints; fall back to static COMPLAINTS if db is empty
  const tableComplaints = dbComplaints.length > 0 ? dbComplaints : COMPLAINTS

  // Selected complaint is looked up from whichever list the table is
  // currently showing (real DB complaints, or the static mock list when the
  // DB has no complaints yet), so the detail/investigation/communication
  // sections below always reflect the row actually selected.
  const selectedRaw = tableComplaints.find((c) => {
    const cid = isDbComplaint(c) ? c.complaint_no : c.id
    return cid === selectedId
  }) ?? tableComplaints[0]
  const selected = getComplaintDetail(selectedRaw)
  const investigationSteps = getInvestigationSteps(selectedRaw)
  const commSteps = getCommSteps(selectedRaw)

  // Risk alerts computed from real open/critical-or-major complaints when
  // DB data exists; falls back to the static demo alerts otherwise.
  const riskAlerts = dbComplaints.length > 0
    ? dbComplaints
        .filter((c) => c.status !== 'Closed' && (c.severity === 'Critical' || c.severity === 'Major'))
        .map((c) => ({ id: c.complaint_no, desc: `${c.complaint_type || 'Complaint'} - ${c.status}` }))
    : RISK_ALERTS

  const openCount = COMPLAINTS.filter((c) => c.status !== 'Closed').length
  const criticalCount = COMPLAINTS.filter((c) => c.severity === 'Critical').length
  const investigationCount = COMPLAINTS.filter((c) => c.status === 'Under Investigation').length
  const capaCount = COMPLAINTS.filter((c) => c.status === 'CAPA Created').length
  const closedCount = 12

  return (
    <>
      {showRegisterModal && (
        <RegisterComplaintModal
          onClose={() => setShowRegisterModal(false)}
          onCreated={fetchComplaints}
        />
      )}

      <div className="space-y-6">
        {/* ── Page Header ──────────────��──────────────────────────────────────── */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 leading-tight">
              Customer Complaints Management
            </h1>
            <p className="mt-1 text-sm text-slate-500 max-w-xl">
              Track customer complaints from receipt to investigation, NCR/CAPA, communication and closure evidence.
            </p>
          </div>
          <button
            onClick={() => setShowRegisterModal(true)}
            className="bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-sm px-6 py-3 rounded-xl leading-snug text-center whitespace-nowrap transition-all duration-200 shadow-sm hover:shadow-md"
          >
            Register<br />Complaint
          </button>
        </div>

        {/* ── Stat Cards ──────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-5 gap-4">
          <StatCard title="Open Complaints" count={openCount} badgeText="Live" badgeColor="red" accentColor="red" />
          <StatCard title="Critical" count={criticalCount} badgeText="Live" badgeColor="red" accentColor="red" />
          <StatCard title="Under Investigation" count={investigationCount} badgeText="Live" badgeColor="orange" accentColor="orange" />
          <StatCard title="CAPA Created" count={capaCount} badgeText="Live" badgeColor="blue" accentColor="blue" />
          <StatCard title="Closed This Month" count={closedCount} badgeText="Live" badgeColor="green" accentColor="green" />
        </div>

        {/* ── Filters ─────────────────────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <FilterSelect value={filterStatus} onChange={setFilterStatus} options={['All Status', 'Open', 'Under Investigation', 'CAPA Created', 'Closed']} />
            </div>
            <div className="flex-1">
              <FilterSelect value={filterCustomer} onChange={setFilterCustomer} options={['All Customers', 'FlowTech Industries', 'AquaPure Systems', 'ChemLine Process']} />
            </div>
            <div className="flex-1">
              <FilterSelect value={filterSeverity} onChange={setFilterSeverity} options={['All Severity', 'Critical', 'Major', 'Minor']} />
            </div>
            <div className="flex-1">
              <FilterSelect value={filterDept} onChange={setFilterDept} options={['All Departments', 'QC / Assembly', 'Production', 'Dispatch']} />
            </div>
            <button className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm px-6 py-2.5 rounded-lg transition-colors whitespace-nowrap">
              Apply Filters
            </button>
          </div>
        </div>

        {/* ── Table + Risk Alerts ─────────────────────────────────────────────── */}
        <div className="flex gap-4">
          <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Customer Complaint Register</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    {['Complaint No', 'Date', 'Customer', 'Order', 'Product', 'Type', 'Severity', 'Assigned Dept'].map((h) => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-600 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loadingComplaints ? (
                    <TableSkeleton rows={3} />
                  ) : tableComplaints.length === 0 ? (
                    <EmptyTableState message="No complaints found. Register a new complaint to get started." />
                  ) : tableComplaints.map((c) => {
                    // Support both DB rows and static mock shape
                    const rowId = (c as DbComplaint).complaint_no ?? (c as Complaint).id
                    const rowDate = (c as DbComplaint).date ?? (c as Complaint).date
                    const rowCustomer = (c as DbComplaint).customer ?? (c as Complaint).customer
                    const rowOrder = (c as DbComplaint).order_number ?? (c as Complaint).order
                    const rowProduct = (c as DbComplaint).product ?? (c as Complaint).product
                    const rowType = (c as DbComplaint).complaint_type ?? (c as Complaint).type
                    const rowSeverity = ((c as DbComplaint).severity ?? (c as Complaint).severity) as Severity
                    const rowDept = (c as DbComplaint).assigned_department ?? (c as Complaint).assignedDept
                    return (
                      <tr
                        key={rowId}
                        onClick={() => setSelectedId(rowId)}
                        className={`border-b border-slate-50 cursor-pointer transition-all hover:bg-blue-50 ${selectedId === rowId ? 'bg-blue-50' : ''}`}
                      >
                        <td className="px-4 py-4">
                          <button onClick={() => setSelectedId(rowId)} className="text-blue-600 font-semibold hover:underline text-left">
                            {rowId}
                          </button>
                        </td>
                        <td className="px-4 py-4 text-slate-700 whitespace-nowrap">
                          {rowDate ? new Date(rowDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—'}
                        </td>
                        <td className="px-4 py-4 text-slate-700">{rowCustomer || '—'}</td>
                        <td className="px-4 py-4 text-slate-700">{rowOrder || '—'}</td>
                        <td className="px-4 py-4 text-slate-700">{rowProduct || '—'}</td>
                        <td className="px-4 py-4 text-slate-700">{rowType || '—'}</td>
                        <td className="px-4 py-4">
                          {rowSeverity ? <SeverityBadge severity={rowSeverity} /> : <span className="text-slate-400 text-xs">—</span>}
                        </td>
                        <td className="px-4 py-4 text-slate-700">{rowDept || '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="w-72 flex-shrink-0 bg-red-50 rounded-2xl border border-red-100 shadow-sm p-5">
            <h2 className="text-base font-bold text-red-600 mb-4">Complaint Risk Alerts</h2>
            <div className="space-y-3">
              {riskAlerts.length === 0 ? (
                <p className="text-sm text-slate-500">No active risk alerts.</p>
              ) : riskAlerts.map((a) => (
                <div key={a.id} className="bg-white rounded-xl border border-red-100 p-3 flex gap-2 items-start">
                  <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-slate-700">
                    <span className="font-semibold text-blue-600">{a.id}</span>: {a.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Detail + Investigation + Quality Actions ─────────────────────────── */}
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-base font-bold text-slate-900 mb-5">Selected Complaint Detail</h2>
            <div className="space-y-3 text-sm">
              {[
                { label: 'Complaint:', value: selected.id, color: 'text-blue-600' },
                { label: 'Customer:', value: selected.customer, color: 'text-blue-600' },
                { label: 'Order:', value: selected.order, color: 'text-blue-600' },
                { label: 'Product:', value: selected.product, color: 'text-slate-700' },
                { label: 'Issue:', value: selected.issue, color: 'text-blue-600' },
                { label: 'Severity:', value: selected.severity, color: 'text-red-500' },
                { label: 'Status:', value: selected.status, color: 'text-blue-600' },
                { label: 'Owner:', value: selected.owner, color: 'text-slate-700' },
              ].map(({ label, value, color }) => (
                <div key={label} className="flex gap-2">
                  <span className="font-bold text-slate-900 whitespace-nowrap">{label}</span>
                  <span className={color}>{value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-base font-bold text-slate-900 mb-5">Investigation + Action</h2>
            <div className="space-y-4">
              {investigationSteps.map((step) => {
                const canToggle = isDbComplaint(selectedRaw) && !!step.dbField
                const isBusy = !!step.dbField && togglingField === step.dbField
                return (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => canToggle && isDbComplaint(selectedRaw) && toggleStep(selectedRaw, step)}
                    disabled={!canToggle || isBusy}
                    className={`w-full flex items-center gap-3 text-left rounded-lg -mx-2 px-2 py-1 ${canToggle ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'} ${isBusy ? 'opacity-50' : ''}`}
                  >
                    <StepIcon status={step.status} />
                    <span className="text-sm text-slate-700 flex-1">{step.label}</span>
                    <StepBadge status={step.status} />
                  </button>
                )
              })}
            </div>
          </div>

          {/* <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-base font-bold text-slate-900 mb-5">Linked Quality Actions</h2>
            <div className="space-y-3">
              <button className="w-full bg-red-600 hover:bg-red-700 text-white font-bold text-sm py-3 rounded-xl transition-colors">Create NCR</button>
              <button className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm py-3 rounded-xl transition-colors">Create CAPA</button>
              <button className="w-full border-2 border-slate-200 hover:bg-slate-50 text-slate-900 font-bold text-sm py-3 rounded-xl transition-colors">Create Service Visit</button>
              <button className="w-full border-2 border-slate-200 hover:bg-slate-50 text-slate-900 font-bold text-sm py-3 rounded-xl transition-colors">Replacement Request</button>
              <button className="w-full border-2 border-slate-200 hover:bg-slate-50 text-slate-900 font-bold text-sm py-3 rounded-xl transition-colors">Upload Evidence</button>
            </div>
          </div> */}
        </div>

        {/* ── Communication Timeline + Documents ──────────────────────────────── */}
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-base font-bold text-slate-900 mb-5">Customer Communication Timeline</h2>
            <div className="space-y-4">
              {commSteps.map((step) => {
                const canToggle = isDbComplaint(selectedRaw) && !!step.dbField
                const isBusy = !!step.dbField && togglingField === step.dbField
                return (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => canToggle && isDbComplaint(selectedRaw) && toggleStep(selectedRaw, step)}
                    disabled={!canToggle || isBusy}
                    className={`w-full flex items-center gap-3 text-left rounded-lg -mx-2 px-2 py-1 ${canToggle ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'} ${isBusy ? 'opacity-50' : ''}`}
                  >
                    <StepIcon status={step.status} />
                    <span className={`text-sm ${step.status === 'Pending' ? 'text-blue-500' : 'text-slate-700'}`}>
                      {step.label}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-base font-bold text-slate-900 mb-5">Documents / Evidence</h2>
            <div className="space-y-2">
              {DOCUMENTS.map((doc) => (
                <div key={doc} className="flex items-center gap-3 border border-slate-200 rounded-xl px-4 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                  <span className="text-slate-800 font-bold text-base leading-none select-none">|</span>
                  <span className="text-sm font-medium text-orange-500 hover:underline">{doc}</span>
                </div>
              ))}
            </div>
          </div> */}
        </div>
      </div>
    </>
  )
}
