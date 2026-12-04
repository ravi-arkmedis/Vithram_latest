'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Plus, X, Loader2, Target } from 'lucide-react'
import type { StopMeetingParticipant, StopMeetingOutcome } from './types'

interface ClarityRoundProps {
  meetingId: string
  participants: StopMeetingParticipant[]
  outcomes: StopMeetingOutcome[]
  readOnly?: boolean
  onOutcomesChanged: (outcomes: StopMeetingOutcome[]) => void
}

const MAX_OUTCOMES = 3

export function ClarityRound({ meetingId, participants, outcomes, readOnly, onOutcomesChanged }: ClarityRoundProps) {
  const [savingKey, setSavingKey] = React.useState<string | null>(null)
  const [drafts, setDrafts] = React.useState<Record<string, string>>({})

  function outcomesFor(participantId: string) {
    return outcomes.filter((o) => o.participant_id === participantId).sort((a, b) => a.sort_order - b.sort_order)
  }

  async function addOutcome(participantId: string) {
    const text = (drafts[participantId] || '').trim()
    if (!text) return
    const existing = outcomesFor(participantId)
    if (existing.length >= MAX_OUTCOMES) return

    setSavingKey(participantId)
    try {
      const res = await fetch(`/api/stop-meetings/${meetingId}/outcomes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participant_id: participantId, outcome_text: text, sort_order: existing.length }),
      })
      if (res.ok) {
        const json = await res.json()
        onOutcomesChanged([...outcomes, json.outcome])
        setDrafts((d) => ({ ...d, [participantId]: '' }))
      }
    } finally {
      setSavingKey(null)
    }
  }

  async function removeOutcome(outcomeId: string) {
    setSavingKey(outcomeId)
    try {
      const res = await fetch(`/api/stop-meetings/${meetingId}/outcomes?id=${outcomeId}`, { method: 'DELETE' })
      if (res.ok) {
        onOutcomesChanged(outcomes.filter((o) => o.id !== outcomeId))
      }
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Target className="w-4 h-4 text-blue-600" />
        <p className="text-sm text-slate-600">
          <span className="font-semibold">Clarity (10 min):</span> top 2–3 outcomes each person wants to achieve today.
          <span className="text-slate-400"> Not a full task list.</span>
        </p>
      </div>

      <div className="space-y-3">
        {participants.filter((p) => p.attended).map((p) => {
          const items = outcomesFor(p.id)
          return (
            <Card key={p.id} className="p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="font-semibold text-slate-900 text-sm">{p.name}</p>
                <span className="text-xs text-slate-400">{items.length}/{MAX_OUTCOMES}</span>
              </div>
              <ul className="space-y-1.5 mb-2">
                {items.map((o) => (
                  <li key={o.id} className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-1.5">
                    <span className="flex-1 text-sm text-slate-700">{o.outcome_text}</span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeOutcome(o.id)}
                        disabled={savingKey === o.id}
                        className="text-slate-400 hover:text-red-600 disabled:opacity-50"
                      >
                        {savingKey === o.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {!readOnly && items.length < MAX_OUTCOMES && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add an outcome for today..."
                    value={drafts[p.id] || ''}
                    onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        addOutcome(p.id)
                      }
                    }}
                    className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => addOutcome(p.id)}
                    disabled={savingKey === p.id || !(drafts[p.id] || '').trim()}
                    className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm"
                  >
                    {savingKey === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  </button>
                </div>
              )}
            </Card>
          )
        })}
        {participants.filter((p) => p.attended).length === 0 && (
          <p className="text-sm text-slate-500 text-center py-6">No attending participants to capture outcomes for.</p>
        )}
      </div>
    </div>
  )
}
