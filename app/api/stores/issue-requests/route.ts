import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'

const CHUNK = 1000

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

// Same display rule the Work Order list uses; the stored status is never changed.
const WIP_STATUSES = ['in process', 'qc inspection', 'work in progress']
const displayStatus = (status: unknown) => (WIP_STATUSES.includes(norm(status)) ? 'Work in Progress' : String(status ?? ''))

/**
 * GET /api/stores/issue-requests
 * Read-only. One row per current Work Order that has been successfully released (any non-Draft Work Order).
 * Drafts never appear, and a failed Release leaves the Work Order a Draft, so it cannot appear either.
 * Amendments update the same work_orders row, so a Work Order can never be listed twice.
 * Nothing is issued, reserved or moved here.
 */
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const workOrders: Record<string, any>[] = []
  for (let from = 0; ; from += CHUNK) {
    const { data, error } = await service
      .from('work_orders')
      .select('id, wo_number, wo_date, component_name, component_code, production_owner_id, priority, status, created_at')
      .order('created_at', { ascending: false })
      .range(from, from + CHUNK - 1)
    if (error) return NextResponse.json({ error: `Unable to read Work Orders: ${error.message}` }, { status: 500 })
    workOrders.push(...(data ?? []))
    if (!data || data.length < CHUNK) break
  }

  const released = workOrders.filter(w => norm(w.status) !== 'draft')

  const ownerIds = Array.from(new Set(released.map(w => w.production_owner_id).filter(Boolean))) as string[]
  const ownerName = new Map<string, string>()
  for (let i = 0; i < ownerIds.length; i += 100) {
    const { data, error } = await service.from('profiles').select('id, name, email').in('id', ownerIds.slice(i, i + 100))
    if (error) return NextResponse.json({ error: `Unable to read Production Owners: ${error.message}` }, { status: 500 })
    for (const p of data ?? []) ownerName.set(p.id, p.name || p.email || '')
  }

  const rows = released.map(w => ({
    wo_id: w.id as string,
    wo_number: w.wo_number as string,
    wo_date: (w.wo_date as string | null) ?? null,
    component_name: (w.component_name as string | null) ?? null,
    component_code: (w.component_code as string | null) ?? null,
    production_owner: w.production_owner_id ? ownerName.get(w.production_owner_id) || null : null,
    priority: (w.priority as string | null) ?? null,
    status: displayStatus(w.status),
  }))

  return NextResponse.json({ rows })
}
