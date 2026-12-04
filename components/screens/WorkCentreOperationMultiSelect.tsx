'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export interface OperationChoice {
  code: string
  name: string
  status: string
}

// Allowed Operations is stored as one comma-separated text value of operation codes.
export function parseOperationCodes(value: string | null | undefined): string[] {
  if (!value) return []
  return value.split(',').map(s => s.trim()).filter(Boolean)
}

export function joinOperationCodes(codes: string[]): string {
  return codes.join(',')
}

interface Props {
  label: string
  required?: boolean
  placeholder: string
  operations: OperationChoice[]
  selected: string[]
  onChange: (codes: string[]) => void
}

export function WorkCentreOperationMultiSelect({
  label, required, placeholder, operations, selected, onChange,
}: Props) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const byCode = new Map(operations.map(o => [o.code, o]))
  const activeOps = operations.filter(o => o.status === 'active')
  // Saved references that are no longer Active (or no longer exist) stay visible and removable,
  // but can never be newly added.
  const retainedOnly = selected.filter(code => byCode.get(code)?.status !== 'active')

  const labelFor = (code: string) => {
    const op = byCode.get(code)
    return op ? `${op.code} — ${op.name}` : code
  }

  const toggle = (code: string) => {
    onChange(selected.includes(code) ? selected.filter(c => c !== code) : [...selected, code])
  }

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs text-slate-500 mb-1">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full min-h-8 px-2.5 py-1 text-xs border border-slate-300 rounded bg-white text-left flex items-center gap-1 focus:outline-none focus:ring-1 focus:ring-blue-500"
      >
        <span className="flex-1 flex flex-wrap gap-1">
          {selected.length === 0 ? (
            <span className="text-slate-400">{placeholder}</span>
          ) : (
            selected.map(code => (
              <span key={code} className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 rounded px-1.5 py-0.5 font-mono">
                {code}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Remove ${code}`}
                  onClick={e => { e.stopPropagation(); toggle(code) }}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(code) } }}
                  className="hover:text-blue-900"
                >
                  <X className="w-3 h-3" />
                </span>
              </span>
            ))
          )}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-multiselectable="true"
          className="absolute z-20 mt-1 w-full max-h-56 overflow-auto bg-white border border-slate-200 rounded shadow-lg py-1"
        >
          {retainedOnly.map(code => (
            <li key={`saved-${code}`}>
              <button
                type="button"
                onClick={() => toggle(code)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-left hover:bg-slate-50 text-slate-500"
              >
                <Check className="w-3.5 h-3.5 text-blue-600" />
                <span className="flex-1">{labelFor(code)}</span>
                <span className="text-[10px] uppercase text-slate-400">
                  {byCode.get(code) ? 'Inactive' : 'Removed from master'}
                </span>
              </button>
            </li>
          ))}
          {activeOps.length === 0 && retainedOnly.length === 0 && (
            <li className="px-2.5 py-2 text-xs text-slate-400">No active operations available.</li>
          )}
          {activeOps.map(op => {
            const checked = selected.includes(op.code)
            return (
              <li key={op.code}>
                <button
                  type="button"
                  onClick={() => toggle(op.code)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-left hover:bg-slate-50 text-slate-700"
                >
                  <span className={`w-3.5 h-3.5 border rounded-sm flex items-center justify-center ${checked ? 'bg-blue-600 border-blue-600' : 'border-slate-300'}`}>
                    {checked && <Check className="w-3 h-3 text-white" />}
                  </span>
                  {op.code} — {op.name}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
