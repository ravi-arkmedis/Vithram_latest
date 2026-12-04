'use client'

import React from 'react'
import { useParams } from 'next/navigation'
import { useUser } from '@/context/UserContext'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Plus, X, Check, AlertCircle, Lock, Loader2, RefreshCw } from 'lucide-react'

interface Member {
  id: string
  name: string
  email: string
  role: string
  department: string
}

interface Task {
  id: string
  title: string
  description: string
  priority: string
  status: string
  due_date: string | null
  created_at: string
  department: string | null
  assigned_to_name: string
  assigned_by_name: string
  assigned_to: string
}

export function DepartmentTeamTasks() {
  const params = useParams()
  const dept = (params?.dept as string) || ''
  const { currentUser } = useUser()

  const [tasks, setTasks] = React.useState<Task[]>([])
  const [tasksLoading, setTasksLoading] = React.useState(true)
  const [members, setMembers] = React.useState<Member[]>([])
  const [membersLoading, setMembersLoading] = React.useState(true)

  const [showCreateForm, setShowCreateForm] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [newTask, setNewTask] = React.useState({
    title: '',
    description: '',
    assigned_to: '',
    priority: 'normal',
    due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
  })

  // Any logged-in user can create tasks: the owner, a member of this department
  // (currentUser.department === dept), and — since every non-owner role in this
  // app is just a regular staff/"user" role — any staff member can also create
  // tasks in departments other than their own.
  const canCreateTask = currentUser.role === 'owner' || currentUser.department === dept || Boolean(currentUser.role)

  // Fetch tasks scoped to this department
  const fetchTasks = React.useCallback(() => {
    if (!dept) return
    setTasksLoading(true)
    fetch(`/api/tasks/my-tasks?department=${dept}`)
      .then(r => r.ok ? r.json() : { tasks: [] })
      .then(json => setTasks(json.tasks || []))
      .catch(() => setTasks([]))
      .finally(() => setTasksLoading(false))
  }, [dept])

  // Fetch members for the assign-to dropdown
  React.useEffect(() => {
    if (!dept) return
    setMembersLoading(true)
    fetch(`/api/departments/members?department=${dept}`)
      .then(r => r.ok ? r.json() : { members: [] })
      .then(json => {
        const m = json.members || []
        setMembers(m)
        if (m.length > 0) setNewTask(prev => ({ ...prev, assigned_to: m[0].id }))
      })
      .catch(() => setMembers([]))
      .finally(() => setMembersLoading(false))
  }, [dept])

  React.useEffect(() => {
    fetchTasks()
  }, [fetchTasks])

  const handleCreateTask = async () => {
    if (!newTask.title.trim() || !newTask.assigned_to) return
    setSubmitting(true)
    try {
      const res = await fetch('/api/tasks/my-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTask.title.trim(),
          description: newTask.description.trim() || null,
          assigned_to: newTask.assigned_to,
          priority: newTask.priority,
          due_date: newTask.due_date || null,
          department: dept,
        }),
      })
      if (res.ok) {
        setNewTask({
          title: '',
          description: '',
          assigned_to: members[0]?.id || '',
          priority: 'normal',
          due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        })
        setShowCreateForm(false)
        fetchTasks()
      }
    } catch (err) {
      console.error('[v0] Error creating department task:', err)
    } finally {
      setSubmitting(false)
    }
  }

  const handleStatusChange = async (taskId: string, status: string) => {
    try {
      await fetch('/api/tasks/my-tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: taskId, status }),
      })
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status } : t))
    } catch (err) {
      console.error('[v0] Error updating task status:', err)
    }
  }

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'bg-red-100 text-red-700'
      case 'high': return 'bg-orange-100 text-orange-700'
      case 'normal':
      case 'medium': return 'bg-blue-100 text-blue-700'
      case 'low': return 'bg-green-100 text-green-700'
      default: return 'bg-slate-100 text-slate-700'
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved': return 'bg-green-50 border-green-200'
      case 'in_progress': return 'bg-blue-50 border-blue-200'
      case 'pending': return 'bg-yellow-50 border-yellow-200'
      case 'awaiting_information': return 'bg-orange-50 border-orange-200'
      default: return 'bg-slate-50 border-slate-200'
    }
  }

  const isOverdue = (dueDate: string | null, status: string) => {
    if (!dueDate || status === 'approved') return false
    return new Date() > new Date(dueDate)
  }

  // Derived stats
  const stats = React.useMemo(() => ({
    total: tasks.length,
    pending: tasks.filter(t => t.status === 'pending').length,
    inProgress: tasks.filter(t => t.status === 'in_progress').length,
    completed: tasks.filter(t => t.status === 'approved').length,
    urgent: tasks.filter(t => t.priority === 'urgent' || t.priority === 'high').length,
    overdue: tasks.filter(t => isOverdue(t.due_date, t.status)).length,
  }), [tasks])

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <Card className="p-3 text-center">
          <p className="text-xs text-slate-600 font-semibold">Total</p>
          <p className="text-2xl font-bold text-slate-900">{tasksLoading ? '—' : stats.total}</p>
        </Card>
        <Card className="p-3 text-center bg-yellow-50 border-yellow-200">
          <p className="text-xs text-yellow-700 font-semibold">Pending</p>
          <p className="text-2xl font-bold text-yellow-900">{tasksLoading ? '—' : stats.pending}</p>
        </Card>
        <Card className="p-3 text-center bg-blue-50 border-blue-200">
          <p className="text-xs text-blue-700 font-semibold">In Progress</p>
          <p className="text-2xl font-bold text-blue-900">{tasksLoading ? '—' : stats.inProgress}</p>
        </Card>
        <Card className="p-3 text-center bg-green-50 border-green-200">
          <p className="text-xs text-green-700 font-semibold">Completed</p>
          <p className="text-2xl font-bold text-green-900">{tasksLoading ? '—' : stats.completed}</p>
        </Card>
        <Card className="p-3 text-center bg-red-50 border-red-200">
          <p className="text-xs text-red-700 font-semibold">High Priority</p>
          <p className="text-2xl font-bold text-red-900">{tasksLoading ? '—' : stats.urgent}</p>
        </Card>
        <Card className="p-3 text-center bg-orange-50 border-orange-200">
          <p className="text-xs text-orange-700 font-semibold">Overdue</p>
          <p className="text-2xl font-bold text-orange-900">{tasksLoading ? '—' : stats.overdue}</p>
        </Card>
      </div>

      {/* Permission gate */}
      {!canCreateTask && (
        <Card className="p-4 bg-slate-50 border-slate-200 flex items-center gap-3">
          <Lock className="w-5 h-5 text-slate-500" />
          <div>
            <p className="font-semibold text-slate-700">Create Task Permission Restricted</p>
            <p className="text-sm text-slate-600">Only the owner or a department member can create tasks for this team.</p>
          </div>
        </Card>
      )}

      {/* Create Task Form */}
      {showCreateForm && canCreateTask && (
        <Card className="p-6 border-2 border-blue-500 bg-blue-50">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-slate-900">Create New Task</h3>
            <Button variant="ghost" size="sm" onClick={() => setShowCreateForm(false)}>
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-semibold text-slate-700">Task Title *</label>
              <input
                type="text"
                value={newTask.title}
                onChange={e => setNewTask({ ...newTask, title: e.target.value })}
                placeholder="Enter task title"
                className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              />
            </div>

            <div>
              <label className="text-sm font-semibold text-slate-700">Description</label>
              <textarea
                value={newTask.description}
                onChange={e => setNewTask({ ...newTask, description: e.target.value })}
                placeholder="Task description"
                rows={3}
                className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="text-sm font-semibold text-slate-700">Assign To *</label>
                {membersLoading ? (
                  <div className="flex items-center gap-2 mt-2 text-slate-500 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading members...
                  </div>
                ) : members.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No members in this department yet.</p>
                ) : (
                  <select
                    value={newTask.assigned_to}
                    onChange={e => setNewTask({ ...newTask, assigned_to: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    {members.map(m => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="text-sm font-semibold text-slate-700">Priority</label>
                <select
                  value={newTask.priority}
                  onChange={e => setNewTask({ ...newTask, priority: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div>
                <label className="text-sm font-semibold text-slate-700">Due Date</label>
                <input
                  type="date"
                  value={newTask.due_date}
                  onChange={e => setNewTask({ ...newTask, due_date: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                />
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setShowCreateForm(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button
                onClick={handleCreateTask}
                disabled={submitting || !newTask.title.trim() || !newTask.assigned_to}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Creating...</> : 'Create Task'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {!showCreateForm && canCreateTask && (
        <div className="flex items-center gap-2">
          <Button onClick={() => setShowCreateForm(true)} className="bg-blue-600 hover:bg-blue-700">
            <Plus className="w-4 h-4 mr-2" />
            Create New Task
          </Button>
          <Button variant="outline" size="sm" onClick={fetchTasks} disabled={tasksLoading}>
            <RefreshCw className={`w-4 h-4 ${tasksLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      )}

      {/* Tasks List */}
      <Card className="p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-4">Team Tasks</h3>

        {tasksLoading ? (
          <div className="flex items-center gap-2 text-slate-500 py-8 justify-center">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm">Loading tasks...</span>
          </div>
        ) : tasks.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8">No tasks assigned to this department yet.</p>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {tasks.map(task => (
              <div
                key={task.id}
                className={`p-4 rounded-lg border-2 ${getStatusColor(task.status)}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-start gap-2">
                      <p className="font-semibold text-slate-900 flex-1">{task.title}</p>
                      {isOverdue(task.due_date, task.status) && (
                        <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" title="Overdue" />
                      )}
                    </div>
                    {task.description && (
                      <p className="text-sm text-slate-600 mt-1">{task.description}</p>
                    )}
                    <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 flex-wrap">
                      <span>Assigned to: <span className="font-semibold text-slate-700">{task.assigned_to_name}</span></span>
                      <span>By: <span className="font-semibold text-slate-700">{task.assigned_by_name}</span></span>
                      {task.due_date && (
                        <span>Due: <span className="font-semibold text-slate-700">{new Date(task.due_date).toLocaleDateString()}</span></span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 items-end flex-shrink-0">
                    <Badge className={getPriorityColor(task.priority)}>
                      {task.priority}
                    </Badge>
                    {task.status === 'in_progress' && (
                      <Button
                        size="sm"
                        onClick={() => handleStatusChange(task.id, 'approved')}
                        className="bg-green-600 hover:bg-green-700 text-xs"
                      >
                        <Check className="w-3 h-3 mr-1" />
                        Complete
                      </Button>
                    )}
                    {task.status === 'pending' && (
                      <Button
                        size="sm"
                        onClick={() => handleStatusChange(task.id, 'in_progress')}
                        className="bg-blue-600 hover:bg-blue-700 text-xs"
                      >
                        Start
                      </Button>
                    )}
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      task.status === 'approved' ? 'bg-green-100 text-green-700' :
                      task.status === 'in_progress' ? 'bg-blue-100 text-blue-700' :
                      task.status === 'awaiting_information' ? 'bg-orange-100 text-orange-700' :
                      'bg-yellow-100 text-yellow-700'
                    }`}>
                      {task.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
