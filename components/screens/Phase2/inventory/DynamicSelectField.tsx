'use client'

import React, { useState, useRef, useEffect } from 'react'
import { Plus, Loader2, X, Check, AlertCircle } from 'lucide-react'

export interface LookupOption {
  id: string
  name: string
  sort_order?: number
}

interface DynamicSelectFieldProps {
  /** Currently selected option id */
  value: string
  onChange: (id: string) => void
  /** Options fetched from the API */
  options: LookupOption[]
  /** Loading state while SWR is fetching */
  loading?: boolean
  /** Placeholder shown as the first <option> */
  placeholder?: string
  /** URL segment for /api/inventory/lookup/[type] */
  lookupType: string
  /** Called after a new option has been successfully added (should call SWR mutate) */
  onAdded: () => void
  required?: boolean
  disabled?: boolean
  /** Extra label shown inside the inline "add" row, e.g. "unit abbreviation" */
  abbreviationField?: boolean
}

const BASE_SELECT =
  'flex-1 min-w-0 border border-gray-300 rounded-l-md px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-gray-50 disabled:text-gray-400'

export function DynamicSelectField({
  value,
  onChange,
  options,
  loading,
  placeholder = 'Select...',
  lookupType,
  onAdded,
  required,
  disabled,
  abbreviationField,
}: DynamicSelectFieldProps) {
  const [showAdd, setShowAdd]       = useState(false)
  const [newName, setNewName]       = useState('')
  const [newAbbr, setNewAbbr]       = useState('')
  const [adding,  setAdding]        = useState(false)
  const [addError, setAddError]     = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus the inline input when the add row opens
  useEffect(() => {
    if (showAdd) inputRef.current?.focus()
  }, [showAdd])

  function openAdd() {
    setShowAdd(true)
    setNewName('')
    setNewAbbr('')
    setAddError('')
  }

  function closeAdd() {
    setShowAdd(false)
    setNewName('')
    setNewAbbr('')
    setAddError('')
  }

  async function handleAdd() {
    const trimmed = newName.trim()
    if (!trimmed) return

    setAdding(true)
    setAddError('')

    try {
      const body: Record<string, string> = { name: trimmed }
      if (abbreviationField) body.abbreviation = newAbbr.trim() || trimmed

      const res = await fetch(`/api/inventory/lookup/${lookupType}`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      })

      const json = await res.json()
      if (!res.ok) {
        setAddError(json.error || 'Failed to add option.')
        return
      }

      // Refresh the parent SWR cache, then select the new item
      onAdded()
      onChange(json.item.id)
      closeAdd()
    } catch {
      setAddError('Network error. Please try again.')
    } finally {
      setAdding(false)
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter')  { e.preventDefault(); handleAdd() }
    if (e.key === 'Escape') { e.preventDefault(); closeAdd()  }
  }

  return (
    <div className="space-y-1.5">
      {/* ── Select + "+" button row ── */}
      <div className="flex items-stretch">
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          className={BASE_SELECT}
          required={required}
          disabled={disabled || loading}
        >
          <option value="">
            {loading ? 'Loading...' : placeholder}
          </option>
          {options.map(opt => (
            <option key={opt.id} value={opt.id}>{opt.name}</option>
          ))}
        </select>

        {/* Add button */}
        <button
          type="button"
          onClick={showAdd ? closeAdd : openAdd}
          title={showAdd ? 'Cancel' : 'Add new option'}
          disabled={disabled}
          className="flex items-center justify-center w-9 flex-shrink-0 border border-l-0 border-gray-300 rounded-r-md bg-gray-50 hover:bg-blue-50 hover:border-blue-400 hover:text-blue-600 text-gray-500 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {showAdd
            ? <X className="w-3.5 h-3.5" />
            : <Plus className="w-4 h-4" />
          }
        </button>
      </div>

      {/* ── Inline "add new option" panel ── */}
      {showAdd && (
        <div className="border border-blue-200 rounded-md bg-blue-50 px-3 py-2.5 space-y-2">
          <p className="text-[11px] font-semibold text-blue-700 uppercase tracking-wide">
            Add new option
          </p>

          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Option name..."
              className="flex-1 min-w-0 border border-gray-300 rounded-md px-2.5 py-1.5 text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
            />

            {abbreviationField && (
              <input
                type="text"
                value={newAbbr}
                onChange={e => setNewAbbr(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Abbr. (e.g. Kg)"
                className="w-28 flex-shrink-0 border border-gray-300 rounded-md px-2.5 py-1.5 text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
              />
            )}

            <button
              type="button"
              onClick={handleAdd}
              disabled={adding || !newName.trim()}
              className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-md text-xs font-medium transition-colors flex-shrink-0"
            >
              {adding
                ? <Loader2 className="w-3 h-3 animate-spin" />
                : <Check    className="w-3 h-3" />
              }
              {adding ? 'Adding...' : 'Add'}
            </button>

            <button
              type="button"
              onClick={closeAdd}
              className="p-1.5 text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {addError && (
            <p className="flex items-center gap-1 text-[11px] text-red-600">
              <AlertCircle className="w-3 h-3 flex-shrink-0" />
              {addError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
