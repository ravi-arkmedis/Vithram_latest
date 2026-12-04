'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Loader2, AlertCircle, Calendar, Users, Video, MapPin, PlayCircle, FileText, ExternalLink,
} from 'lucide-react'
import { CompletionRound } from './CompletionRound'
import { ClarityRound } from './ClarityRound'
import { CollaborationRound } from './CollaborationRound'
import { ClosureRound } from './ClosureRound'
import type {
  StopMeeting, StopMeetingParticipant, StopMeetingOutcome, StopMeetingActionItem,
  StopMeetingProfile, StopMeetingDepartment, MeetingStatus,
} from './types'

interface MeetingRunScreenProps {
  meetingId: string
}

const statusColors: Record<MeetingStatus, string> = {
  draft: 'bg-slate-100 text-slate-700',
  in_progress: 'bg-blue-100 text-blue-700',
  completed: 'bg-emerald-100 text-emerald-700',
}

export function MeetingRunScreen({ meetingId }: MeetingRunScreenProps) {
  const router = useRouter()
  const [meeting, setMeeting] = React.useState<StopMeeting | null>(null)
  const [participants, setParticipants] = React.useState<StopMeetingParticipant[]>([])
  const [outcomes, setOutcomes] = React.useState<StopMeetingOutcome[]>([])
  const [actionItems, setActionItems] = React.useState<StopMeetingActionItem[]>([])
  const [users, setUsers] = React.useState<StopMeetingProfile[]>([])
  const [departments, setDepartments] = React.useState<StopMeetingDepartment[]>([])
  const [currentUserId, setCurrentUserId] = React.useState('')
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [tab, setTab] = React.useState('completion')
  const [startingMeeting, setStartingMeeting] = React.useState(false)

  const loadAll = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [meetingRes, outcomesRes, actionItemsRes, usersRes, deptRes, meRes] = await Promise.all([
        fetch(`/api/stop-meetings/${meetingId}`),
        fetch(`/api/stop-meetings/${meetingId}/outcomes`),
        fetch(`/api/stop-meetings/${meetingId}/action-items`),
        fetch('/api/users/list'),
        fetch('/api/admin/departments'),
        fetch('/api/auth/me'),
      ])

      if (!meetingRes.ok) {
        const json = await meetingRes.json().catch(() => ({}))
        setError(json.error || 'Meeting not found.')
        return
      }
      const meetingJson = await meetingRes.json()
      setMeeting(meetingJson.meeting)
      setParticipants(meetingJson.participants || [])

      if (outcomesRes.ok) setOutcomes((await outcomesRes.json()).outcomes || [])
      if (actionItemsRes.ok) setActionItems((await actionItemsRes.json()).action_items || [])
      if (usersRes.ok) setUsers((await usersRes.json()).users || [])
      if (deptRes.ok) setDepartments((await deptRes.json()).departments || [])
      if (meRes.ok) setCurrentUserId((await meRes.json()).user?.id || '')
    } catch {
      setError('Failed to load meeting.')
    } finally {
      setLoading(false)
    }
  }, [meetingId])

  React.useEffect(() => {
    loadAll()
  }, [loadAll])

  async function startMeeting() {
    if (!meeting) return
    setStartingMeeting(true)
    try {
      const res = await fetch(`/api/stop-meetings/${meetingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_progress' }),
      })
      if (res.ok) setMeeting((m) => (m ? { ...m, status: 'in_progress' } : m))
    } finally {
      setStartingMeeting(false)
    }
  }

  if (loading) {
    return (
      <Card className="p-8 text-center text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" /> Loading meeting...
      </Card>
    )
  }

  if (error || !meeting) {
    return (
      <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
        <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Couldn&apos;t load this meeting</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      </Card>
    )
  }

  const readOnly = meeting.status === 'completed'

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="p-5">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900">{meeting.team_name}</h1>
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${statusColors[meeting.status]}`}>
                {meeting.status.replace('_', ' ')}
              </span>
            </div>
            <div className="flex items-center gap-4 text-sm text-slate-500 mt-2 flex-wrap">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                {new Date(meeting.meeting_date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
              <span className="flex items-center gap-1.5">
                {meeting.mode === 'online' ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                {meeting.mode} &bull; {meeting.duration_minutes} min
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="w-4 h-4" /> Facilitator: {meeting.facilitator_name}
              </span>
              {meeting.meeting_link && (
                <a href={meeting.meeting_link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-blue-600 hover:underline">
                  Join call <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="flex gap-2 flex-shrink-0">
            {meeting.status === 'draft' && (
              <Button onClick={startMeeting} disabled={startingMeeting} className="gap-2">
                {startingMeeting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                Start Meeting
              </Button>
            )}
            {meeting.status === 'completed' && (
              <Button variant="outline" onClick={() => router.push(`/dashboard/stop-meetings/${meetingId}/summary`)} className="gap-2">
                <FileText className="w-4 h-4" /> View Summary
              </Button>
            )}
          </div>
        </div>
      </Card>

      {readOnly && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
          This meeting is completed and read-only. Reopen it from the Closure tab to make edits.
        </div>
      )}

      {/* Agenda tabs */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as string)}>
        <TabsList variant="line" className="border-b border-slate-200 w-full justify-start h-auto">
          <TabsTrigger value="completion">Completion</TabsTrigger>
          <TabsTrigger value="clarity">Clarity</TabsTrigger>
          <TabsTrigger value="collaboration">Collaboration &amp; Actions</TabsTrigger>
          <TabsTrigger value="closure">Closure</TabsTrigger>
        </TabsList>

        <TabsContent value="completion" className="pt-4">
          <CompletionRound
            meetingId={meetingId}
            participants={participants}
            readOnly={readOnly}
            onParticipantUpdated={(p) => setParticipants((prev) => prev.map((x) => (x.id === p.id ? p : x)))}
          />
        </TabsContent>

        <TabsContent value="clarity" className="pt-4">
          <ClarityRound
            meetingId={meetingId}
            participants={participants}
            outcomes={outcomes}
            readOnly={readOnly}
            onOutcomesChanged={setOutcomes}
          />
        </TabsContent>

        <TabsContent value="collaboration" className="pt-4">
          <CollaborationRound
            meetingId={meetingId}
            actionItems={actionItems}
            participants={participants}
            users={users}
            departments={departments}
            currentUserId={currentUserId}
            readOnly={readOnly}
            onActionItemsChanged={setActionItems}
          />
        </TabsContent>

        <TabsContent value="closure" className="pt-4">
          <ClosureRound
            meetingId={meetingId}
            closureNote={meeting.closure_note || ''}
            status={meeting.status}
            canReopen={true}
            onSaved={(updates) => setMeeting((m) => (m ? { ...m, ...updates } as StopMeeting : m))}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
