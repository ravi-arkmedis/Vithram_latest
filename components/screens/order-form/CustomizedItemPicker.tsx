'use client'

import React from 'react'

export interface CustomizedConfig {
  id: string
  customized_item_id: string
  description: string | null
  source_product_code: string | null
  source_product_name: string | null
  uom: string | null
  hsn_code: string | null
  source_order_number: string | null
  source_line_no: number | null
}

interface Props {
  value: string
  hasSelectedConfig: boolean
  conflict: boolean
  className: string
  onPatch: (patch: Record<string, unknown>) => void
}

// Type a brand-new Customized Item ID, or search and pick a previously saved
// customized configuration. All lookups are event-driven (debounced on typing).
export function CustomizedItemPicker({ value, hasSelectedConfig, conflict, className, onPatch }: Props) {
  const [open, setOpen] = React.useState(false)
  const [results, setResults] = React.useState<CustomizedConfig[]>([])
  const [loading, setLoading] = React.useState(false)
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const requestRef = React.useRef(0)
  const wrapRef = React.useRef<HTMLDivElement>(null)

  const runSearch = (text: string, checkConflict: boolean) => {
    const requestId = ++requestRef.current
    setLoading(true)
    const term = text.trim()
    const searchReq = fetch(`/api/orders/customized-configs?q=${encodeURIComponent(term)}`).then((r) => r.json())
    const exactReq = checkConflict && term
      ? fetch(`/api/orders/customized-configs?exact=${encodeURIComponent(term)}`).then((r) => r.json())
      : Promise.resolve(null)

    Promise.all([searchReq, exactReq])
      .then(([search, exact]) => {
        if (requestId !== requestRef.current) return
        setResults(Array.isArray(search?.configs) ? search.configs : [])
        if (checkConflict) {
          const exists = Array.isArray(exact?.configs) && exact.configs.length > 0
          onPatch({ idConflict: exists })
        }
      })
      .catch(() => { /* lookup is advisory; the server re-validates on save */ })
      .finally(() => { if (requestId === requestRef.current) setLoading(false) })
  }

  const handleChange = (text: string) => {
    onPatch({
      productCode: text,
      customConfigId: undefined,
      customConfigSource: undefined,
      idConflict: false,
    })
    setOpen(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => runSearch(text, true), 350)
  }

  const handleSelect = (c: CustomizedConfig) => {
    onPatch({
      productCode: c.customized_item_id,
      productName: c.source_product_name ?? c.customized_item_id,
      productDescription: c.description ?? '',
      sourceProductCode: c.source_product_code ?? '',
      sourceProductName: c.source_product_name ?? '',
      uom: c.uom ?? undefined,
      hsnCode: c.hsn_code ?? '',
      customConfigId: c.id,
      customConfigSource: c.source_order_number
        ? `${c.source_order_number}${c.source_line_no ? ` · line ${c.source_line_no}` : ''}`
        : undefined,
      idConflict: false,
    })
    setOpen(false)
  }

  const handleBlur = (e: React.FocusEvent) => {
    if (wrapRef.current?.contains(e.relatedTarget as Node)) return
    setOpen(false)
  }

  return (
    <div ref={wrapRef} className="relative" onBlur={handleBlur}>
      <input
        type="text"
        value={value}
        onFocus={() => {
          setOpen(true)
          runSearch(value, false)
        }}
        onChange={(e) => handleChange(e.target.value)}
        className={`${className} ${conflict ? 'border-red-400 bg-red-50' : hasSelectedConfig ? 'bg-blue-50 border-blue-300' : ''}`}
        placeholder="Type a new ID or search saved configurations…"
        autoComplete="off"
      />
      {open && (
        <div
          className="absolute z-30 mt-1 w-full max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg"
          role="listbox"
        >
          {loading && results.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">Searching…</p>}
          {!loading && results.length === 0 && (
            <p className="px-3 py-2 text-xs text-slate-500">No saved configurations match. Keep typing to create a new ID.</p>
          )}
          {results.map((c) => (
            <button
              type="button"
              key={c.id}
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(c)}
              className="block w-full px-3 py-2 text-left text-sm hover:bg-blue-50"
            >
              <span className="font-semibold text-slate-900">{c.customized_item_id}</span>
              {c.description ? <span className="text-slate-600"> — {c.description}</span> : null}
              <span className="block text-xs text-slate-500">
                Based on {c.source_product_code || '—'}
                {c.source_order_number ? ` · from ${c.source_order_number}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
