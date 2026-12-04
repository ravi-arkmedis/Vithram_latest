'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Loader2, AlertCircle, Printer, Calendar, Video, MapPin, ThumbsDown, ThumbsUp, UserX,
} from 'lucide-react'
import { TASK_STATUS_COLORS, TASK_STATUS_LABELS } from './types'

interface SummaryParticipant {
  id: string
  name: string
  department: string
  attended: boolean
  completion_word: 'breakdown' | 'breakthrough' | null
  completion_note: string | null
  outcomes: string[]
}

interface SummaryActionItem {
  id: string
  agenda_section: string
  description: string
  highlight: string | null
  requested_by_name: string | null
  assigned_to_name: string | null
  department: string | null
  due_date: string | null
  status: 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
}

interface SummaryMeeting {
  id: string
  team_name: string
  department: string | null
  meeting_date: string
  mode: 'offline' | 'online'
  duration_minutes: number
  facilitator_name: string
  status: string
  closure_note: string | null
}

interface MeetingSummaryProps {
  meetingId: string
}

export function MeetingSummary({ meetingId }: MeetingSummaryProps) {
  const [meeting, setMeeting] = React.useState<SummaryMeeting | null>(null)
  const [participants, setParticipants] = React.useState<SummaryParticipant[]>([])
  const [actionItems, setActionItems] = React.useState<SummaryActionItem[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const res = await fetch(`/api/stop-meetings/${meetingId}/summary`)
        const json = await res.json()
        if (!res.ok) {
          setError(json.error || 'Failed to load summary.')
          return
        }
        setMeeting(json.meeting)
        setParticipants(json.participants || [])
        setActionItems(json.action_items || [])
      } catch {
        setError('Failed to load summary.')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [meetingId])

  if (loading) {
    return (
      <Card className="p-8 text-center text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" /> Loading summary...
      </Card>
    )
  }

  if (error || !meeting) {
    return (
      <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
        <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Couldn&apos;t load summary</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      </Card>
    )
  }

  const collaborationItems = actionItems.filter((a) => a.agenda_section === 'collaboration')
  const actionOnlyItems = actionItems.filter((a) => a.agenda_section === 'action')

  return (
    <div data-print-root>
      <div className="flex items-center justify-end mb-4 print:hidden">
        <Button onClick={() => window.print()} className="gap-2">
          <Printer className="w-4 h-4" /> Print / Export PDF
        </Button>
      </div>

      <div data-print-area>
        <Card className="p-6 space-y-6">
          {/* Header */}
          <div className="border-b border-slate-200 pb-4">
            <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">STOP Meeting — Daily 15-Minute Standup</p>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">{meeting.team_name}</h1>
            <div className="flex items-center gap-4 text-sm text-slate-500 mt-2 flex-wrap">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                {new Date(meeting.meeting_date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
              </span>
              <span className="flex items-center gap-1.5">
                {meeting.mode === 'online' ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                {meeting.mode} &bull; {meeting.duration_minutes} min
              </span>
              <span>Facilitator: {meeting.facilitator_name}</span>
              {meeting.department && <span className="capitalize">Department: {meeting.department.replace(/_/g, ' ')}</span>}
            </div>
          </div>

          {/* Objective */}
          <div className="bg-blue-50 rounded-lg p-3 text-sm text-blue-900">
            <span className="font-semibold">Objective:</span> Completion, Clarity, Collaboration
          </div>

          {/* Completion */}
          <section>
            <h2 className="font-bold text-slate-900 mb-2">1. Completion <span className="text-slate-400 font-normal text-sm">(3 min)</span></h2>
            <table className="w-full text-sm border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold text-slate-600">Participant</th>
                  <th className="text-left px-3 py-2 font-semibold text-slate-600">Word</th>
                  <th className="text-left px-3 py-2 font-semibold text-slate-600">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {participants.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-medium text-slate-800">{p.name}</td>
                    <td className="px-3 py-2">
                      {!p.attended ? (
                        <span className="flex items-center gap-1 text-slate-400"><UserX className="w-3.5 h-3.5" /> Absent</span>
                      ) : p.completion_word === 'breakdown' ? (
                        <span className="flex items-center gap-1 text-red-600 font-semibold"><ThumbsDown className="w-3.5 h-3.5" /> Breakdown</span>
                      ) : p.completion_word === 'breakthrough' ? (
                        <span className="flex items-center gap-1 text-emerald-600 font-semibold"><ThumbsUp className="w-3.5 h-3.5" /> Breakthrough</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{p.completion_note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Clarity */}
          <section>
            <h2 className="font-bold text-slate-900 mb-2">2. Clarity <span className="text-slate-400 font-normal text-sm">(10 min)</span></h2>
            <div className="space-y-2">
              {participants.filter((p) => p.attended).map((p) => (
                <div key={p.id} className="border border-slate-200 rounded-lg p-3">
                  <p className="font-semibold text-slate-800 text-sm">{p.name}</p>
                  {p.outcomes.length > 0 ? (
                    <ul className="list-disc ml-5 mt-1 text-sm text-slate-600 space-y-0.5">
                      {p.outcomes.map((o, i) => <li key={i}>{o}</li>)}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400 mt-1">No outcomes recorded.</p>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Collaboration */}
          <section>
            <h2 className="font-bold text-slate-900 mb-2">3. Collaboration <span className="text-slate-400 font-normal text-sm">(1 min)</span></h2>
            <ActionTable items={collaborationItems} emptyLabel="No collaboration requests recorded." />
          </section>

          {/* Action items */}
          <section>
            <h2 className="font-bold text-slate-900 mb-2">Action Items</h2>
            <ActionTable items={actionOnlyItems} emptyLabel="No action items recorded." />
          </section>

          {/* Closure */}
          <section>
            <h2 className="font-bold text-slate-900 mb-2">4. Closure <span className="text-slate-400 font-normal text-sm">(1 min)</span></h2>
            <p className="text-sm text-slate-700 bg-slate-50 rounded-lg p-3 italic">
              {meeting.closure_note || 'No closure note recorded.'}
            </p>
          </section>
        </Card>
      </div>
    </div>
  )
}

function ActionTable({ items, emptyLabel }: { items: SummaryActionItem[]; emptyLabel: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-400">{emptyLabel}</p>
  }
  return (
    <table className="w-full text-sm border border-slate-200 rounded-lg overflow-hidden">
      <thead className="bg-slate-50">
        <tr>
          <th className="text-left px-3 py-2 font-semibold text-slate-600">Description</th>
          <th className="text-left px-3 py-2 font-semibold text-slate-600">Owner</th>
          <th className="text-left px-3 py-2 font-semibold text-slate-600">Department</th>
          <th className="text-left px-3 py-2 font-semibold text-slate-600">Due</th>
          <th className="text-left px-3 py-2 font-semibold text-slate-600">Status</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {items.map((a) => (
          <tr key={a.id}>
            <td className="px-3 py-2 text-slate-800">
              {a.description}
              {a.highlight && <p className="text-xs text-slate-400 mt-0.5">{a.highlight}</p>}
            </td>
            <td className="px-3 py-2 text-slate-600">{a.assigned_to_name || '—'}</td>
            <td className="px-3 py-2 text-slate-600 capitalize">{a.department?.replace(/_/g, ' ') || '—'}</td>
            <td className="px-3 py-2 text-slate-600">{a.due_date ? new Date(a.due_date + 'T00:00:00').toLocaleDateString('en-GB') : '—'}</td>
            <td className="px-3 py-2">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TASK_STATUS_COLORS[a.status]}`}>
                {TASK_STATUS_LABELS[a.status]}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
