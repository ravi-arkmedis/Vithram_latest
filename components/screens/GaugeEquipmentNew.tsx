'use client'

import React from 'react'
import { GaugeEquipmentForm } from './GaugeEquipmentForm'

export function GaugeEquipmentNew() {
  return (
    <GaugeEquipmentForm mode="create" onCancelHref="/dashboard/gauge-equipment-master" />
  )
}
