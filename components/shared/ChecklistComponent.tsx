'use client'

import React, { useEffect, useState } from 'react'
import { Loader2, AlertCircle } from 'lucide-react'
import { TaskCard } from './TaskCard'

interface ChecklistExecution {
  id: string
  checklist_item_id: string
  checklist_item: string
  description?: string
  is_mandatory: boolean
  status: 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
  priority?: 'high' | 'normal' | 'low'
  due_date?: string
  created_at?: string
  completed_at?: string | null
  completed_by_name?: string | null
}

interface ChecklistComponentProps {
  department: string
  orderId?: string
  readOnly?: boolean
}

export function ChecklistComponent({
  department,
  orderId,
  readOnly = false,
}: ChecklistComponentProps) {
  const [items, setItems] = useState<ChecklistExecution[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState({ completed: 0, total: 0, approved: 0 })
  const [documentsByTask, setDocumentsByTask] = useState<Record<string, Array<{ id: string; name: string; url: string; type: string }>>>({})


  useEffect(() => {
    fetchChecklist()
  }, [department, orderId])

  async function fetchChecklist() {
    setLoading(true)
    setError(null)
    try {
      const url = `/api/checklists/by-department?department=${department}${orderId ? `&order_id=${orderId}` : ''}`
      const res = await fetch(url)
      const data = await res.json()
      const fetchedItems: ChecklistExecution[] = data.items || []
      setItems(fetchedItems)
      setStats({
        completed: fetchedItems.filter(i => i.status === 'approved').length,
        total: fetchedItems.length,
        approved: fetchedItems.filter(i => i.status === 'approved').length,
      })
      // Fetch documents for each task in parallel
      if (fetchedItems.length > 0) {
        const docEntries = await Promise.all(
          fetchedItems.map(async (item) => {
            try {
              const r = await fetch(`/api/tasks/documents?execution_id=${item.id}`)
              if (!r.ok) return [item.id, []] as const
              const d = await r.json()
              const docs = (d.documents || []).map((doc: any) => ({
                id: doc.id,
                name: doc.document_name,
                url: doc.document_url,
                type: doc.document_type,
              }))
              return [item.id, docs] as const
            } catch {
              return [item.id, []] as const
            }
          })
        )
        setDocumentsByTask(Object.fromEntries(docEntries))
      }
    } catch (err) {
      console.error('[ChecklistComponent] Error fetching checklist:', err)
      setError('Failed to load checklist')
    } finally {
      setLoading(false)
    }
  }

  async function handleStatusChange(taskId: string, newStatus: string) {
    try {
      const res = await fetch('/api/tasks/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checklist_execution_id: taskId,
          new_status: newStatus,
        }),
      })

      if (!res.ok) throw new Error('Failed to update status')
      await fetchChecklist()
    } catch (err) {
      console.error('[v0] Error updating status:', err)
      alert('Failed to update task status')
    }
  }

  async function handleAddComment(taskId: string, comment: string) {
    try {
      const res = await fetch('/api/tasks/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checklist_execution_id: taskId,
          comment_text: comment,
        }),
      })

      if (!res.ok) throw new Error('Failed to add comment')
      // Optionally refresh to show comment
    } catch (err) {
      console.error('[v0] Error adding comment:', err)
      alert('Failed to add comment')
    }
  }

  async function handleAddDocument(taskId: string, file: File) {
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('execution_id', taskId)

      const res = await fetch('/api/tasks/documents', {
        method: 'POST',
        body: formData,
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Failed to upload document')
      }
      // Refresh documents for this task
      await fetchDocuments(taskId)
    } catch (err: any) {
      console.error('[ChecklistComponent] Error uploading document:', err)
      alert(err.message || 'Failed to upload document')
    }
  }

  async function fetchDocuments(taskId: string) {
    try {
      const res = await fetch(`/api/tasks/documents?execution_id=${taskId}`)
      if (!res.ok) return
      const data = await res.json()
      setDocumentsByTask(prev => ({ ...prev, [taskId]: data.documents || [] }))
    } catch (err) {
      console.error('[ChecklistComponent] Error fetching documents:', err)
    }
  }

  async function handleDeleteDocument(taskId: string, docId: string) {
    if (!confirm('Delete this document?')) return
    try {
      const res = await fetch(`/api/tasks/documents?id=${docId}`, { method: 'DELETE' })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Failed to delete document')
      }
      await fetchDocuments(taskId)
    } catch (err: any) {
      console.error('[ChecklistComponent] Error deleting document:', err)
      alert(err.message || 'Failed to delete document')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header with Stats */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg p-4 border border-blue-200">
        <h3 className="font-bold text-slate-900 mb-2 capitalize">{department} Checklist</h3>
        <div className="flex gap-6">
          <div>
            <p className="text-xs text-slate-600">Total Tasks</p>
            <p className="text-2xl font-bold text-slate-900">{stats.total}</p>
          </div>
          <div>
            <p className="text-xs text-slate-600">In Progress</p>
            <p className="text-2xl font-bold text-blue-600">—</p>
          </div>
          <div>
            <p className="text-xs text-slate-600">Approved</p>
            <p className="text-2xl font-bold text-emerald-600">{stats.approved}</p>
          </div>
          <div className="ml-auto pt-3">
            <div className="w-24 h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all"
                style={{ width: `${stats.total > 0 ? (stats.approved / stats.total) * 100 : 0}%` }}
              />
            </div>
            <p className="text-xs text-slate-600 text-right mt-1">Completion</p>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 mt-0.5" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {/* Tasks List */}
      {items.length === 0 ? (
        <div className="text-center py-8 text-slate-500">
          <p>No tasks in this checklist</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(item => (
            <TaskCard
              key={item.id}
              id={item.id}
              taskName={item.checklist_item}
              description={item.description || ''}
              status={item.status}
              priority={item.priority}
              dueDate={item.due_date}
              completedAt={item.completed_at}
              completedByName={item.completed_by_name}
              comments={[]}
              documents={documentsByTask[item.id] || []}
              onStatusChange={readOnly ? undefined : (status) => handleStatusChange(item.id, status)}
              onAddComment={readOnly ? undefined : (comment) => handleAddComment(item.id, comment)}
              onAddDocument={readOnly ? undefined : (file) => handleAddDocument(item.id, file)}
              onDeleteDocument={readOnly ? undefined : (docId) => handleDeleteDocument(item.id, docId)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
