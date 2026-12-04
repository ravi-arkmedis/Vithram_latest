'use client'

import React from 'react'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Plus, Loader2, AlertCircle, Calendar, Users, ThumbsDown, ThumbsUp,
  ClipboardList, Video, MapPin, ChevronRight, Handshake,
} from 'lucide-react'
import type { StopMeetingListItem, StopMeetingDepartment } from './types'

function todayISO() {
  return new Date().toISOString().split('T')[0]
}

function isoDaysAgo(days: number) {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString().split('T')[0]
}

const statusColors: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  in_progress: 'bg-blue-100 text-blue-700',
  completed: 'bg-emerald-100 text-emerald-700',
}

export function MeetingList() {
  const [meetings, setMeetings] = React.useState<StopMeetingListItem[]>([])
  const [departments, setDepartments] = React.useState<StopMeetingDepartment[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const [filters, setFilters] = React.useState({
    from: '',
    to: '',
    department: '',
    mode: '',
    status: '',
  })

  const fetchMeetings = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (filters.from) params.set('from', filters.from)
      if (filters.to) params.set('to', filters.to)
      if (filters.department) params.set('department', filters.department)
      if (filters.mode) params.set('mode', filters.mode)
      if (filters.status) params.set('status', filters.status)

      const res = await fetch(`/api/stop-meetings?${params.toString()}`)
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Failed to load meetings.')
        return
      }
      setMeetings(json.meetings || [])
    } catch {
      setError('Failed to load meetings.')
    } finally {
      setLoading(false)
    }
  }, [filters])

  React.useEffect(() => {
    fetchMeetings()
  }, [fetchMeetings])

  React.useEffect(() => {
    fetch('/api/admin/departments')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => { if (json?.departments) setDepartments(json.departments) })
      .catch(() => {})
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-2">
            <Handshake className="w-7 h-7 text-blue-600" />
            STOP Meetings
          </h1>
          <p className="text-slate-500 mt-2">
            Run and review the daily 15-minute Completion / Clarity / Collaboration meeting.
          </p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <Link href="/dashboard/stop-meetings/action-items">
            <Button variant="outline" className="gap-2">
              <ClipboardList className="w-4 h-4" /> Action Item Tracker
            </Button>
          </Link>
          <Link href="/dashboard/stop-meetings/new">
            <Button className="gap-2">
              <Plus className="w-4 h-4" /> New Meeting
            </Button>
          </Link>
        </div>
      </div>

      {/* Quick shortcuts */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setFilters((f) => ({ ...f, from: isoDaysAgo(1), to: isoDaysAgo(1) }))}>
          Yesterday
        </Button>
        <Button size="sm" variant="outline" onClick={() => setFilters((f) => ({ ...f, from: isoDaysAgo(7), to: todayISO() }))}>
          This week
        </Button>
        <Button size="sm" variant="outline" onClick={() => setFilters({ from: '', to: '', department: '', mode: '', status: '' })}>
          Clear filters
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-600 mb-1 block">From</label>
            <input
              type="date"
              className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-sm"
              value={filters.from}
              onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 mb-1 block">To</label>
            <input
              type="date"
              className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-sm"
              value={filters.to}
              onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 mb-1 block">Department</label>
            <select
              className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-sm"
              value={filters.department}
              onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
            >
              <option value="">All</option>
              {departments.map((d) => (
                <option key={d.id} value={d.name}>{d.display_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 mb-1 block">Mode</label>
            <select
              className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-sm"
              value={filters.mode}
              onChange={(e) => setFilters((f) => ({ ...f, mode: e.target.value }))}
            >
              <option value="">All</option>
              <option value="offline">Offline</option>
              <option value="online">Online</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 mb-1 block">Status</label>
            <select
              className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-sm"
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            >
              <option value="">All</option>
              <option value="draft">Draft</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>
      </Card>

      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" /> Loading meetings...
        </Card>
      ) : error ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load meetings</p>
            <p className="text-sm mt-1">{error}</p>
          </div>
        </Card>
      ) : meetings.length === 0 ? (
        <Card className="p-10 text-center">
          <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No STOP meetings yet</p>
          <p className="text-sm text-slate-500 mt-1">Click &quot;New Meeting&quot; to record today&apos;s meeting.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {meetings.map((m) => {
            const href = m.status === 'completed'
              ? `/dashboard/stop-meetings/${m.id}/summary`
              : `/dashboard/stop-meetings/${m.id}`
            return (
              <Link key={m.id} href={href}>
                <Card className="p-4 hover:border-blue-300 hover:shadow-sm transition-all cursor-pointer">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex flex-col items-center justify-center w-14 h-14 rounded-lg bg-slate-100 flex-shrink-0">
                        <span className="text-xs text-slate-500 font-semibold">
                          {new Date(m.meeting_date + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short' })}
                        </span>
                        <span className="text-lg font-bold text-slate-800">
                          {new Date(m.meeting_date + 'T00:00:00').getDate()}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{m.team_name}</p>
                        <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                          {m.mode === 'online' ? <Video className="w-3.5 h-3.5" /> : <MapPin className="w-3.5 h-3.5" />}
                          {m.mode} &bull; Facilitated by {m.facilitator_name}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 flex-wrap text-sm">
                      <span className="flex items-center gap-1 text-slate-600">
                        <Users className="w-4 h-4" /> {m.participant_count}
                      </span>
                      <span className="flex items-center gap-1 text-red-600">
                        <ThumbsDown className="w-4 h-4" /> {m.breakdown_count}
                      </span>
                      <span className="flex items-center gap-1 text-emerald-600">
                        <ThumbsUp className="w-4 h-4" /> {m.breakthrough_count}
                      </span>
                      <span className="flex items-center gap-1 text-amber-600">
                        <ClipboardList className="w-4 h-4" /> {m.open_action_items} open
                      </span>
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${statusColors[m.status]}`}>
                        {m.status.replace('_', ' ')}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
