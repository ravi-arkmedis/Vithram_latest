'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Plus, Loader2, HandHelping, ListChecks, AlertCircle } from 'lucide-react'
import { ActionItemRow } from './ActionItemRow'
import type {
  StopMeetingActionItem, StopMeetingProfile, StopMeetingDepartment, StopMeetingParticipant, AgendaSection,
} from './types'

interface CollaborationRoundProps {
  meetingId: string
  actionItems: StopMeetingActionItem[]
  participants: StopMeetingParticipant[]
  users: StopMeetingProfile[]
  departments: StopMeetingDepartment[]
  currentUserId: string
  readOnly?: boolean
  onActionItemsChanged: (items: StopMeetingActionItem[]) => void
}

function NewRowForm({
  section, meetingId, participants, users, departments, currentUserId, onCreated,
}: {
  section: AgendaSection
  meetingId: string
  participants: StopMeetingParticipant[]
  users: StopMeetingProfile[]
  departments: StopMeetingDepartment[]
  currentUserId: string
  onCreated: (item: StopMeetingActionItem) => void
}) {
  const [description, setDescription] = React.useState('')
  const [requestedBy, setRequestedBy] = React.useState(currentUserId)
  const [assignedTo, setAssignedTo] = React.useState('')
  const [department, setDepartment] = React.useState('')
  const [dueDate, setDueDate] = React.useState('')
  const [priority, setPriority] = React.useState<'normal' | 'high'>('normal')
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function handleAdd() {
    if (!description.trim()) {
      setError('Description is required.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch(`/api/stop-meetings/${meetingId}/action-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agenda_section: section,
          description,
          requested_by: requestedBy || null,
          assigned_to: assignedTo || null,
          department: department || null,
          due_date: dueDate || null,
          priority,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Failed to add.')
        return
      }
      onCreated({
        id: json.action_item.id,
        meeting_id: meetingId,
        agenda_section: section,
        description: json.action_item.description,
        highlight: json.action_item.highlight,
        requested_by: json.action_item.requested_by,
        requested_by_name: participants.find((p) => p.profile_id === json.action_item.requested_by)?.name || null,
        assigned_to: json.action_item.assigned_to,
        assigned_to_name: users.find((u) => u.id === json.action_item.assigned_to)?.name || null,
        department: json.action_item.department,
        due_date: json.action_item.due_date,
        custom_task_id: json.action_item.custom_task_id,
        status: 'pending',
        created_at: json.action_item.created_at,
      })
      setDescription('')
      setAssignedTo('')
      setDepartment('')
      setDueDate('')
      setPriority('normal')
    } catch {
      setError('Unexpected error. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card className="p-3 space-y-2 border-dashed border-2 bg-slate-50/50">
      {error && (
        <div className="flex items-center gap-1.5 text-xs text-red-700">
          <AlertCircle className="w-3.5 h-3.5" /> {error}
        </div>
      )}
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={2}
        placeholder={section === 'collaboration' ? 'What support is being requested?' : 'What is the action item?'}
        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none bg-white"
      />
      <div className="flex items-center gap-2 flex-wrap">
        <select value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-md text-xs bg-white">
          <option value="">Requested by...</option>
          {participants.map((p) => (
            <option key={p.profile_id} value={p.profile_id}>{p.name}</option>
          ))}
        </select>
        <select value={assignedTo} onChange={(e) => {
          setAssignedTo(e.target.value)
          const assignee = users.find((u) => u.id === e.target.value)
          if (assignee) setDepartment(assignee.department)
        }} className="px-2 py-1.5 border border-slate-300 rounded-md text-xs bg-white">
          <option value="">Assign to...</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
        <select value={department} onChange={(e) => setDepartment(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-md text-xs bg-white">
          <option value="">No department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.name}>{d.display_name}</option>
          ))}
        </select>
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-md text-xs bg-white" />
        <select value={priority} onChange={(e) => setPriority(e.target.value as 'normal' | 'high')} className="px-2 py-1.5 border border-slate-300 rounded-md text-xs bg-white">
          <option value="normal">Normal priority</option>
          <option value="high">High priority</option>
        </select>
        <button
          type="button"
          onClick={handleAdd}
          disabled={submitting}
          className="ml-auto px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5"
        >
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Add
        </button>
      </div>
    </Card>
  )
}

export function CollaborationRound({
  meetingId, actionItems, participants, users, departments, currentUserId, readOnly, onActionItemsChanged,
}: CollaborationRoundProps) {
  async function handleUpdate(id: string, updates: Record<string, any>) {
    const res = await fetch(`/api/stop-meetings/${meetingId}/action-items`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...updates }),
    })
    if (res.ok) {
      const json = await res.json()
      onActionItemsChanged(
        actionItems.map((a) => {
          if (a.id !== id) return a
          const assignee = users.find((u) => u.id === json.action_item.assigned_to)
          return {
            ...a,
            ...json.action_item,
            assigned_to_name: assignee?.name || null,
            custom_task_id: json.action_item.custom_task_id,
          }
        }),
      )
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/stop-meetings/${meetingId}/action-items?id=${id}`, { method: 'DELETE' })
    if (res.ok) {
      onActionItemsChanged(actionItems.filter((a) => a.id !== id))
    }
  }

  const collaborationItems = actionItems.filter((a) => a.agenda_section === 'collaboration')
  const actionOnlyItems = actionItems.filter((a) => a.agenda_section === 'action')

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <HandHelping className="w-4 h-4 text-blue-600" />
          <p className="text-sm text-slate-600">
            <span className="font-semibold">Collaboration (1 min):</span> short requests for support, directed at a specific person.
          </p>
        </div>
        <div className="space-y-2">
          {collaborationItems.map((item) => (
            <ActionItemRow key={item.id} item={item} users={users} departments={departments} readOnly={readOnly} onUpdate={handleUpdate} onDelete={handleDelete} />
          ))}
        </div>
        {!readOnly && (
          <NewRowForm section="collaboration" meetingId={meetingId} participants={participants} users={users} departments={departments} currentUserId={currentUserId} onCreated={(item) => onActionItemsChanged([...actionItems, item])} />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ListChecks className="w-4 h-4 text-blue-600" />
          <p className="text-sm text-slate-600">
            <span className="font-semibold">Action Items:</span> assign an owner and due date — this creates a real task in{' '}
            <span className="font-semibold">My Tasks</span>.
          </p>
        </div>
        <div className="space-y-2">
          {actionOnlyItems.map((item) => (
            <ActionItemRow key={item.id} item={item} users={users} departments={departments} readOnly={readOnly} onUpdate={handleUpdate} onDelete={handleDelete} />
          ))}
        </div>
        {!readOnly && (
          <NewRowForm section="action" meetingId={meetingId} participants={participants} users={users} departments={departments} currentUserId={currentUserId} onCreated={(item) => onActionItemsChanged([...actionItems, item])} />
        )}
      </section>
    </div>
  )
}
