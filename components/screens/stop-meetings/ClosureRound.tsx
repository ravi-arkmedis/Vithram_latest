'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Sparkles, Loader2, CheckCircle2, RotateCcw } from 'lucide-react'
import type { MeetingStatus } from './types'

interface ClosureRoundProps {
  meetingId: string
  closureNote: string
  status: MeetingStatus
  canReopen: boolean
  onSaved: (updates: { closure_note?: string; status?: MeetingStatus }) => void
}

export function ClosureRound({ meetingId, closureNote, status, canReopen, onSaved }: ClosureRoundProps) {
  const [note, setNote] = React.useState(closureNote || '')
  const [saving, setSaving] = React.useState(false)
  const [completing, setCompleting] = React.useState(false)
  const readOnly = status === 'completed'

  async function patch(body: Record<string, any>) {
    const res = await fetch(`/api/stop-meetings/${meetingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return res.ok
  }

  async function saveNote() {
    setSaving(true)
    try {
      const ok = await patch({ closure_note: note })
      if (ok) onSaved({ closure_note: note })
    } finally {
      setSaving(false)
    }
  }

  async function completeMeeting() {
    setCompleting(true)
    try {
      const ok = await patch({ closure_note: note, status: 'completed' })
      if (ok) onSaved({ closure_note: note, status: 'completed' })
    } finally {
      setCompleting(false)
    }
  }

  async function reopenMeeting() {
    setCompleting(true)
    try {
      const ok = await patch({ status: 'in_progress' })
      if (ok) onSaved({ status: 'in_progress' })
    } finally {
      setCompleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-blue-600" />
        <p className="text-sm text-slate-600">
          <span className="font-semibold">Closure (1 min):</span> a closing &quot;sharing to inspire&quot; note.
        </p>
      </div>

      <Card className="p-4 space-y-3">
        <textarea
          value={note}
          disabled={readOnly}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => !readOnly && note !== closureNote && saveNote()}
          rows={3}
          placeholder="Write today's closing thought or inspiration to share with the team..."
          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:bg-slate-50 resize-none"
        />

        {status === 'completed' ? (
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
              <CheckCircle2 className="w-5 h-5" /> Meeting completed and saved.
            </span>
            {canReopen && (
              <Button variant="outline" size="sm" onClick={reopenMeeting} disabled={completing} className="gap-2">
                {completing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                Reopen for edits
              </Button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
            <Button onClick={completeMeeting} disabled={completing} className="gap-2 ml-auto">
              {completing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Complete Meeting
            </Button>
          </div>
        )}
        <p className="text-xs text-slate-400">
          Completing does not close any linked tasks — those stay open in My Tasks / Department Tasks until their assignees update them.
        </p>
      </Card>
    </div>
  )
}
