'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  ChevronDown,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Plus,
  X,
  Send,
  Clock,
} from 'lucide-react'
import { TaskCard } from '@/components/shared/TaskCard'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SupabaseOrder {
  id: string
  order_number: string
  customer_name: string | null
  current_stage: string
  risk_score: string
  status: string
}

interface ChecklistItem {
  id: string
  checklist_item: string
  description?: string
  is_mandatory: boolean
  sequence: number
  completed: boolean
  completed_at?: string | null
  status?: 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
  priority?: 'high' | 'normal' | 'low'
}

interface UserProfile {
  id: string
  name: string
  email: string
  department: string
  role: string
}

interface CustomTask {
  id: string
  title: string
  description: string
  assigned_to_name: string
  assigned_by_name: string
  priority: 'high' | 'normal' | 'low'
  due_date: string | null
  status: 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
  created_at: string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MyTasksView() {
  // Orders state
  const [orders, setOrders] = React.useState<SupabaseOrder[]>([])
  const [ordersLoading, setOrdersLoading] = React.useState(true)
  const [dropdownOpen, setDropdownOpen] = React.useState(false)
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(null)
  const dropdownRef = React.useRef<HTMLDivElement>(null)

  // Checklist state
  const [checklistItems, setChecklistItems] = React.useState<ChecklistItem[]>([])
  const [checklistLoading, setChecklistLoading] = React.useState(false)
  const [checklistStats, setChecklistStats] = React.useState({ total: 0, completed: 0, mandatory: 0 })
  // Maps order_checklist id -> checklist_executions.id so handlers can call the right APIs
  const [executionIdMap, setExecutionIdMap] = React.useState<Record<string, string>>({})
  // Maps order_checklist id -> real execution status from DB
  const [executionStatusMap, setExecutionStatusMap] = React.useState<Record<string, string>>({})
  // Maps order_checklist id -> comments array
  const [executionCommentsMap, setExecutionCommentsMap] = React.useState<Record<string, Array<{ id: string; author: string; text: string; date: string }>>>({})

  // Current user profile (fetched from /api/admin/users or inferred)
  const [currentUserDept, setCurrentUserDept] = React.useState<string>('')
  const [currentUserId, setCurrentUserId] = React.useState<string>('')

  // Custom tasks state
  const [customTasks, setCustomTasks] = React.useState<CustomTask[]>([])
  const [customTasksLoading, setCustomTasksLoading] = React.useState(false)

  // Add Task modal state
  const [showAddTask, setShowAddTask] = React.useState(false)
  const [allUsers, setAllUsers] = React.useState<UserProfile[]>([])
  const [usersLoading, setUsersLoading] = React.useState(false)
  const [taskForm, setTaskForm] = React.useState({
    title: '',
    description: '',
    assigned_to: '',
    priority: 'normal' as 'high' | 'normal' | 'low',
    due_date: '',
  })
  const [taskFormSubmitting, setTaskFormSubmitting] = React.useState(false)
  const [taskFormError, setTaskFormError] = React.useState<string | null>(null)

  // Close dropdown on outside click
  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Fetch current user profile, orders, and custom tasks on mount
  // fetchCurrentUser must resolve FIRST so dept is available for order selection
  React.useEffect(() => {
    fetchCurrentUser().then(() => {
      fetchOrders()
      fetchCustomTasks()
    })
  }, [])

  async function fetchCurrentUser(): Promise<string> {
    try {
      const res = await fetch('/api/auth/me')
      if (res.ok) {
        const data = await res.json()
        const dept = data.user?.department || ''
        const id = data.user?.id || ''
        setCurrentUserDept(dept)
        setCurrentUserId(id)
        return dept
      }
    } catch {
      // silently fail
    }
    return ''
  }

  async function fetchOrders() {
    setOrdersLoading(true)
    try {
      const res = await fetch('/api/orders')
      const data = await res.json()
      setOrders(data.orders || [])
    } catch {
      setOrders([])
    } finally {
      setOrdersLoading(false)
    }
  }

  async function fetchCustomTasks() {
    setCustomTasksLoading(true)
    try {
      const res = await fetch('/api/tasks/my-tasks')
      if (res.ok) {
        const data = await res.json()
        setCustomTasks(data.tasks || [])
      }
    } catch {
      setCustomTasks([])
    } finally {
      setCustomTasksLoading(false)
    }
  }

  async function fetchChecklistForOrder(orderId: string, dept: string) {
    if (!dept) return
    setChecklistLoading(true)
    setChecklistItems([])
    setExecutionIdMap({})
    setExecutionStatusMap({})
    setExecutionCommentsMap({})
    try {
      const res = await fetch(`/api/checklists/by-department?department=${encodeURIComponent(dept)}&order_id=${orderId}`)
      const data = await res.json()
      const items: ChecklistItem[] = data.items || []
      setChecklistItems(items)
      setChecklistStats({
        total: data.total_count || items.length,
        completed: data.completed_count || items.filter((i: ChecklistItem) => i.completed).length,
        mandatory: data.mandatory_count || items.filter((i: ChecklistItem) => i.is_mandatory).length,
      })

      // Upsert execution records for each item and load real status + comments
      const execMap: Record<string, string> = {}
      const statusMap: Record<string, string> = {}
      const commentsMap: Record<string, Array<{ id: string; author: string; text: string; date: string }>> = {}

      await Promise.all(items.map(async (item) => {
        try {
          const execRes = await fetch('/api/checklists/execute', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              order_id: orderId,
              department: dept,
              order_checklist_id: item.id,
              is_completed: item.completed,
            }),
          })
          if (execRes.ok) {
            const execData = await execRes.json()
            const execRow = execData?.data?.[0] || execData?.data
            const execId = execRow?.id
            if (execId) {
              execMap[item.id] = execId
              // Use the execution's own status (may differ from order_checklists.completed)
              statusMap[item.id] = execRow?.status || (item.completed ? 'approved' : 'pending')

              // Fetch comments for this execution
              const commRes = await fetch(`/api/tasks/comments?execution_id=${execId}`)
              if (commRes.ok) {
                const commData = await commRes.json()
                commentsMap[item.id] = (commData.comments || []).map((c: any) => ({
                  id: c.id,
                  author: 'User',
                  text: c.comment_text,
                  date: new Date(c.created_at).toLocaleDateString(),
                }))
              }
            }
          }
        } catch { /* skip — handlers will no-op if no exec id */ }
      }))

      setExecutionIdMap(execMap)
      setExecutionStatusMap(statusMap)
      setExecutionCommentsMap(commentsMap)
    } catch {
      setChecklistItems([])
    } finally {
      setChecklistLoading(false)
    }
  }

  async function handleOrderSelect(orderId: string) {
    setSelectedOrderId(orderId)
    setDropdownOpen(false)
    // Always re-fetch profile to ensure we have the latest dept value
    const dept = await fetchCurrentUser()
    fetchChecklistForOrder(orderId, dept)
  }

  async function handleStatusChange(itemId: string, newStatus: string) {
    const executionId = executionIdMap[itemId]
    if (!executionId) return
    const res = await fetch('/api/tasks/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checklist_execution_id: executionId, new_status: newStatus }),
    })
    if (!res.ok) throw new Error('Failed to update status')
    if (selectedOrderId && currentUserDept) {
      await fetchChecklistForOrder(selectedOrderId, currentUserDept)
    }
  }

  async function handleAddComment(itemId: string, comment: string) {
    const executionId = executionIdMap[itemId]
    if (!executionId) return
    const res = await fetch('/api/tasks/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checklist_execution_id: executionId, comment_text: comment }),
    })
    if (!res.ok) throw new Error('Failed to add comment')
    // Refresh comments for this item
    const commRes = await fetch(`/api/tasks/comments?execution_id=${executionId}`)
    if (commRes.ok) {
      const commData = await commRes.json()
      setExecutionCommentsMap(prev => ({
        ...prev,
        [itemId]: (commData.comments || []).map((c: any) => ({
          id: c.id,
          author: 'User',
          text: c.comment_text,
          date: new Date(c.created_at).toLocaleDateString(),
        })),
      }))
    }
  }

  async function handleAddDocument(itemId: string, file: File) {
    const executionId = executionIdMap[itemId]
    if (!executionId) return
    const formData = new FormData()
    formData.append('file', file)
    formData.append('execution_id', executionId)
    const res = await fetch('/api/tasks/documents', { method: 'POST', body: formData })
    if (!res.ok) throw new Error('Failed to upload document')
  }

  // Add Task modal helpers
  async function openAddTaskModal() {
    setShowAddTask(true)
    setTaskFormError(null)
    if (allUsers.length === 0) {
      setUsersLoading(true)
      try {
        const res = await fetch('/api/users/list')
        if (res.ok) {
          const data = await res.json()
          setAllUsers(data.users || [])
          if (data.users?.length > 0) {
            setTaskForm(f => ({ ...f, assigned_to: data.users[0].id }))
          }
        }
      } catch {
        // fall through
      } finally {
        setUsersLoading(false)
      }
    }
  }

  async function handleCreateTask() {
    if (!taskForm.title.trim()) {
      setTaskFormError('Task title is required')
      return
    }
    if (!taskForm.assigned_to) {
      setTaskFormError('Please select a user to assign this task to')
      return
    }
    setTaskFormSubmitting(true)
    setTaskFormError(null)
    try {
      const res = await fetch('/api/tasks/my-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: taskForm.title,
          description: taskForm.description,
          assigned_to: taskForm.assigned_to,
          priority: taskForm.priority,
          due_date: taskForm.due_date || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to create task')
      setShowAddTask(false)
      setTaskForm({ title: '', description: '', assigned_to: allUsers[0]?.id || '', priority: 'normal', due_date: '' })
      await fetchCustomTasks()
    } catch (err: any) {
      setTaskFormError(err.message || 'Failed to create task')
    } finally {
      setTaskFormSubmitting(false)
    }
  }

  async function handleCustomTaskStatusChange(taskId: string, newStatus: string) {
    const res = await fetch('/api/tasks/my-tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: taskId, status: newStatus }),
    })
    if (!res.ok) throw new Error('Failed to update status')
    await fetchCustomTasks()
  }

  const selectedOrder = orders.find(o => o.id === selectedOrderId)

  const completionPct = checklistStats.total > 0
    ? Math.round((checklistStats.completed / checklistStats.total) * 100)
    : 0

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">My Tasks</h1>
          <p className="text-slate-600 mt-1">
            {currentUserDept
              ? `Showing checklist tasks for your department: ${currentUserDept.replace('_', ' ')}`
              : 'Select an order to view your department checklist tasks'}
          </p>
        </div>
        <Button onClick={openAddTaskModal} className="bg-blue-600 hover:bg-blue-700 gap-2">
          <Plus className="w-4 h-4" /> Add Task
        </Button>
      </div>

      {/* Order Selector */}
      <div className="flex items-center gap-4 flex-wrap">
        <span className="text-sm font-semibold text-slate-600 flex-shrink-0">Select order:</span>
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(prev => !prev)}
            disabled={ordersLoading || orders.length === 0}
            className="flex items-center gap-3 px-4 py-2.5 bg-white border border-slate-300 rounded-lg shadow-sm hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-w-72 disabled:opacity-50"
          >
            {ordersLoading ? (
              <span className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading orders...
              </span>
            ) : selectedOrder ? (
              <span className="flex items-center gap-2 flex-1 min-w-0">
                <span className="font-mono font-bold text-blue-700 text-sm">{selectedOrder.order_number}</span>
                <span className="text-slate-500 text-sm truncate">{selectedOrder.customer_name || 'No customer'}</span>
                {selectedOrder.risk_score === 'high' && (
                  <span className="ml-auto flex-shrink-0 text-xs font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">HIGH</span>
                )}
              </span>
            ) : (
              <span className="text-sm text-slate-500">Select an order to view your tasks</span>
            )}
            <ChevronDown className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {dropdownOpen && (
            <div className="absolute top-full left-0 mt-1 w-96 bg-white border border-slate-200 rounded-lg shadow-xl z-30 max-h-72 overflow-y-auto">
              {orders.length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-500">No orders available</p>
              ) : (
                orders.map(order => (
                  <button
                    key={order.id}
                    onClick={() => handleOrderSelect(order.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0 text-left ${selectedOrderId === order.id ? 'bg-blue-50' : ''
                      }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-blue-700 text-sm">{order.order_number}</span>
                        {order.risk_score === 'high' && (
                          <span className="text-xs font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">HIGH RISK</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {order.customer_name || 'No customer'} &bull; {order.current_stage}
                      </p>
                    </div>
                    {selectedOrderId === order.id && (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 flex-shrink-0" />
                    )}
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {selectedOrder && (
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${selectedOrder.status === 'completed' ? 'bg-green-100 text-green-700'
            : selectedOrder.status === 'on_hold' ? 'bg-orange-100 text-orange-700'
              : selectedOrder.status === 'cancelled' ? 'bg-red-100 text-red-700'
                : 'bg-blue-100 text-blue-700'
            }`}>
            {selectedOrder.status?.replace('_', ' ').toUpperCase()}
          </span>
        )}
      </div>

      {/* ── Checklist section ── */}
      {selectedOrderId && (
        <div className="space-y-4">
          {/* Stats bar */}
          {!checklistLoading && checklistItems.length > 0 && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border border-blue-200 flex items-center gap-8">
              <div>
                <p className="text-xs text-slate-500 font-medium">Total Tasks</p>
                <p className="text-2xl font-bold text-slate-900">{checklistStats.total}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">Completed</p>
                <p className="text-2xl font-bold text-emerald-600">{checklistStats.completed}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">Required</p>
                <p className="text-2xl font-bold text-red-500">{checklistStats.mandatory}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">Pending</p>
                <p className="text-2xl font-bold text-emerald-600">{!checklistStats.completed || 0}</p>
              </div>
              <div className="ml-auto flex flex-col items-end gap-1 min-w-32">
                <p className="text-xs text-slate-500 font-medium">{completionPct}% complete</p>
                <div className="w-32 h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 rounded-full transition-all duration-500"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Department label */}
          {currentUserDept && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500">Department:</span>
              <span className="text-sm font-bold text-slate-800 capitalize bg-slate-100 px-2.5 py-1 rounded-md">
                {currentUserDept.replace(/_/g, ' ')}
              </span>
            </div>
          )}

          {checklistLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : !currentUserDept ? (
            <Card className="p-8 text-center bg-amber-50 border-amber-200">
              <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
              <p className="font-semibold text-slate-800 mb-1">Department not found</p>
              <p className="text-sm text-slate-600">Your user profile does not have a department assigned. Please ask an admin to set your department.</p>
            </Card>
          ) : checklistItems.length === 0 ? (
            <Card className="p-10 text-center bg-slate-50">
              <CheckCircle2 className="w-12 h-12 text-green-400 mx-auto mb-3" />
              <p className="font-semibold text-slate-800 mb-1">No checklist items</p>
              <p className="text-sm text-slate-500">There are no checklist items configured for your department on this order.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {checklistItems
                .slice()
                .sort((a, b) => a.sequence - b.sequence)
                .map(item => (
                  <TaskCard
                    key={item.id}
                    id={item.id}
                    taskName={item.checklist_item}
                    description={item.description || ''}
                    status={(executionStatusMap[item.id] || item.status || (item.completed ? 'approved' : 'pending')) as any}
                    priority={item.is_mandatory ? 'high' : (item.priority || 'normal')}
                    comments={executionCommentsMap[item.id] || []}
                    documents={[]}
                    onStatusChange={(status) => handleStatusChange(item.id, status)}
                    onAddComment={(comment) => handleAddComment(item.id, comment)}
                    onAddDocument={(file) => handleAddDocument(item.id, file)}
                  />
                ))}
            </div>
          )}
        </div>
      )}

      {/* ── Custom Tasks section ── */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-slate-900">Assigned Tasks</h2>
          {customTasksLoading && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
        </div>

        {!customTasksLoading && customTasks.length === 0 && (
          <Card className="p-8 text-center bg-slate-50">
            <Clock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 text-sm">No custom tasks assigned yet. Use &quot;Add Task&quot; to create one.</p>
          </Card>
        )}

        {customTasks.map(task => (
          <TaskCard
            key={task.id}
            id={task.id}
            taskName={task.title}
            description={task.description || ''}
            status={task.status}
            priority={task.priority}
            dueDate={task.due_date ? new Date(task.due_date).toLocaleDateString() : undefined}
            assignee={task.assigned_to_name}
            assignedBy={task.assigned_by_name}
            comments={[]}
            documents={[]}
            onStatusChange={(status) => handleCustomTaskStatusChange(task.id, status)}
            onAddComment={async () => { }}
            onAddDocument={async () => { }}
          />
        ))}
      </div>

      {/* ── Add Task Modal ── */}
      {showAddTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-lg font-bold text-slate-900">Create New Task</h3>
              <button
                onClick={() => { setShowAddTask(false); setTaskFormError(null) }}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="px-6 py-5 space-y-4">
              {taskFormError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {taskFormError}
                </div>
              )}

              {/* Title */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Task Title <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={taskForm.title}
                  onChange={e => setTaskForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Review customer PO documents"
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-400"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Description</label>
                <textarea
                  value={taskForm.description}
                  onChange={e => setTaskForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="Add task details or instructions..."
                  rows={3}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-400 resize-none"
                />
              </div>

              {/* Assign To */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Assign To <span className="text-red-500">*</span></label>
                {usersLoading ? (
                  <div className="flex items-center gap-2 text-sm text-slate-500 py-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading users...
                  </div>
                ) : (
                  <select
                    value={taskForm.assigned_to}
                    onChange={e => setTaskForm(f => ({ ...f, assigned_to: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-400 bg-white"
                  >
                    <option value="">Select a user</option>
                    {allUsers.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.department?.replace(/_/g, ' ')})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Priority + Due Date */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Priority</label>
                  <select
                    value={taskForm.priority}
                    onChange={e => setTaskForm(f => ({ ...f, priority: e.target.value as 'high' | 'normal' | 'low' }))}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-400 bg-white"
                  >
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Due Date</label>
                  <input
                    type="date"
                    value={taskForm.due_date}
                    onChange={e => setTaskForm(f => ({ ...f, due_date: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-400"
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50">
              <Button
                variant="outline"
                onClick={() => { setShowAddTask(false); setTaskFormError(null) }}
                disabled={taskFormSubmitting}
              >
                Cancel
              </Button>
              <Button
                onClick={handleCreateTask}
                disabled={taskFormSubmitting}
                className="bg-blue-600 hover:bg-blue-700 gap-2"
              >
                {taskFormSubmitting
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating...</>
                  : <><Send className="w-4 h-4" /> Create Task</>
                }
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
