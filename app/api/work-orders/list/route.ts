import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { loadWoExecutions, syncWoDerived } from '@/lib/wo-execution'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const CHUNK = 1000
const DEFAULT_PAGE_SIZE = 15

// Stored statuses that make up each Status filter / card. "Work in Progress" is how the
// existing In Process (and legacy QC Inspection) statuses are shown; stored values are not changed.
const WIP_STATUSES = ['in process', 'qc inspection', 'work in progress']
const FILTER_STATUSES: Record<string, string[]> = {
  draft: ['draft'],
  released: ['released'],
  'work in progress': WIP_STATUSES,
  completed: ['completed'],
  'on hold': ['on hold'],
  cancelled: ['cancelled'],
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

function displayStatus(status: unknown): string {
  return WIP_STATUSES.includes(norm(status)) ? 'Work in Progress' : String(status ?? '')
}

function isMissingRelation(error: any): boolean {
  if (!error) return false
  const msg = String(error.message ?? '')
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|could not find the table|schema cache/i.test(msg)
  )
}

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>) {
  const out: T[] = []
  for (let from = 0; ; from += CHUNK) {
    const { data, error } = await build(from, from + CHUNK - 1)
    if (error) return { data: out, error }
    out.push(...(data ?? []))
    if (!data || data.length < CHUNK) break
  }
  return { data: out, error: null }
}

type ListRow = {
  key: string
  wo_id: string
  wo_number: string
  amendment_no: number | null
  is_current: boolean
  wo_date: string | null
  component_name: string | null
  component_code: string | null
  customer_order_no: string | null
  order_reference: string | null
  work_order_qty: number | null
  completed_qty: number | null
  balance_qty: number | null
  priority: string | null
  status: string | null
  short_closed?: boolean
  planned_start_date: string | null
  target_completion_date: string | null
}

// GET /api/work-orders/list — one row per saved version of each Work Order, plus overall card counts.
//   ?search=&status=&page=&page_size=
// The cards are always computed over every Work Order (each counted once, by its current status).
// Search and Status only narrow the table rows. Read-only: nothing is written.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const search = (searchParams.get('search') ?? '').trim().toLowerCase()
  const statusParam = norm(searchParams.get('status'))
  const pageSize = Math.max(1, parseInt(searchParams.get('page_size') ?? String(DEFAULT_PAGE_SIZE), 10) || DEFAULT_PAGE_SIZE)
  const requestedPage = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const service = getServiceClient()

  // Current version of every Work Order.
  const current = await fetchAll<any>((from, to) =>
    service.from('work_orders').select('*').order('created_at', { ascending: false }).range(from, to),
  )
  if (current.error) return NextResponse.json({ error: current.error.message }, { status: 500 })
  const workOrders = current.data

  // Lookup by the saved Stock Need ID, never by component or Item Code.
  const stockNeedIds = [...new Set(workOrders
    .filter(w => w.source_type === 'Stock Order' && w.stock_need_id)
    .map(w => String(w.stock_need_id)))]
  const stockNeedNumbers = new Map<string, string>()
  for (let i = 0; i < stockNeedIds.length; i += 200) {
    const { data: needs, error: needsError } = await service
      .from('min_max_stock_needs')
      .select('id,stock_need_no')
      .in('id', stockNeedIds.slice(i, i + 200))
    if (needsError) return NextResponse.json({ error: needsError.message }, { status: 500 })
    for (const need of needs ?? []) if (need.stock_need_no) stockNeedNumbers.set(need.id, need.stock_need_no)
  }
  function orderReference(row: any): string | null {
    const type = String(row.source_type ?? '').trim()
    if (type === 'Stock Order') {
      const number = stockNeedNumbers.get(String(row.stock_need_id ?? ''))
      return number ? `Stock Need: ${number}` : null
    }
    // Both Customer Shortage and Direct / Manual use only their saved reference.
    // For Direct / Manual this is plain text, not a linked Customer Order.
    return String(row.customer_order_no ?? '').trim() || null
  }

  // Work Orders with sent Job Orders show Completed / Balance derived from the real Job Order, GRN and QC records
  // (the same result Work Order Operations shows). Any failure here falls back to the stored values.
  const derivedByWo = new Map<string, { completed: number; balance: number }>()
  try {
    const candidates = workOrders.filter(w => !['draft', 'cancelled'].includes(norm(w.status)))
    const executions = await loadWoExecutions(service, candidates)
    for (const w of candidates) {
      const ex = executions.get(w.id)
      if (!ex || !ex.applicable) continue
      const synced = await syncWoDerived(service, w, ex)
      w.status = synced.status
      w.completed_qty = ex.completed_qty
      derivedByWo.set(w.id, { completed: ex.completed_qty, balance: Math.max(0, Number((ex.wo_qty - ex.completed_qty).toFixed(3))) })
    }
  } catch {
    derivedByWo.clear()
  }

  const counts = {
    total: workOrders.length,
    draft: workOrders.filter(w => norm(w.status) === 'draft').length,
    workInProgress: workOrders.filter(w => WIP_STATUSES.includes(norm(w.status))).length,
    completed: workOrders.filter(w => norm(w.status) === 'completed').length,
  }

  // Status filter always uses the Work Order's current status.
  const allowedStatuses = statusParam && statusParam !== 'all' ? FILTER_STATUSES[statusParam] : null
  const byStatus = allowedStatuses
    ? workOrders.filter(w => allowedStatuses.includes(norm(w.status)))
    : workOrders

  // Superseded versions (none until script 157 has been run). Only the fields the list shows are read.
  const versionsByWo = new Map<string, any[]>()
  const versions = await fetchAll<any>((from, to) =>
    service
      .from('work_order_versions')
      .select(
        'wo_id, amendment_no, ' +
        'component_code:snapshot->>component_code, component_name:snapshot->>component_name, ' +
        'customer_name:snapshot->>customer_name, customer_order_no:snapshot->>customer_order_no, ' +
        'source_type:snapshot->>source_type, stock_need_id:snapshot->>stock_need_id, ' +
        'work_order_qty:snapshot->>work_order_qty, priority:snapshot->>priority, ' +
        'planned_start_date:snapshot->>planned_start_date, target_completion_date:snapshot->>target_completion_date',
      )
      .order('amendment_no', { ascending: false })
      .range(from, to),
  )
  if (versions.error && !isMissingRelation(versions.error)) {
    return NextResponse.json({ error: versions.error.message }, { status: 500 })
  }
  for (const v of versions.data) {
    const list = versionsByWo.get(v.wo_id) ?? []
    list.push(v)
    versionsByWo.set(v.wo_id, list)
  }

  // Search is case-insensitive and partial, and matches a Work Order when its current version
  // or any saved version contains the text. Matching Work Orders keep all their versions together.
  const fieldsMatch = (r: Record<string, any>) =>
    ['wo_number', 'component_code', 'component_name', 'customer_name', 'customer_order_no']
      .some(f => r[f] != null && String(r[f]).toLowerCase().includes(search))

  const matching = search
    ? byStatus.filter(w =>
        fieldsMatch(w) || (versionsByWo.get(w.id) ?? []).some(v => fieldsMatch({ ...v, wo_number: w.wo_number })),
      )
    : byStatus

  const toNumber = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

  const rows: ListRow[] = []
  for (const w of matching) {
    const isDraft = norm(w.status) === 'draft'
    const woQty = toNumber(w.work_order_qty) ?? 0
    const derived = derivedByWo.get(w.id)
    const completed = derived ? derived.completed : Number(w.completed_qty ?? 0)
    // Same Completed / Balance values that Work Order Operations shows for the current version.
    const balance = derived
      ? derived.balance
      : w.balance_qty != null ? Number(w.balance_qty) : woQty - completed - Number(w.rejected_qty ?? 0)

    rows.push({
      key: `${w.id}:current`,
      wo_id: w.id,
      wo_number: w.wo_number,
      amendment_no: isDraft ? null : Number(w.amendment_no ?? 0),
      is_current: true,
      wo_date: w.wo_date ?? null,
      component_name: w.component_name ?? null,
      component_code: w.component_code ?? null,
      customer_order_no: w.customer_order_no ?? null,
      order_reference: orderReference(w),
      work_order_qty: toNumber(w.work_order_qty),
      completed_qty: completed,
      balance_qty: balance,
      priority: w.priority ?? null,
      status: displayStatus(w.status),
      short_closed: w.short_closed === true,
      planned_start_date: w.planned_start_date ?? null,
      target_completion_date: w.target_completion_date ?? null,
    })

    for (const v of versionsByWo.get(w.id) ?? []) {
      rows.push({
        key: `${w.id}:v${v.amendment_no}`,
        wo_id: w.id,
        wo_number: w.wo_number,
        amendment_no: Number(v.amendment_no),
        is_current: false,
        wo_date: w.wo_date ?? null,
        component_name: v.component_name ?? null,
        component_code: v.component_code ?? null,
        customer_order_no: v.customer_order_no ?? null,
        order_reference: orderReference(v),
        work_order_qty: toNumber(v.work_order_qty),
        completed_qty: null,
        balance_qty: null,
        priority: v.priority ?? null,
        status: null,
        planned_start_date: v.planned_start_date ?? null,
        target_completion_date: v.target_completion_date ?? null,
      })
    }
  }

  const total = rows.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(requestedPage, totalPages)
  const start = (page - 1) * pageSize

  return NextResponse.json({
    rows: rows.slice(start, start + pageSize),
    total,
    page,
    totalPages,
    pageSize,
    counts,
  })
}
