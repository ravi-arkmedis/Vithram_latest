'use client'

import React, { useRef, useState } from 'react'
import StoresReceivingPanel from './StoresReceivingPanel'
import StoresIssueWorkspace from './StoresIssueWorkspace'

const TABS = [
  { id: 'receiving', label: 'Raw Material Receiving' },
  { id: 'issue', label: 'Issue to Production' },
] as const

type TabId = (typeof TABS)[number]['id']

export default function StoresScreen() {
  const [tab, setTab] = useState<TabId>('receiving')
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ receiving: null, issue: null })

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = TABS[(index + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].id
    setTab(next)
    tabRefs.current[next]?.focus()
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-5 pt-3">
        <h1 className="text-base font-bold text-gray-900">Stores</h1>
        <div role="tablist" aria-label="Stores sections" className="flex gap-1 mt-2">
          {TABS.map((t, i) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                ref={el => { tabRefs.current[t.id] = el }}
                role="tab"
                id={`stores-tab-${t.id}`}
                aria-selected={active}
                aria-controls={`stores-panel-${t.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={e => onKeyDown(e, i)}
                className={`px-4 py-2 text-xs font-semibold border-b-2 -mb-px transition-colors ${
                  active ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                {t.label}
              </button>
            )
          })}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`stores-panel-${tab}`}
        aria-labelledby={`stores-tab-${tab}`}
        className="flex-1 min-h-0"
      >
        {tab === 'receiving' ? <StoresReceivingPanel /> : <StoresIssueWorkspace />}
      </div>
    </div>
  )
}
