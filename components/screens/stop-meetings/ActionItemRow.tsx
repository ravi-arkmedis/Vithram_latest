'use client'

import React from 'react'
import { Loader2, Trash2, CheckSquare } from 'lucide-react'
import type { StopMeetingActionItem, StopMeetingProfile, StopMeetingDepartment } from './types'
import { TASK_STATUS_COLORS, TASK_STATUS_LABELS } from './types'

interface ActionItemRowProps {
  item: StopMeetingActionItem
  users: StopMeetingProfile[]
  departments: StopMeetingDepartment[]
  readOnly?: boolean
  onUpdate: (id: string, updates: Record<string, any>) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

const fieldClass = 'px-2 py-1.5 border border-slate-300 rounded-md text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:bg-slate-50'

export function ActionItemRow({ item, users, departments, readOnly, onUpdate, onDelete }: ActionItemRowProps) {
  const [saving, setSaving] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [description, setDescription] = React.useState(item.description)
  const [highlight, setHighlight] = React.useState(item.highlight || '')

  async function commit(updates: Record<string, any>) {
    setSaving(true)
    try {
      await onUpdate(item.id, updates)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="border border-slate-200 rounded-lg p-3 space-y-2 bg-white">
      <div className="flex items-start gap-2">
        <textarea
          value={description}
          disabled={readOnly}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => description.trim() && description !== item.description && commit({ description })}
          rows={2}
          placeholder="Action / request description"
          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:bg-slate-50 resize-none"
        />
        <span className={`text-xs font-semibold px-2 py-1 rounded-full whitespace-nowrap ${TASK_STATUS_COLORS[item.status]}`}>
          {TASK_STATUS_LABELS[item.status]}
        </span>
        {!readOnly && (
          <button
            type="button"
            onClick={async () => { setDeleting(true); await onDelete(item.id); setDeleting(false) }}
            disabled={deleting}
            className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-50 flex-shrink-0"
            title="Delete"
          >
            {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
          </button>
        )}
      </div>

      <input
        type="text"
        value={highlight}
        disabled={readOnly}
        onChange={(e) => setHighlight(e.target.value)}
        onBlur={() => highlight !== (item.highlight || '') && commit({ highlight })}
        placeholder="Highlight (optional context for the template's Highlights column)"
        className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:bg-slate-50"
      />

      <div className="flex items-center gap-2 flex-wrap">
        <select
          value={item.assigned_to || ''}
          disabled={readOnly}
          onChange={(e) => {
            const assignee = users.find((u) => u.id === e.target.value)
            commit({ assigned_to: e.target.value || null, department: assignee?.department || item.department })
          }}
          className={fieldClass}
        >
          <option value="">Assign to...</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>

        <select
          value={item.department || ''}
          disabled={readOnly}
          onChange={(e) => commit({ department: e.target.value || null })}
          className={fieldClass}
        >
          <option value="">No department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.name}>{d.display_name}</option>
          ))}
        </select>

        <input
          type="date"
          value={item.due_date || ''}
          disabled={readOnly}
          onChange={(e) => commit({ due_date: e.target.value || null })}
          className={fieldClass}
        />

        {item.custom_task_id ? (
          <span className="flex items-center gap-1 text-xs text-emerald-700 font-medium">
            <CheckSquare className="w-3.5 h-3.5" /> Linked to My Tasks
          </span>
        ) : item.assigned_to ? (
          <span className="text-xs text-slate-400">Task will be created on save</span>
        ) : (
          <span className="text-xs text-slate-400">No assignee — saved as a note only</span>
        )}

        {saving && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
      </div>
    </div>
  )
}
