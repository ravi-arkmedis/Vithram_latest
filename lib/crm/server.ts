import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

export type CrmLevel = 'admin' | 'management' | 'sales_manager'

export interface CrmContext {
  userId: string
  name: string
  role: string
  level: CrmLevel
}

/**
 * Role mapping for CRM permissions.
 *  - owner               -> Admin       (everything, incl. settings)
 *  - finance / planning  -> Management  (see all data, set targets, review, assign actions)
 *  - anyone else         -> Sales Manager (own data only)
 * Who can open the CRM screen at all is still controlled by the sidebar roles
 * and the existing Screen Access admin.
 */
const MANAGEMENT_ROLES = ['finance', 'planning']

export function levelForRole(role: string): CrmLevel {
  if (role === 'owner') return 'admin'
  if (MANAGEMENT_ROLES.includes(role)) return 'management'
  return 'sales_manager'
}

export function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export type Service = ReturnType<typeof getServiceClient>

export async function requireCrm(): Promise<
  { ctx: CrmContext; service: Service; res?: undefined } | { res: NextResponse; ctx?: undefined; service?: undefined }
> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }

  const service = getServiceClient()
  const { data: profile } = await service
    .from('profiles')
    .select('id, name, role')
    .eq('id', user.id)
    .maybeSingle()
  if (!profile) return { res: NextResponse.json({ error: 'Profile not found' }, { status: 403 }) }

  return {
    ctx: { userId: profile.id, name: profile.name, role: profile.role, level: levelForRole(profile.role) },
    service,
  }
}

export const isPrivileged = (ctx: CrmContext) => ctx.level !== 'sales_manager'

/** Sales managers are always pinned to themselves; others may pick one. */
export function scopeManager(ctx: CrmContext, requested: string | null | undefined): string | null {
  if (ctx.level === 'sales_manager') return ctx.userId
  return requested || null
}

/** True when the CRM tables / columns have not been created yet (migration not run). */
export function isMissingSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  const msg = (error.message ?? '').toLowerCase()
  return (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST205' ||
    error.code === 'PGRST204' ||
    error.code === 'PGRST200' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  )
}

export function dbError(error: { code?: string; message?: string }) {
  if (isMissingSchema(error)) {
    return NextResponse.json(
      { error: 'CRM tables are not set up yet. Run scripts/141_sales_crm.sql in Supabase.', setupRequired: true },
      { status: 503 },
    )
  }
  return NextResponse.json({ error: error.message ?? 'Database error' }, { status: 400 })
}

const IST = '+05:30'

export interface Period {
  month: string // YYYY-MM
  start: string // YYYY-MM-01
  end: string // first day of next month (exclusive)
  startTs: string
  endTs: string
}

export function currentMonth(): string {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000)
  return d.toISOString().slice(0, 7)
}

export function monthPeriod(month?: string | null): Period {
  const m = month && /^\d{4}-\d{2}$/.test(month) ? month : currentMonth()
  const [y, mo] = m.split('-').map(Number)
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
  const start = `${m}-01`
  const end = `${next}-01`
  return { month: m, start, end, startTs: `${start}T00:00:00${IST}`, endTs: `${end}T00:00:00${IST}` }
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Monday of the week containing `date` (YYYY-MM-DD). */
export function weekStartOf(date?: string | null): string {
  const base = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
  const d = new Date(`${base}T00:00:00Z`)
  const dow = (d.getUTCDay() + 6) % 7 // Mon = 0
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

export function todayIst(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
}

export async function writeAudit(
  service: Service,
  entry: { entity: string; entityId?: string | null; action: 'create' | 'update' | 'delete'; oldData?: unknown; newData?: unknown; by: string },
) {
  const { error } = await service.from('crm_audit_log').insert({
    entity: entry.entity,
    entity_id: entry.entityId ?? null,
    action: entry.action,
    old_data: entry.oldData ?? null,
    new_data: entry.newData ?? null,
    changed_by: entry.by,
  })
  if (error) console.error('[v0] CRM audit write failed:', error.message)
}

export function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : 0
}

export function str(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : ''
  return s === '' ? null : s
}

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
