'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, AlertCircle } from 'lucide-react'
import { GaugeEquipmentForm, GaugeEquipmentFormValues } from './GaugeEquipmentForm'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

function toFormValues(row: Row): Partial<GaugeEquipmentFormValues> {
  return {
    equipment_name: row.equipment_name || '',
    make: row.make || '',
    model: row.model || '',
    serial_number: row.serial_number || '',
    equipment_type: row.equipment_type || 'Measurement Equipment',
    uom: row.uom || '',
    range_value: row.range_value || '',
    least_count: row.least_count || '',
    accuracy_tolerance: row.accuracy_tolerance || '',
    location: row.location || '',
    calibration_frequency: row.calibration_frequency || '',
    last_calibration_date: row.last_calibration_date ? String(row.last_calibration_date).slice(0, 10) : '',
    calibration_due_date: row.calibration_due_date ? String(row.calibration_due_date).slice(0, 10) : '',
    calibration_standard: row.calibration_standard || '',
    status: row.status || 'Active',
  }
}

export function GaugeEquipmentEdit({ id }: { id: string }) {
  const router = useRouter()
  const [row, setRow] = useState<Row | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/gauge-equipment/${id}`)
      .then(r => r.json())
      .then(j => {
        if (j.error) setError(j.error)
        else setRow(j.equipment)
      })
      .catch(() => setError('Failed to load equipment.'))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
      </div>
    )
  }

  if (error || !row) {
    return (
      <div className="flex flex-col items-center justify-center min-h-64 gap-3">
        <AlertCircle className="w-8 h-8 text-red-400" />
        <p className="text-sm text-slate-600">{error ?? 'Equipment not found.'}</p>
        <button onClick={() => router.back()} className="text-xs text-blue-600 hover:underline">Go back</button>
      </div>
    )
  }

  return (
    <GaugeEquipmentForm
      mode="edit"
      initialValues={{ id, ...toFormValues(row) }}
      onCancelHref={`/dashboard/gauge-equipment-master/${id}`}
    />
  )
}
