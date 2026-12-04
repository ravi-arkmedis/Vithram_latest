'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { fetcher, monthNow, type CrmFilters, type CrmMeta } from '@/lib/crm/client'
import { ActionsTab } from './ActionsTab'
import { DashboardTab } from './DashboardTab'
import { DirectSalesTab } from './DirectSalesTab'
import { DistributorsTab } from './DistributorsTab'
import { ReviewTab } from './ReviewTab'
import { TargetsForecastsTab } from './TargetsForecastsTab'
import { ErrorNote, inputCls } from './ui'

const TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'direct', label: 'Direct Sales' },
  { id: 'distributors', label: 'Distributors' },
  { id: 'actions', label: 'Action Points' },
  { id: 'weekly', label: 'Weekly Review' },
  { id: 'monthly', label: 'Monthly Review' },
  { id: 'targets', label: 'Targets & Forecasts' },
] as const

type TabId = (typeof TABS)[number]['id']

export function CrmScreen() {
  const { data: meta, error, isLoading, mutate } = useSWR<CrmMeta>('/api/crm/meta', fetcher)
  const [tab, setTab] = useState<TabId>('dashboard')
  const [filters, setFilters] = useState<CrmFilters>({ month: monthNow(), salesManagerId: '', channel: 'all', region: '' })
  const set = (patch: Partial<CrmFilters>) => setFilters((f) => ({ ...f, ...patch }))

  if (isLoading) return <p className="p-6 text-sm text-muted-foreground">Loading CRM…</p>
  if (error) {
    return (
      <div className="p-6">
        <ErrorNote>{error.message}</ErrorNote>
      </div>
    )
  }
  if (!meta) return null

  if (meta.setupRequired) {
    return (
      <div className="p-6">
        <ErrorNote>
          The CRM database tables have not been created yet. Run scripts/141_sales_crm.sql in your database, then reload this page.
        </ErrorNote>
      </div>
    )
  }

  const privileged = meta.me.level !== 'sales_manager'

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-balance">Sales CRM</h1>
        <p className="text-sm text-muted-foreground">
          Direct sales visits, distributor follow-ups, targets and forecasts for {privileged ? 'the sales team' : meta.me.name}.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Month
          <input
            type="month"
            className={`${inputCls} w-40`}
            value={filters.month}
            onChange={(e) => e.target.value && set({ month: e.target.value })}
          />
        </label>
        {privileged ? (
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Sales Manager
            <select className={`${inputCls} w-48`} value={filters.salesManagerId} onChange={(e) => set({ salesManagerId: e.target.value })}>
              <option value="">All managers</option>
              {meta.salesManagers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Channel
          <select className={`${inputCls} w-40`} value={filters.channel} onChange={(e) => set({ channel: e.target.value })}>
            <option value="all">All channels</option>
            <option value="direct">Direct</option>
            <option value="distributor">Distributor</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Region
          <select className={`${inputCls} w-40`} value={filters.region} onChange={(e) => set({ region: e.target.value })}>
            <option value="">All regions</option>
            {meta.regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav aria-label="CRM sections" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
              tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'dashboard' ? <DashboardTab meta={meta} filters={filters} /> : null}
      {tab === 'direct' ? <DirectSalesTab meta={meta} filters={filters} /> : null}
      {tab === 'distributors' ? <DistributorsTab meta={meta} filters={filters} onMetaChange={() => mutate()} /> : null}
      {tab === 'actions' ? <ActionsTab meta={meta} /> : null}
      {tab === 'weekly' ? <ReviewTab meta={meta} filters={filters} type="weekly" /> : null}
      {tab === 'monthly' ? <ReviewTab meta={meta} filters={filters} type="monthly" /> : null}
      {tab === 'targets' ? <TargetsForecastsTab meta={meta} filters={filters} /> : null}
    </div>
  )
}
