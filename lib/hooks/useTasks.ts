'use client'

import { useState } from 'react'
import { AssignedTask, DepartmentType } from '@/lib/types'
import { SAMPLE_TASKS, getTasksForDepartment } from '@/lib/constants/activitiesAndTasks'

export function useTasks() {
  const [tasks, setTasks] = useState<AssignedTask[]>(SAMPLE_TASKS)

  const getTasksByDepartment = (department: DepartmentType) => {
    return getTasksForDepartment(department).sort((a, b) => new Date(b.createdDate).getTime() - new Date(a.createdDate).getTime())
  }

  const getTasksByAssignee = (assignedTo: string) => {
    return tasks.filter(t => t.assignedTo === assignedTo)
  }

  const createTask = (taskData: Omit<AssignedTask, 'id' | 'createdDate'>) => {
    const newTask: AssignedTask = {
      ...taskData,
      id: `task-${Date.now()}`,
      createdDate: new Date(),
    }
    setTasks(prev => [newTask, ...prev])
    return newTask
  }

  const updateTaskStatus = (taskId: string, status: AssignedTask['status']) => {
    setTasks(prev =>
      prev.map(t =>
        t.id === taskId
          ? {
            ...t,
            status,
            completedDate: status === 'completed' ? new Date() : undefined,
          }
          : t
      )
    )
  }

  const assignTask = (taskId: string, assignedTo: string) => {
    setTasks(prev =>
      prev.map(t => t.id === taskId ? { ...t, assignedTo } : t)
    )
  }

  const getTaskStats = (department: DepartmentType) => {
    const deptTasks = getTasksByDepartment(department)
    return {
      total: deptTasks.length,
      open: deptTasks.filter(t => t.status === 'open').length,
      inProgress: deptTasks.filter(t => t.status === 'in_progress').length,
      completed: deptTasks.filter(t => t.status === 'completed').length,
      urgent: deptTasks.filter(t => t.priority === 'urgent').length,
      overdue: deptTasks.filter(t => t.dueDate < new Date() && t.status !== 'completed').length,
    }
  }

  return {
    tasks,
    getTasksByDepartment,
    getTasksByAssignee,
    createTask,
    updateTaskStatus,
    assignTask,
    getTaskStats,
  }
}
