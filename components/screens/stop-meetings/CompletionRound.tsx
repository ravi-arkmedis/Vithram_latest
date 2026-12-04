'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { ThumbsDown, ThumbsUp, Loader2, UserX } from 'lucide-react'
import type { StopMeetingParticipant, CompletionWord } from './types'

interface CompletionRoundProps {
  meetingId: string
  participants: StopMeetingParticipant[]
  readOnly?: boolean
  onParticipantUpdated: (participant: StopMeetingParticipant) => void
}

export function CompletionRound({ meetingId, participants, readOnly, onParticipantUpdated }: CompletionRoundProps) {
  const [savingId, setSavingId] = React.useState<string | null>(null)

  async function patchParticipant(participantId: string, updates: Record<string, any>) {
    setSavingId(participantId)
    try {
      const res = await fetch(`/api/stop-meetings/${meetingId}/participants`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participant_id: participantId, ...updates }),
      })
      if (res.ok) {
        const json = await res.json()
        const existing = participants.find((p) => p.id === participantId)
        if (existing) onParticipantUpdated({ ...existing, ...json.participant })
      }
    } finally {
      setSavingId(null)
    }
  }

  const breakdownCount = participants.filter((p) => p.completion_word === 'breakdown').length
  const breakthroughCount = participants.filter((p) => p.completion_word === 'breakthrough').length

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-sm text-slate-600">
          <span className="font-semibold">Completion (3 min):</span> each participant gives ONE word for the previous day.
        </p>
        <div className="flex items-center gap-3 text-sm font-semibold">
          <span className="flex items-center gap-1 text-red-600"><ThumbsDown className="w-4 h-4" /> {breakdownCount} Breakdown</span>
          <span className="flex items-center gap-1 text-emerald-600"><ThumbsUp className="w-4 h-4" /> {breakthroughCount} Breakthrough</span>
        </div>
      </div>

      <div className="space-y-2">
        {participants.map((p) => (
          <Card key={p.id} className={`p-3 flex items-center gap-3 flex-wrap ${!p.attended ? 'opacity-60' : ''}`}>
            <div className="min-w-32">
              <p className="font-semibold text-slate-900 text-sm">{p.name}</p>
              <p className="text-xs text-slate-500 capitalize">{p.department?.replace(/_/g, ' ')}</p>
            </div>

            <button
              type="button"
              disabled={readOnly}
              onClick={() => patchParticipant(p.id, { attended: !p.attended })}
              className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
                p.attended ? 'border-slate-200 text-slate-500 hover:border-slate-300' : 'border-amber-300 bg-amber-50 text-amber-700'
              }`}
            >
              <UserX className="w-3.5 h-3.5" /> {p.attended ? 'Present' : 'Absent'}
            </button>

            {p.attended && (
              <>
                <div className="flex gap-2">
                  {(['breakdown', 'breakthrough'] as CompletionWord[]).map((word) => (
                    <button
                      key={word}
                      type="button"
                      disabled={readOnly || savingId === p.id}
                      onClick={() => patchParticipant(p.id, { completion_word: p.completion_word === word ? null : word })}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 capitalize ${
                        p.completion_word === word
                          ? word === 'breakdown'
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-blue-300'
                      }`}
                    >
                      {word === 'breakdown' ? <ThumbsDown className="w-3.5 h-3.5" /> : <ThumbsUp className="w-3.5 h-3.5" />}
                      {word}
                    </button>
                  ))}
                  {savingId === p.id && <Loader2 className="w-4 h-4 animate-spin text-slate-400 self-center" />}
                </div>

                <input
                  type="text"
                  disabled={readOnly}
                  placeholder="Optional note..."
                  defaultValue={p.completion_note || ''}
                  onBlur={(e) => {
                    if (e.target.value !== (p.completion_note || '')) {
                      patchParticipant(p.id, { completion_note: e.target.value })
                    }
                  }}
                  className="flex-1 min-w-40 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                />
              </>
            )}
          </Card>
        ))}
        {participants.length === 0 && (
          <p className="text-sm text-slate-500 text-center py-6">No participants added to this meeting yet.</p>
        )}
      </div>
    </div>
  )
}
