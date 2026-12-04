'use client'

import { useState } from 'react'
import { Activity, DepartmentType } from '@/lib/types'
import { SAMPLE_ACTIVITIES, getActivitiesForDepartment } from '@/lib/constants/activitiesAndTasks'

export function useActivities() {
  const [activities, setActivities] = useState<Activity[]>(SAMPLE_ACTIVITIES)

  const getActivitiesByOrder = (orderId: string) => {
    return activities.filter(a => a.orderId === orderId).sort((a, b) => b.createdDate.getTime() - a.createdDate.getTime())
  }

  const getActivitiesByDepartment = (orderId: string, department: DepartmentType) => {
    return getActivitiesForDepartment(orderId, department).sort((a, b) => b.createdDate.getTime() - a.createdDate.getTime())
  }

  const addActivity = (activity: Omit<Activity, 'id'>) => {
    const newActivity: Activity = {
      ...activity,
      id: `act-${Date.now()}`,
    }
    setActivities(prev => [newActivity, ...prev])
    return newActivity
  }

  const updateActivityStatus = (activityId: string, status: Activity['status']) => {
    setActivities(prev =>
      prev.map(a => a.id === activityId ? { ...a, status } : a)
    )
  }

  const getActivityStats = (orderId: string, department: DepartmentType) => {
    const deptActivities = getActivitiesByDepartment(orderId, department)
    return {
      total: deptActivities.length,
      completed: deptActivities.filter(a => a.status === 'completed').length,
      inProgress: deptActivities.filter(a => a.status === 'in_progress').length,
      pending: deptActivities.filter(a => a.status === 'pending').length,
      critical: deptActivities.filter(a => a.priority === 'critical').length,
    }
  }

  return {
    activities,
    getActivitiesByOrder,
    getActivitiesByDepartment,
    addActivity,
    updateActivityStatus,
    getActivityStats,
  }
}
