import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

// GRN-ENH-01: Read-only list projection. Never writes stock, QC or GRN records.
const STATES = ['Pending QC', 'Pending Raw Material Testing', 'Ready for Next Process',
  'Ready for Stores', 'Rework Pending', 'Non-reusable', 'Rejected',
  'Sent to Next Process', 'Received into Stock'] as const
const n = (value: unknown) => Math.max(0, Number(value) || 0)
const r = (value: number) => Math.round(value * 1000) / 1000
const key = (value: unknown) => String(value ?? '').trim().toLowerCase()
const split = <T>(items: T[], count = 250): T[][] => {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += count) chunks.push(items.slice(i, i + count))
  return chunks
}
type AnyRow = Record<string, any>
type Ready = { label: string; qty: number; uom: string }

export async function GET(request: NextRequest) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const q = new URL(request.url).searchParams
  const page = Math.max(1, Number(q.get('page')) || 1)
  const size = 20
  const src = q.get('source_type') ?? 'All'
  const status = q.get('status') ?? 'All'
  const readiness = q.get('readiness') ?? 'All'
  const itemType = q.get('item_type') ?? 'All'
  const joReturn = q.get('jo_return') ?? 'All'
  const search = key(q.get('search'))
  const poId = q.get('po_id')

  // Fetch the complete candidate scope before pagination: all filters and counters are global.
  const headers: AnyRow[] = []
  for (let offset = 0; ; offset += 500) {
    let query = service.from('grn').select('*').order('grn_date', { ascending: false })
      .order('created_at', { ascending: false }).range(offset, offset + 499)
    if (src !== 'All') query = query.eq('source_type', src)
    if (poId) query = query.eq('source_type', 'PO').eq('source_id', poId)
    const { data, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    headers.push(...(data ?? []))
    if (!data || data.length < 500) break
  }
  if (!headers.length) return NextResponse.json({ grns: [], total: 0, page: 1, pageSize: size,
    counts: { All: 0, Draft: 0, Created: 0 }, itemTypes: [], sourceTypes: [] })

  const ids = headers.map(g => g.id)
  const lines: AnyRow[] = []
  for (const batch of split(ids)) {
    const { data, error } = await service.from('grn_line_items').select('*').in('grn_id', batch)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    lines.push(...(data ?? []))
  }
  const linesByGrn = new Map<string, AnyRow[]>()
  for (const line of lines) linesByGrn.set(line.grn_id, [...(linesByGrn.get(line.grn_id) ?? []), line])
  const codes = [...new Set(lines.map(l => String(l.item_code ?? '').trim()).filter(Boolean))]
  const typesByCode = new Map<string, string>()
  for (const batch of split(codes)) {
    const { data, error } = await service.from('inventory_items')
      .select('item_code, inventory_item_types(name)').in('item_code', batch)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    for (const row of (data ?? []) as AnyRow[]) {
      const t = Array.isArray(row.inventory_item_types) ? row.inventory_item_types[0] : row.inventory_item_types
      if (t?.name) typesByCode.set(key(row.item_code), String(t.name))
    }
  }
  const heatByLine = new Map<string, AnyRow[]>()
  for (const batch of split(lines.map(l => l.id))) {
    const { data, error } = await service.from('grn_line_heat_sources').select('*').in('grn_line_item_id', batch)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    for (const h of data ?? []) heatByLine.set(h.grn_line_item_id, [...(heatByLine.get(h.grn_line_item_id) ?? []), h])
  }
  const heatIds = [...heatByLine.values()].flat().map(h => h.id)
  const heatPosted = new Map<string, number>()
  for (const batch of split(heatIds)) {
    const { data, error } = await service.from('inventory_stock_sources')
      .select('heat_source_id, posted_qty').in('heat_source_id', batch)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    for (const h of data ?? []) heatPosted.set(h.heat_source_id, n(h.posted_qty))
  }
  const joIds = [...new Set(headers.filter(g => g.source_type === 'JO').map(g => g.source_id).filter(Boolean))]
  const joById = new Map<string, AnyRow>()
  for (const batch of split(joIds)) {
    const { data, error } = await service.from('job_orders')
      .select('id, jo_number, replacement_grn_line_item_id').in('id', batch)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    for (const jo of data ?? []) joById.set(jo.id, jo)
  }
  // The saved-routing destination RPC also handles a one-operation WO as Final.
  // Missing/ambiguous routing stays 'Unknown' instead of inventing a Stores destination.
  const joGrns = headers.filter(g => g.source_type === 'JO' && g.status !== 'Draft')
  const destinationByGrn = new Map<string, string>()
  for (const group of split(joGrns, 30)) await Promise.all(group.map(async g => {
    const { data, error } = await service.rpc('grn_jo_destination', { p_grn_id: g.id })
    destinationByGrn.set(g.id, error ? 'UNKNOWN' : String(data?.destination ?? 'UNKNOWN'))
  }))
  const usedByLine = new Map<string, number>()
  const unresolvedUsed = new Set<string>()
  const joLines = lines.filter(l => joGrns.some(g => g.id === l.grn_id))
  for (const group of split(joLines, 30)) await Promise.all(group.map(async l => {
    const { data, error } = await service.rpc('grn_line_next_used_qty', { p_line_id: l.id })
    if (error) unresolvedUsed.add(l.id)
    else usedByLine.set(l.id, n(data))
  }))

  const out = headers.map(g => {
    const detail = linesByGrn.get(g.id) ?? []
    const isCreated = g.status !== 'Draft' && g.status !== 'Cancelled'
    const destination = g.source_type === 'JO' ? destinationByGrn.get(g.id) ?? 'UNKNOWN' : 'STORES'
    const isRework = g.source_type === 'JO' && Boolean(String(g.rework_reference ?? '').trim())
    const isReplacement = g.source_type === 'JO' && !isRework && Boolean(joById.get(g.source_id)?.replacement_grn_line_item_id)
    const returnKind = isRework ? 'Rework' : isReplacement ? 'Replacement' : 'Original'
    const grnType = g.source_type === 'JO' ? (destination === 'NEXT_PROCESS' ? 'Intermediate JO Return' :
      destination === 'STORES' ? 'Final JO Return' : 'JO Return (routing unresolved)') :
      g.source_type === 'PO' ? 'PO Receipt' : 'Direct Receipt'
    const readinessRows: Ready[] = []
    const push = (label: string, qty: number, uom: string) => {
      if (qty > 0.0001) readinessRows.push({ label, qty: r(qty), uom: uom || 'Nos' })
    }
    if (isCreated) for (const l of detail) {
      const uom = String(l.uom ?? g.uom ?? 'Nos')
      const received = n(l.received_qty)
      const accepted = n(l.accepted_qty)
      const rejected = n(l.rejected_qty)
      const posted = n(l.stock_received_qty)
      const testing = g.source_type === 'PO' && l.qc_required === true &&
        key(typesByCode.get(key(l.item_code))) === 'raw material'
      const heats = heatByLine.get(l.id) ?? []
      if (testing) {
        if (heats.length) {
          for (const h of heats) {
            const huom = String(h.uom ?? uom)
            const qty = n(h.material_qty)
            const inStock = Math.min(qty, Math.max(n(h.stock_received_qty), heatPosted.get(h.id) ?? 0))
            const decision = key(h.qc_status)
            push('Received into Stock', inStock, huom)
            if (decision === 'approved' || decision === 'accepted') push('Ready for Stores', Math.max(0, qty - inStock), huom)
            else if (decision === 'rejected') push('Rejected', Math.max(0, qty - inStock), huom)
            else push('Pending Raw Material Testing', Math.max(0, qty - inStock), huom)
          }
          const heatQty = heats.reduce((total, h) => total + n(h.material_qty), 0)
          push('Pending Raw Material Testing', Math.max(0, received - heatQty), uom)
        } else push('Pending Raw Material Testing', received, uom)
        continue
      }
      push('Pending QC', l.qc_required === true ? Math.max(0, received - accepted - rejected) : 0, uom)
      if (g.source_type === 'JO') {
        push('Rework Pending', Math.max(0, n(l.rework_qty) - n(l.rework_sent_qty)), uom)
        push('Non-reusable', n(l.non_reusable_qty), uom)
      } else push('Rejected', rejected, uom)
      const cleared = l.qc_required === false ? received : l.qc_required === true ? accepted : 0
      if (destination === 'NEXT_PROCESS' && !unresolvedUsed.has(l.id)) {
        const sent = Math.min(cleared, usedByLine.get(l.id) ?? 0)
        push('Sent to Next Process', sent, uom)
        push('Ready for Next Process', Math.max(0, cleared - sent), uom)
      } else if (destination === 'STORES') {
        push('Received into Stock', Math.min(cleared, posted), uom)
        push('Ready for Stores', Math.max(0, cleared - posted), uom)
      }
    }
    // Aggregate only when both the readiness status and UOM match.
    const buckets = new Map<string, Ready>()
    for (const row of readinessRows) {
      const k = `${row.label}\u0000${row.uom}`
      buckets.set(k, { ...row, qty: r((buckets.get(k)?.qty ?? 0) + row.qty) })
    }
    const readiness = STATES.flatMap(label => [...buckets.values()].filter(row => row.label === label))
    const allTypes = [...new Set(detail.map(l => typesByCode.get(key(l.item_code))).filter(Boolean))] as string[]
    return { ...g, receipt_status: g.status === 'Draft' ? 'Draft' : 'Created',
      item_types: allTypes, grn_type: grnType, jo_return: returnKind, readiness,
      source_reference_no: g.source_type === 'JO' ? joById.get(g.source_id)?.jo_number ?? g.source_reference_no : g.source_reference_no }
  })
  const scoped = out.filter(g => {
    if (readiness !== 'All' && !g.readiness.some(x => x.label === readiness && x.qty > 0)) return false
    if (itemType !== 'All' && !g.item_types.includes(itemType)) return false
    if (src === 'JO' && joReturn !== 'All' && g.jo_return !== joReturn) return false
    if (search && ![g.grn_number, g.source_reference_no, g.rework_reference, g.component_name,
      g.component_code, g.supplier_name, ...((linesByGrn.get(g.id) ?? []).flatMap(l => [l.item_code, l.item_name]))]
      .some(v => key(v).includes(search))) return false
    return true
  })
  const counts = { All: scoped.length, Draft: scoped.filter(g => g.status === 'Draft').length,
    Created: scoped.filter(g => g.receipt_status === 'Created').length }
  const matched = scoped.filter(g => status === 'All' || (status === 'Created' ? g.receipt_status === 'Created' : g.status === status))
  const total = matched.length
  const actualPage = Math.min(page, Math.max(1, Math.ceil(total / size)))
  return NextResponse.json({ grns: matched.slice((actualPage - 1) * size, actualPage * size),
    total, page: actualPage, pageSize: size, counts,
    itemTypes: [...new Set(typesByCode.values())].sort(), sourceTypes: [...new Set(headers.map(g => g.source_type))].sort() })
}
