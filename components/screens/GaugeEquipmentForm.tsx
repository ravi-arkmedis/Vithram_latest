'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Calendar, ChevronDown, Loader2, IdCard, Ruler, ShieldCheck } from 'lucide-react'

// ─── Reusable primitives (mirrors WorkCenterNew's form styling) ──────────────

function SectionCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-white border border-slate-200 rounded-lg p-5 ${className}`}>
      {children}
    </div>
  )
}

function SectionTitle({ number, title, icon }: { number: number; title: string; icon: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-4">
      <span className="text-slate-500">{icon}</span>
      <span>{number}. {title}</span>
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

function SelectField({
  label, placeholder, required, options, value, onChange,
}: {
  label: string; placeholder: string; required?: boolean
  options: { label: string; value: string }[]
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
  label, placeholder, required, value, onChange,
}: {
  label: string; placeholder: string; required?: boolean
  value: string; onChange: (v: string) => void
}) {
  return (
    <div>
      <Label required={required}>{label}</Label>
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        className={inputCls}
      />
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

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GaugeEquipmentFormValues {
  equipment_name: string
  make: string
  model: string
  serial_number: string
  equipment_type: string
  uom: string
  range_value: string
  least_count: string
  accuracy_tolerance: string
  location: string
  calibration_frequency: string
  last_calibration_date: string
  calibration_due_date: string
  calibration_standard: string
  status: string
}

export const emptyGaugeEquipmentForm: GaugeEquipmentFormValues = {
  equipment_name: '',
  make: '',
  model: '',
  serial_number: '',
  equipment_type: 'Measurement Equipment',
  uom: '',
  range_value: '',
  least_count: '',
  accuracy_tolerance: '',
  location: '',
  calibration_frequency: '',
  last_calibration_date: '',
  calibration_due_date: '',
  calibration_standard: '',
  status: 'Active',
}

// ─── Component ────────────────────────────────────────────────────────────────

export function GaugeEquipmentForm({
  mode,
  initialValues,
  onCancelHref,
}: {
  mode: 'create' | 'edit'
  initialValues?: Partial<GaugeEquipmentFormValues> & { id?: string }
  onCancelHref: string
}) {
  const router = useRouter()
  const [values, setValues] = useState<GaugeEquipmentFormValues>({
    ...emptyGaugeEquipmentForm,
    ...initialValues,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof GaugeEquipmentFormValues>(key: K, v: GaugeEquipmentFormValues[K]) =>
    setValues(prev => ({ ...prev, [key]: v }))

  const handleSubmit = async () => {
    if (!values.equipment_name.trim()) {
      setError('Equipment Name is required.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const url = mode === 'create' ? '/api/gauge-equipment' : `/api/gauge-equipment/${initialValues?.id}`
      const method = mode === 'create' ? 'POST' : 'PUT'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save.')
        return
      }
      const id = mode === 'create' ? json.equipment?.id : initialValues?.id
      router.push(`/dashboard/gauge-equipment-master/${id}`)
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h1 className="text-lg font-bold text-slate-900">
          {mode === 'create' ? 'Add New Gauge / Inspection Equipment' : 'Edit Gauge / Inspection Equipment'}
        </h1>
        <p className="text-xs text-slate-500">Fill in the identification, technical and calibration details below.</p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded px-4 py-2.5 text-xs text-red-700">{error}</div>
      )}

      {/* 1. Identification & General Data */}
      <SectionCard>
        <SectionTitle number={1} title="Identification & General Data" icon={<IdCard className="w-4 h-4" />} />
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <InputField label="Equipment Name" placeholder="e.g. Digital Vernier Caliper" required value={values.equipment_name} onChange={v => set('equipment_name', v)} />
          <InputField label="Make" placeholder="e.g. Mitutoyo" value={values.make} onChange={v => set('make', v)} />
          <InputField label="Model" placeholder="e.g. CD-6 ASX" value={values.model} onChange={v => set('model', v)} />
          <InputField label="Serial Number" placeholder="e.g. SN-102938" value={values.serial_number} onChange={v => set('serial_number', v)} />
          <SelectField
            label="Type" placeholder="Select type" required
            options={[
              { label: 'Test Equipment', value: 'Test Equipment' },
              { label: 'Measurement Equipment', value: 'Measurement Equipment' },
            ]}
            value={values.equipment_type} onChange={v => set('equipment_type', v)}
          />
        </div>
      </SectionCard>

      {/* 2. Technical Parameters */}
      <SectionCard>
        <SectionTitle number={2} title="Technical Parameters" icon={<Ruler className="w-4 h-4" />} />
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <InputField label="UOM" placeholder="e.g. mm" value={values.uom} onChange={v => set('uom', v)} />
          <InputField label="Range" placeholder="e.g. 0-25mm" value={values.range_value} onChange={v => set('range_value', v)} />
          <InputField label="Least Count / Resolution" placeholder="e.g. 0.01mm" value={values.least_count} onChange={v => set('least_count', v)} />
          <InputField label="Accuracy / Tolerance" placeholder="e.g. ±0.02mm" value={values.accuracy_tolerance} onChange={v => set('accuracy_tolerance', v)} />
          <InputField label="Location / Department" placeholder="e.g. QC Lab" value={values.location} onChange={v => set('location', v)} />
        </div>
      </SectionCard>

      {/* 3. Calibration & Quality Control Parameters */}
      <SectionCard>
        <SectionTitle number={3} title="Calibration & Quality Control Parameters" icon={<ShieldCheck className="w-4 h-4" />} />
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <InputField label="Calibration Frequency" placeholder="e.g. 6 Months" value={values.calibration_frequency} onChange={v => set('calibration_frequency', v)} />
          <DateField label="Last Calibration Date" value={values.last_calibration_date} onChange={v => set('last_calibration_date', v)} />
          <DateField label="Calibration Due Date" value={values.calibration_due_date} onChange={v => set('calibration_due_date', v)} />
          <InputField label="Calibration Standard / Reference" placeholder="e.g. ISO 17025 / NIST" value={values.calibration_standard} onChange={v => set('calibration_standard', v)} />
          <SelectField
            label="Status" placeholder="Select status" required
            options={[
              { label: 'Active', value: 'Active' },
              { label: 'Inactive', value: 'Inactive' },
              { label: 'Under Calibration', value: 'Under Calibration' },
              { label: 'Scrapped', value: 'Scrapped' },
            ]}
            value={values.status} onChange={v => set('status', v)}
          />
        </div>
      </SectionCard>

      {/* Actions */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => router.push(onCancelHref)}
          className="px-4 py-2 border border-slate-300 rounded text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-semibold disabled:opacity-50"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {mode === 'create' ? 'Save Equipment' : 'Save Changes'}
        </button>
      </div>
    </div>
  )
}
