'use client'

import { useState, useCallback } from 'react'
import { WorkOrder, WOStatus } from '@/lib/types'
import { MOCK_WORK_ORDERS } from '@/lib/constants/mockData'

export function useWorkOrders() {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>(MOCK_WORK_ORDERS)

  const updateWorkOrderStatus = useCallback((workOrderId: string, status: WOStatus) => {
    setWorkOrders(prev => prev.map(wo =>
      wo.id === workOrderId ? { ...wo, status } : wo
    ))
  }, [])

  const updateOperationStatus = useCallback((workOrderId: string, operationId: string, completedQty: number, rejectedQty: number) => {
    setWorkOrders(prev => prev.map(wo => {
      if (wo.id === workOrderId) {
        const updatedOps = wo.operations.map(op => {
          if (op.operationId === operationId) {
            const pendingQty = wo.totalQuantity - completedQty - rejectedQty
            return { ...op, completedQuantity: completedQty, rejectedQuantity: rejectedQty, pendingQuantity: pendingQty }
          }
          return op
        })
        const totalCompleted = updatedOps.reduce((sum, op) => sum + op.completedQuantity, 0)
        const completionPercentage = (totalCompleted / wo.totalQuantity) * 100
        return { ...wo, operations: updatedOps, completionPercentage, status: completionPercentage === 100 ? 'completed' : 'in_progress' }
      }
      return wo
    }))
  }, [])

  const getWorkOrdersByDepartment = useCallback((department: string) => {
    return workOrders.filter(wo => wo.department === department)
  }, [workOrders])

  const getWorkOrdersByStatus = useCallback((status: WOStatus) => {
    return workOrders.filter(wo => wo.status === status)
  }, [workOrders])

  const getActiveWorkOrders = useCallback(() => {
    return workOrders.filter(wo => wo.status === 'in_progress' || wo.status === 'pending')
  }, [workOrders])

  const getWorkOrderMetrics = useCallback((department?: string) => {
    const filtered = department 
      ? workOrders.filter(wo => wo.department === department)
      : workOrders
    
    return {
      total: filtered.length,
      active: filtered.filter(wo => wo.status === 'in_progress').length,
      pending: filtered.filter(wo => wo.status === 'pending').length,
      completed: filtered.filter(wo => wo.status === 'completed').length,
      rejected: filtered.filter(wo => wo.status === 'rejected').length,
      averageCompletion: filtered.length > 0 
        ? filtered.reduce((sum, wo) => sum + wo.completionPercentage, 0) / filtered.length 
        : 0
    }
  }, [workOrders])

  return {
    workOrders,
    setWorkOrders,
    updateWorkOrderStatus,
    updateOperationStatus,
    getWorkOrdersByDepartment,
    getWorkOrdersByStatus,
    getActiveWorkOrders,
    getWorkOrderMetrics
  }
}
