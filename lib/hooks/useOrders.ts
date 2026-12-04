'use client'

import { useState, useCallback } from 'react'
import { Order, OrderStage, OrderStatus } from '@/lib/types'
import { MOCK_ORDERS_FULL } from '@/lib/constants/mockData'

export function useOrders() {
  const [orders, setOrders] = useState<Order[]>(MOCK_ORDERS_FULL)

  const updateOrderStatus = useCallback((orderId: string, stage: OrderStage, status: OrderStatus) => {
    setOrders(prev => prev.map(order => 
      order.id === orderId 
        ? { 
            ...order, 
            currentStage: stage, 
            status: status,
            stageHistory: [...order.stageHistory, {
              stage,
              status,
              assignedTo: 'System',
              startDate: new Date(),
              notes: `Moved to ${stage}`
            }]
          } 
        : order
    ))
  }, [])

  const getOrdersByStage = useCallback((stage: OrderStage) => {
    return orders.filter(order => order.currentStage === stage)
  }, [orders])

  const getOrdersByStatus = useCallback((status: OrderStatus) => {
    return orders.filter(order => order.status === status)
  }, [orders])

  const getOrdersByDepartment = useCallback((department: string) => {
    // Map department to relevant stages
    const departmentStages: Record<string, OrderStage[]> = {
      'sales': ['sales'],
      'finance': ['finance'],
      'engineering': ['engineering'],
      'planning': ['planning'],
      'stores': ['stores'],
      'purchase': ['purchase'],
      'grn': ['grn'],
      'incoming_qc': ['incoming_qc'],
      'assembly': ['work_order', 'assembly'],
      'final_qc': ['final_qc'],
      'dispatch': ['dispatch']
    }
    const stages = departmentStages[department] || []
    return orders.filter(order => stages.includes(order.currentStage))
  }, [orders])

  const addOrder = useCallback((order: Order) => {
    setOrders(prev => [...prev, order])
  }, [])

  const updateOrderNotes = useCallback((orderId: string, notes: string) => {
    setOrders(prev => prev.map(order =>
      order.id === orderId ? { ...order, notes } : order
    ))
  }, [])

  const getOrderMetrics = useCallback(() => {
    return {
      total: orders.length,
      active: orders.filter(o => o.status === 'in_progress').length,
      completed: orders.filter(o => o.status === 'completed').length,
      delayed: orders.filter(o => o.status === 'delayed').length,
      cancelled: orders.filter(o => o.status === 'cancelled').length,
      totalRevenue: orders.reduce((sum, o) => sum + o.totalValue, 0)
    }
  }, [orders])

  return {
    orders,
    setOrders,
    updateOrderStatus,
    getOrdersByStage,
    getOrdersByStatus,
    getOrdersByDepartment,
    addOrder,
    updateOrderNotes,
    getOrderMetrics
  }
}
