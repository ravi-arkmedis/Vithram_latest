'use client'

import React, { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { formatBomDate, parseBomDate } from '@/lib/bom-date'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

const inputCls =
  'w-full border border-slate-300 rounded-md pl-3 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500'

/**
 * dd/mm/yyyy date field with a calendar picker. Typing a date stays possible;
 * the calendar means users never have to type one. The value is always the raw
 * text shown in the box, so the parent validates it with parseBomDate on save.
 */
export function BomDateField({
  value,
  onChange,
  label,
  invalid,
}: {
  value: string
  onChange: (next: string) => void
  label: string
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const parsed = parseBomDate(value)
  const today = new Date()
  const [viewYear, setViewYear] = useState(parsed?.year ?? today.getFullYear())
  const [viewMonth, setViewMonth] = useState((parsed?.month ?? today.getMonth() + 1) - 1) // 0-11

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function toggleOpen() {
    if (!open) {
      const p = parseBomDate(value)
      const now = new Date()
      setViewYear(p?.year ?? now.getFullYear())
      setViewMonth((p?.month ?? now.getMonth() + 1) - 1)
    }
    setOpen((o) => !o)
  }

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const leadingBlanks = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7 // Monday-first
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: Array<number | null> = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const isSelected = (day: number) =>
    !!parsed && parsed.day === day && parsed.month === viewMonth + 1 && parsed.year === viewYear
  const isToday = (day: number) =>
    today.getDate() === day && today.getMonth() === viewMonth && today.getFullYear() === viewYear

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="dd/mm/yyyy"
        aria-label={label}
        aria-invalid={invalid ? true : undefined}
        className={`${inputCls} ${invalid ? 'border-red-400' : ''}`}
      />
      <button
        type="button"
        onClick={toggleOpen}
        aria-label={`Open ${label} calendar`}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100"
      >
        <CalendarDays className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`${label} calendar`}
          className="absolute z-30 mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg p-3"
        >
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="p-1 rounded hover:bg-slate-100 text-slate-600"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1 text-sm font-medium text-slate-800">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Month"
                className="bg-transparent text-sm focus:outline-none cursor-pointer"
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={viewYear}
                min={1900}
                max={2100}
                onChange={(e) => {
                  const y = Number(e.target.value)
                  if (y >= 1900 && y <= 2100) setViewYear(y)
                }}
                aria-label="Year"
                className="w-16 bg-transparent text-sm focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="p-1 rounded hover:bg-slate-100 text-slate-600"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] text-slate-400 mb-1">
            {WEEKDAYS.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((day, i) =>
              day === null ? (
                <div key={`b${i}`} />
              ) : (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    onChange(formatBomDate({ day, month: viewMonth + 1, year: viewYear }))
                    setOpen(false)
                  }}
                  aria-pressed={isSelected(day)}
                  className={`h-8 rounded text-sm ${
                    isSelected(day)
                      ? 'bg-blue-600 text-white'
                      : isToday(day)
                        ? 'border border-blue-400 text-slate-800 hover:bg-blue-50'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {day}
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  )
}
