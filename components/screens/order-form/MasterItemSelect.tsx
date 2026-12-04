'use client'

import React from 'react'

export interface MasterItemOption {
  id: string
  item_id: string
  description: string
  unit: string
  hsn_code: string
  selling_rate?: number | string | null
  cgst_rate?: number | string | null
  sgst_rate?: number | string | null
  igst_rate?: number | string | null
}

interface Props {
  options: MasterItemOption[]
  value: string
  placeholder: string
  className: string
  onOpen?: () => void
  onSelect: (option: MasterItemOption) => void
}

// Search-and-pick from a master list (used for Inventory Master components).
// Only existing master records can be chosen — free text is never accepted.
export function MasterItemSelect({ options, value, placeholder, className, onOpen, onSelect }: Props) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const wrapRef = React.useRef<HTMLDivElement>(null)

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? options.filter((o) => o.item_id.toLowerCase().includes(q) || o.description.toLowerCase().includes(q))
      : options
    return list.slice(0, 50)
  }, [options, query])

  return (
    <div
      ref={wrapRef}
      className="relative"
      onBlur={(e) => {
        if (wrapRef.current?.contains(e.relatedTarget as Node)) return
        setOpen(false)
        setQuery('')
      }}
    >
      <input
        type="text"
        value={open ? query : value}
        onFocus={() => {
          setOpen(true)
          onOpen?.()
        }}
        onChange={(e) => setQuery(e.target.value)}
        className={className}
        placeholder={value || placeholder}
        autoComplete="off"
      />
      {open && (
        <div
          className="absolute z-30 mt-1 w-full max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg"
          role="listbox"
        >
          {filtered.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No matching items.</p>}
          {filtered.map((o) => (
            <button
              type="button"
              key={o.id}
              role="option"
              aria-selected={o.item_id === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSelect(o)
                setOpen(false)
                setQuery('')
              }}
              className="block w-full px-3 py-2 text-left text-sm hover:bg-blue-50"
            >
              <span className="font-semibold text-slate-900">{o.item_id}</span>
              <span className="text-slate-600"> — {o.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
