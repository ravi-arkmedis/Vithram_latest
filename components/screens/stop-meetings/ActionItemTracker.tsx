'use client'

import React from 'react'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Loader2, AlertCircle, ClipboardList, AlertTriangle, ExternalLink, Filter,
} from 'lucide-react'
import { TASK_STATUS_COLORS, TASK_STATUS_LABELS } from './types'
import type { TaskStatus, StopMeetingDepartment, StopMeetingProfile } from './types'

interface TrackedActionItem {
  id: string
  meeting_id: string
  meeting_team_name: string | null
  meeting_date: string | null
  description: string
  highlight: string | null
  requested_by_name: string | null
  assigned_to: string | null
  assigned_to_name: string | null
  department: string | null
  due_date: string | null
  custom_task_id: string | null
  status: TaskStatus
  overdue: boolean
}

const STATUS_OPTIONS: TaskStatus[] = ['pending', 'in_progress', 'awaiting_information', 'approved']

function daysOpen(createdMeetingDate: string | null) {
  if (!createdMeetingDate) return null
  const start = new Date(createdMeetingDate + 'T00:00:00')
  const diff = Math.floor((Date.now() - start.getTime()) / (1000 * 60 * 60 * 24))
  return diff >= 0 ? diff : 0
}

export function ActionItemTracker() {
  const [items, setItems] = React.useState<TrackedActionItem[]>([])
  const [summary, setSummary] = React.useState({ total: 0, pending: 0, in_progress: 0, awaiting_information: 0, approved: 0, overdue: 0 })
  const [departments, setDepartments] = React.useState<StopMeetingDepartment[]>([])
  const [users, setUsers] = React.useState<StopMeetingProfile[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [updatingId, setUpdatingId] = React.useState<string | null>(null)

  const [filters, setFilters] = React.useState({ status: '', overdue: false, department: '', assignee: '' })

  const fetchItems = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (filters.status) params.set('status', filters.status)
      if (filters.overdue) params.set('overdue', 'true')
      if (filters.department) params.set('department', filters.department)
      if (filters.assignee) params.set('assignee', filters.assignee)

      const res = await fetch(`/api/stop-meetings/action-items?${params.toString()}`)
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Failed to load action items.')
        return
      }
      setItems(json.action_items || [])
      setSummary(json.summary || summary)
    } catch {
      setError('Failed to load action items.')
    } finally {
      setLoading(false)
    }
  }, [filters])

  React.useEffect(() => { fetchItems() }, [fetchItems])

  React.useEffect(() => {
    fetch('/api/admin/departments').then((r) => (r.ok ? r.json() : null)).then((j) => j?.departments && setDepartments(j.departments)).catch(() => {})
    fetch('/api/users/list').then((r) => (r.ok ? r.json() : null)).then((j) => j?.users && setUsers(j.users)).catch(() => {})
  }, [])

  async function handleStatusChange(id: string, status: TaskStatus) {
    setUpdatingId(id)
    try {
      const res = await fetch('/api/stop-meetings/action-items', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      })
      if (res.ok) {
        await fetchItems()
      }
    } finally {
      setUpdatingId(null)
    }
  }

  const summaryCards = [
    { label: 'Total', value: summary.total, color: 'text-slate-900' },
    { label: 'Pending', value: summary.pending, color: 'text-slate-700' },
    { label: 'In Progress', value: summary.in_progress, color: 'text-blue-700' },
    { label: 'Awaiting Info', value: summary.awaiting_information, color: 'text-amber-700' },
    { label: 'Done', value: summary.approved, color: 'text-emerald-700' },
    { label: 'Overdue', value: summary.overdue, color: 'text-red-700' },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-2">
          <ClipboardList className="w-7 h-7 text-blue-600" />
          Action Item Tracker
        </h1>
        <p className="text-slate-500 mt-2">
          Every action item raised in a STOP Meeting, with its live status pulled from My Tasks.
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {summaryCards.map((c) => (
          <Card key={c.label} className="p-3 text-center">
            <p className={`text-2xl font-bold ${c.color}`}>{c.value}</p>
            <p className="text-xs text-slate-500 mt-0.5">{c.label}</p>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-3 text-sm font-semibold text-slate-600">
          <Filter className="w-4 h-4" /> Filters
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <select
            className="px-2 py-1.5 border border-slate-300 rounded-md text-sm"
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>
            ))}
          </select>
          <select
            className="px-2 py-1.5 border border-slate-300 rounded-md text-sm"
            value={filters.department}
            onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.name}>{d.display_name}</option>
            ))}
          </select>
          <select
            className="px-2 py-1.5 border border-slate-300 rounded-md text-sm"
            value={filters.assignee}
            onChange={(e) => setFilters((f) => ({ ...f, assignee: e.target.value }))}
          >
            <option value="">All assignees</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm px-2 py-1.5 border border-slate-300 rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={filters.overdue}
              onChange={(e) => setFilters((f) => ({ ...f, overdue: e.target.checked }))}
            />
            Overdue only
          </label>
        </div>
      </Card>

      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" /> Loading action items...
        </Card>
      ) : error ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <p className="text-sm">{error}</p>
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center">
          <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No action items match these filters</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold text-slate-600">Description</th>
                <th className="text-left px-4 py-2.5 font-semibold text-slate-600">Meeting</th>
                <th className="text-left px-4 py-2.5 font-semibold text-slate-600">Assignee</th>
                <th className="text-left px-4 py-2.5 font-semibold text-slate-600">Department</th>
                <th className="text-left px-4 py-2.5 font-semibold text-slate-600">Due</th>
                <th className="text-left px-4 py-2.5 font-semibold text-slate-600">Days Open</th>
                <th className="text-left px-4 py-2.5 font-semibold text-slate-600">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id} className={item.overdue ? 'bg-red-50/50' : ''}>
                  <td className="px-4 py-2.5 text-slate-800 max-w-xs">
                    {item.description}
                    {item.overdue && (
                      <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-red-600 font-semibold">
                        <AlertTriangle className="w-3 h-3" /> Overdue
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    <Link href={`/dashboard/stop-meetings/${item.meeting_id}/summary`} className="flex items-center gap-1 hover:text-blue-600 hover:underline">
                      {item.meeting_team_name} <ExternalLink className="w-3 h-3" />
                    </Link>
                    <p className="text-xs text-slate-400">
                      {item.meeting_date ? new Date(item.meeting_date + 'T00:00:00').toLocaleDateString('en-GB') : ''}
                    </p>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">{item.assigned_to_name || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-700 capitalize">{item.department?.replace(/_/g, ' ') || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-700">{item.due_date ? new Date(item.due_date + 'T00:00:00').toLocaleDateString('en-GB') : '—'}</td>
                  <td className="px-4 py-2.5 text-slate-500">{daysOpen(item.meeting_date) ?? '—'}</td>
                  <td className="px-4 py-2.5">
                    {item.custom_task_id ? (
                      <select
                        value={item.status}
                        disabled={updatingId === item.id}
                        onChange={(e) => handleStatusChange(item.id, e.target.value as TaskStatus)}
                        className={`text-xs font-semibold px-2 py-1 rounded-full border-0 ${TASK_STATUS_COLORS[item.status]} disabled:opacity-50`}
                      >
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-slate-400">No linked task</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
