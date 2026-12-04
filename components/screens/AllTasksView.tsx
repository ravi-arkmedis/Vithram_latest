'use client'

import React from 'react'
import { useUser } from '@/context/UserContext'
import { useTasks } from '@/lib/hooks'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, CheckCircle2, Clock, Zap } from 'lucide-react'

export function AllTasksView() {
  const { currentUser } = useUser()
  const { tasks } = useTasks()
  const [filterStatus, setFilterStatus] = React.useState<string>('')
  const [filterPriority, setFilterPriority] = React.useState<string>('')

  // Only owners see all tasks, department heads see their department's tasks
  const visibleTasks = currentUser.role === 'owner'
    ? tasks
    : tasks.filter(t => t.department === currentUser.department)

  let filtered = visibleTasks
  if (filterStatus) filtered = filtered.filter(t => t.status === filterStatus)
  if (filterPriority) filtered = filtered.filter(t => t.priority === filterPriority)

  // Sort by creation date (newest first)
  const sortedTasks = filtered.sort((a, b) => 
    new Date(b.createdDate).getTime() - new Date(a.createdDate).getTime()
  )

  const stats = React.useMemo(() => ({
    total: visibleTasks.length,
    open: visibleTasks.filter(t => t.status === 'open').length,
    inProgress: visibleTasks.filter(t => t.status === 'in_progress').length,
    completed: visibleTasks.filter(t => t.status === 'completed').length,
    blocked: visibleTasks.filter(t => t.status === 'blocked').length,
  }), [visibleTasks])

  const getPriorityIcon = (priority: string) => {
    switch (priority) {
      case 'urgent': return <Zap className="w-4 h-4 text-red-600" />
      case 'high': return <AlertCircle className="w-4 h-4 text-orange-600" />
      default: return null
    }
  }

  const getPriorityBadgeColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'bg-red-100 text-red-700'
      case 'high': return 'bg-orange-100 text-orange-700'
      case 'medium': return 'bg-blue-100 text-blue-700'
      case 'low': return 'bg-green-100 text-green-700'
      default: return 'bg-slate-100 text-slate-700'
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'bg-green-50'
      case 'in_progress': return 'bg-blue-50'
      case 'blocked': return 'bg-red-50'
      case 'open': return 'bg-yellow-50'
      default: return 'bg-slate-50'
    }
  }

  return (
    <div className="space-y-6">
      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs text-slate-600 font-semibold">Total Tasks</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
        </Card>
        <Card className="p-4 bg-yellow-50 border-yellow-200">
          <p className="text-xs text-yellow-700 font-semibold">Open</p>
          <p className="text-2xl font-bold text-yellow-900 mt-1">{stats.open}</p>
        </Card>
        <Card className="p-4 bg-blue-50 border-blue-200">
          <p className="text-xs text-blue-700 font-semibold">In Progress</p>
          <p className="text-2xl font-bold text-blue-900 mt-1">{stats.inProgress}</p>
        </Card>
        <Card className="p-4 bg-green-50 border-green-200">
          <p className="text-xs text-green-700 font-semibold">Completed</p>
          <p className="text-2xl font-bold text-green-900 mt-1">{stats.completed}</p>
        </Card>
        <Card className="p-4 bg-red-50 border-red-200">
          <p className="text-xs text-red-700 font-semibold">Blocked</p>
          <p className="text-2xl font-bold text-red-900 mt-1">{stats.blocked}</p>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div>
          <label className="text-xs text-slate-600 font-semibold">Status:</label>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="mt-1 px-3 py-1 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-600 font-semibold">Priority:</label>
          <select
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            className="mt-1 px-3 py-1 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {/* Tasks List */}
      <Card className="p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-4">
          {currentUser.role === 'owner' ? 'All Tasks' : `${currentUser.department} Tasks`}
        </h3>

        {sortedTasks.length === 0 ? (
          <div className="py-12 text-center">
            <CheckCircle2 className="w-12 h-12 text-green-400 mx-auto mb-3" />
            <p className="text-slate-600">No tasks yet</p>
            {filterStatus || filterPriority ? (
              <p className="text-sm text-slate-500">Try adjusting your filters</p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3 max-h-[600px] overflow-y-auto">
            {sortedTasks.map((task) => (
              <div
                key={task.id}
                className={`p-4 rounded-lg border border-slate-200 ${getStatusColor(task.status)} hover:shadow-md transition-shadow`}
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-semibold text-slate-900 truncate">{task.title}</p>
                      {getPriorityIcon(task.priority)}
                    </div>
                    {task.description && (
                      <p className="text-sm text-slate-600 line-clamp-2">{task.description}</p>
                    )}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Badge className={getPriorityBadgeColor(task.priority)} variant="outline">
                      {task.priority}
                    </Badge>
                    <Badge 
                      variant="outline"
                      className={task.status === 'completed' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-700'}
                    >
                      {task.status === 'in_progress' ? 'In Progress' : task.status}
                    </Badge>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 mt-3">
                  <div className="flex gap-3">
                    <span>Dept: {task.department}</span>
                    <span>Assigned to: {task.assignedTo}</span>
                    <span>By: {task.assignedBy}</span>
                  </div>
                  <span>Due: {new Date(task.dueDate).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
