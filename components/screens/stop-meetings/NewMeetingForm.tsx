'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { AlertCircle, Loader2, Handshake, ExternalLink } from 'lucide-react'
import type { StopMeetingProfile, StopMeetingDepartment } from './types'
import { todayISO } from './types'

const inputClass =
  'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
const labelClass = 'text-sm font-semibold text-slate-700 mb-1.5 block'

export function NewMeetingForm() {
  const router = useRouter()
  const [users, setUsers] = React.useState<StopMeetingProfile[]>([])
  const [departments, setDepartments] = React.useState<StopMeetingDepartment[]>([])
  const [currentUserId, setCurrentUserId] = React.useState<string>('')
  const [loadingLists, setLoadingLists] = React.useState(true)

  const [form, setForm] = React.useState({
    team_name: '',
    department: '',
    meeting_date: todayISO(),
    frequency: 'daily',
    duration_minutes: 15,
    mode: 'offline' as 'offline' | 'online',
    meeting_link: '',
    facilitator_id: '',
  })
  const [participantIds, setParticipantIds] = React.useState<Set<string>>(new Set())
  const [filterDept, setFilterDept] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [duplicateId, setDuplicateId] = React.useState<string | null>(null)

  React.useEffect(() => {
    async function load() {
      setLoadingLists(true)
      try {
        const [usersRes, deptRes, meRes] = await Promise.all([
          fetch('/api/users/list'),
          fetch('/api/admin/departments'),
          fetch('/api/auth/me'),
        ])
        if (usersRes.ok) {
          const data = await usersRes.json()
          setUsers(data.users || [])
        }
        if (deptRes.ok) {
          const data = await deptRes.json()
          setDepartments(data.departments || [])
        }
        if (meRes.ok) {
          const data = await meRes.json()
          const id = data.user?.id || ''
          setCurrentUserId(id)
          setForm((f) => ({ ...f, facilitator_id: id }))
          setParticipantIds(new Set(id ? [id] : []))
        }
      } catch {
        // silently fall back to empty lists
      } finally {
        setLoadingLists(false)
      }
    }
    load()
  }, [])

  function toggleParticipant(id: string) {
    setParticipantIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const visibleUsers = filterDept ? users.filter((u) => u.department === filterDept) : users

  async function handleSubmit() {
    setError(null)
    setDuplicateId(null)
    if (!form.team_name.trim()) {
      setError('Team name is required.')
      return
    }
    if (!form.meeting_date) {
      setError('Meeting date is required.')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch('/api/stop-meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          participant_ids: Array.from(participantIds),
        }),
      })
      const json = await res.json()
      if (res.status === 409) {
        setError(json.error)
        setDuplicateId(json.existing_id)
        return
      }
      if (!res.ok) {
        setError(json.error || 'Failed to create meeting.')
        return
      }
      router.push(`/dashboard/stop-meetings/${json.meeting.id}`)
    } catch {
      setError('Unexpected error. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* Objective helper */}
      <Card className="p-5 bg-blue-50 border-blue-200">
        <div className="flex items-center gap-2 mb-2">
          <Handshake className="w-4 h-4 text-blue-700" />
          <p className="font-semibold text-blue-900">Objective: Completion, Clarity, Collaboration</p>
        </div>
        <ul className="text-sm text-blue-800 space-y-1 ml-6 list-disc">
          <li><span className="font-semibold">Completion (3 min)</span> — one word per person: Breakdown or Breakthrough (previous day).</li>
          <li><span className="font-semibold">Clarity (10 min)</span> — each person&apos;s top 2–3 outcomes for today.</li>
          <li><span className="font-semibold">Collaboration (1 min)</span> — short requests for support, directed at a person.</li>
          <li><span className="font-semibold">Closure (1 min)</span> — a closing &quot;sharing to inspire&quot; note.</li>
        </ul>
      </Card>

      {error && (
        <div className="p-3 rounded-lg flex items-start gap-2 bg-red-50 border border-red-200 text-red-800">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div className="text-sm">
            <p>{error}</p>
            {duplicateId && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2 gap-2"
                onClick={() => router.push(`/dashboard/stop-meetings/${duplicateId}`)}
              >
                Open existing meeting <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>
      )}

      <Card className="p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Team Name *</label>
            <input
              type="text"
              className={inputClass}
              placeholder="e.g. Assembly Floor Team"
              value={form.team_name}
              onChange={(e) => setForm((f) => ({ ...f, team_name: e.target.value }))}
            />
          </div>
          <div>
            <label className={labelClass}>Department</label>
            <select
              className={inputClass}
              value={form.department}
              onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
            >
              <option value="">— None —</option>
              {departments.map((d) => (
                <option key={d.id} value={d.name}>{d.display_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Meeting Date *</label>
            <input
              type="date"
              className={inputClass}
              value={form.meeting_date}
              onChange={(e) => setForm((f) => ({ ...f, meeting_date: e.target.value }))}
            />
          </div>
          <div>
            <label className={labelClass}>Frequency</label>
            <select
              className={inputClass}
              value={form.frequency}
              onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value }))}
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="ad_hoc">Ad hoc</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Duration (minutes)</label>
            <input
              type="number"
              min={1}
              className={inputClass}
              value={form.duration_minutes}
              onChange={(e) => setForm((f) => ({ ...f, duration_minutes: Number(e.target.value) || 15 }))}
            />
          </div>
          <div>
            <label className={labelClass}>Mode</label>
            <div className="flex gap-2">
              {(['offline', 'online'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, mode: m }))}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm font-semibold border transition-colors capitalize ${
                    form.mode === m
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-blue-300'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          {form.mode === 'online' && (
            <div className="md:col-span-2">
              <label className={labelClass}>Meeting Link (optional)</label>
              <input
                type="url"
                className={inputClass}
                placeholder="https://meet.google.com/..."
                value={form.meeting_link}
                onChange={(e) => setForm((f) => ({ ...f, meeting_link: e.target.value }))}
              />
            </div>
          )}
          <div>
            <label className={labelClass}>Facilitator</label>
            <select
              className={inputClass}
              value={form.facilitator_id}
              onChange={(e) => setForm((f) => ({ ...f, facilitator_id: e.target.value }))}
              disabled={loadingLists}
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name} {u.id === currentUserId ? '(you)' : ''}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className={labelClass + ' mb-0'}>Participants</label>
            <select
              className="text-xs border border-slate-300 rounded-md px-2 py-1"
              value={filterDept}
              onChange={(e) => setFilterDept(e.target.value)}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.name}>{d.display_name}</option>
              ))}
            </select>
          </div>
          {loadingLists ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 py-4">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading people...
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
              {visibleUsers.map((u) => (
                <label
                  key={u.id}
                  className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer text-sm"
                >
                  <input
                    type="checkbox"
                    checked={participantIds.has(u.id)}
                    onChange={() => toggleParticipant(u.id)}
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium text-slate-800">{u.name}</span>
                  <span className="text-slate-400 text-xs capitalize">{u.department?.replace(/_/g, ' ')}</span>
                </label>
              ))}
              {visibleUsers.length === 0 && (
                <p className="px-3 py-4 text-sm text-slate-500 text-center">No people found.</p>
              )}
            </div>
          )}
          <p className="text-xs text-slate-500 mt-1">{participantIds.size} participant(s) selected.</p>
        </div>

        <div className="flex gap-2 pt-2 border-t">
          <Button onClick={handleSubmit} disabled={submitting} className="gap-2">
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? 'Creating...' : 'Create Meeting'}
          </Button>
          <Button type="button" variant="outline" onClick={() => router.push('/dashboard/stop-meetings')}>
            Cancel
          </Button>
        </div>
      </Card>
    </div>
  )
}
