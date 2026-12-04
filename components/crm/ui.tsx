'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { fmtDate, inr, label, type Row } from '@/lib/crm/client'

export const inputCls =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60'
export const textareaCls =
  'min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'

export function Field({ label: text, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1.5 text-sm', className)}>
      <span className="font-medium text-foreground">{text}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn('max-h-[90vh] overflow-y-auto', wide ? 'sm:max-w-4xl' : 'sm:max-w-2xl')}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-lg border bg-card text-card-foreground', className)}>
      {title || action ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </header>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Kpi({
  title,
  value,
  sub,
  onClick,
  tone,
}: {
  title: string
  value: ReactNode
  sub?: ReactNode
  onClick?: () => void
  tone?: 'warn' | 'good'
}) {
  const body = (
    <>
      <span className="text-xs font-medium text-muted-foreground">{title}</span>
      <span className={cn('text-xl font-semibold tabular-nums', tone === 'warn' && 'text-destructive')}>{value}</span>
      {sub ? <span className="text-xs text-muted-foreground">{sub}</span> : null}
    </>
  )
  const cls = 'flex min-w-0 flex-col gap-1 rounded-lg border bg-card p-3 text-left'
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 outline-none')}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

const TONES: Record<string, string> = {
  completed: 'bg-emerald-100 text-emerald-800',
  won: 'bg-emerald-100 text-emerald-800',
  active: 'bg-emerald-100 text-emerald-800',
  high: 'bg-red-100 text-red-800',
  overdue: 'bg-red-100 text-red-800',
  cancelled: 'bg-muted text-muted-foreground',
  inactive: 'bg-muted text-muted-foreground',
  lost: 'bg-muted text-muted-foreground',
  dropped: 'bg-muted text-muted-foreground',
  medium: 'bg-amber-100 text-amber-800',
  in_progress: 'bg-blue-100 text-blue-800',
  planned: 'bg-blue-100 text-blue-800',
  rescheduled: 'bg-amber-100 text-amber-800',
  pending: 'bg-amber-100 text-amber-800',
  open: 'bg-blue-100 text-blue-800',
}

export function StatusPill({ value }: { value: unknown }) {
  const key = String(value ?? '')
  return (
    <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', TONES[key] ?? 'bg-muted text-foreground')}>
      {label(key) || '—'}
    </span>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  )
}

export function DataTable({
  columns,
  rows,
  empty = 'No records.',
  onRow,
}: {
  columns: { key: string; label: string; kind?: 'text' | 'money' | 'date' | 'status'; render?: (row: Row) => ReactNode }[]
  rows: Row[]
  empty?: string
  onRow?: (row: Row) => void
}) {
  if (rows.length === 0) return <Empty>{empty}</Empty>
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full min-w-max text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('px-3 py-2 font-medium', c.kind === 'money' && 'text-right')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i} className={cn('border-t', onRow && 'cursor-pointer hover:bg-accent/50')} onClick={onRow ? () => onRow(r) : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={cn('px-3 py-2 align-top', c.kind === 'money' && 'text-right tabular-nums')}>
                  {c.render ? c.render(r) : cell(r[c.key], c.kind)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function cell(v: unknown, kind?: string) {
  if (kind === 'money') return inr(v)
  if (kind === 'date') return fmtDate(v)
  if (kind === 'status') return <StatusPill value={v} />
  return v === null || v === undefined || v === '' ? '—' : String(v)
}

export function pctText(p: number | null | undefined) {
  return p === null || p === undefined ? '—' : `${p}%`
}
