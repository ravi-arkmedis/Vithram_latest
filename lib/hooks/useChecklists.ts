'use client'

import { useState, useCallback } from 'react'
import { DepartmentType } from '@/lib/types'
import { CHECKLIST_MASTERS } from '@/lib/constants/checklists'

export interface CustomChecklistItem {
  id: string
  item: string
  mandatory: boolean
  sequence: number
  completed: boolean
}

export function useChecklists() {
  const [customItems, setCustomItems] = useState<Record<DepartmentType, CustomChecklistItem[]>>({
    sales: [],
    finance: [],
    engineering: [],
    planning: [],
    stores: [],
    purchase: [],
    grn: [],
    incoming_qc: [],
    work_order: [],
    assembly: [],
    final_qc: [],
    dispatch: [],
    accounts: [],
    qms: [],
    testing: []
  })

  // Add a custom checklist item to a department
  const addCustomItem = useCallback((dept: DepartmentType, item: string, mandatory: boolean) => {
    setCustomItems(prev => ({
      ...prev,
      [dept]: [
        ...prev[dept],
        {
          id: `custom-${Date.now()}-${Math.random()}`,
          item,
          mandatory,
          sequence: (prev[dept].length || 0) + 1,
          completed: false
        }
      ]
    }))
  }, [])

  // Remove a custom checklist item
  const removeCustomItem = useCallback((dept: DepartmentType, itemId: string) => {
    setCustomItems(prev => ({
      ...prev,
      [dept]: prev[dept].filter(item => item.id !== itemId)
    }))
  }, [])

  // Get all items (mandatory + custom) for a department
  const getChecklistItems = useCallback((dept: DepartmentType) => {
    const mandatory = CHECKLIST_MASTERS[dept]?.items || []
    const custom = customItems[dept] || []
    return [...mandatory, ...custom]
  }, [customItems])

  // Get custom items for a department
  const getCustomItems = useCallback((dept: DepartmentType) => {
    return customItems[dept] || []
  }, [customItems])

  return {
    customItems,
    addCustomItem,
    removeCustomItem,
    getChecklistItems,
    getCustomItems
  }
}
