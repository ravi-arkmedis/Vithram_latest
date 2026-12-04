import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { DIRECT_MANUAL_SOURCE } from '@/lib/work-order-header'
import { prepareWoInstruction } from '@/lib/work-order-instruction'
import { MATERIAL_SETUP_HINT, normalizeSavedRows, summarizeMaterialRows } from '@/lib/work-order-materials'
import {
  WO_SETUP_HINT,
  deriveWoCapabilities,
  diffWoFields,
  evaluateWoLocks,
} from '@/lib/work-order-lifecycle'
import { WO_ATTACHMENT_BUCKET } from '@/lib/work-order-history'
import {
  PO_ATTACHMENT_MAX_BYTES,
  PO_ATTACHMENT_MAX_COUNT,
  PO_ATTACHMENT_TYPES,
  attachmentExtension,
  type PoAttachment,
} from '@/lib/po-attachments'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/work-orders/[id]/amend — Save Amendment on a Released / On Hold work order.
// The server re-checks the amendment boundary, validates with Release-level rules, then calls
// one database function that snapshots the current version, applies the change, bumps the
// amendment number and writes the History event in a single transaction.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const service = getServiceClient()

  const reason = String(body.reason ?? '').trim()
  if (!reason) return NextResponse.json({ error: 'Reason for Amendment is required.' }, { status: 400 })

  const { data: wo, error: loadErr } = await service.from('work_orders').select('*').eq('id', id).maybeSingle()
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 })
  if (!wo) return NextResponse.json({ error: 'Work order not found.' }, { status: 404 })

  const locks = await evaluateWoLocks(service, wo)
  const caps = deriveWoCapabilities(wo, locks)
  if (!caps.canAmend) {
    return NextResponse.json({ error: caps.amendBlockedReason ?? 'This work order can no longer be amended.' }, { status: 409 })
  }

  // Fields that belong to the linked order or source stay as saved.
  const lockedBody = {
    ...body,
    customer_order_no: wo.order_id ? wo.customer_order_no : body.customer_order_no,
    customer_name: wo.source_type === DIRECT_MANUAL_SOURCE ? body.customer_name : wo.customer_name,
  }

  const prepared = await prepareWoInstruction(service, lockedBody, { requestedStatus: 'Released', existing: wo })
  if ('error' in prepared) return NextResponse.json({ error: prepared.error }, { status: prepared.status })

  // The material plan can only be amended once script 160 has added the column and updated
  // amend_work_order; otherwise the change would be silently dropped.
  if (Array.isArray(prepared.values.raw_materials) && prepared.values.raw_materials.length > 0 && !('raw_materials' in wo)) {
    return NextResponse.json({ error: MATERIAL_SETUP_HINT }, { status: 400 })
  }

  // Attachments: remove by id, add only files that really exist in storage.
  const current: PoAttachment[] = Array.isArray(wo.attachments) ? wo.attachments : []
  const removeIds = new Set<string>(Array.isArray(body.removed_file_ids) ? body.removed_file_ids.map(String) : [])
  const removed = current.filter(a => removeIds.has(a.id))
  const kept = current.filter(a => !removeIds.has(a.id))
  const added: PoAttachment[] = []
  const addedPaths: string[] = []
  for (const f of Array.isArray(body.added_files) ? body.added_files : []) {
    const fileId = String(f?.id ?? '')
    const name = String(f?.name ?? '')
    const ext = attachmentExtension(name)
    if (!/^[0-9a-f-]{36}$/i.test(fileId) || !PO_ATTACHMENT_TYPES[ext]) {
      return NextResponse.json({ error: 'Invalid upload.' }, { status: 400 })
    }
    const { data: found } = await service.storage.from(WO_ATTACHMENT_BUCKET).list(id, { search: fileId, limit: 5 })
    const stored = found?.find(o => o.name === `${fileId}.${ext}`)
    const size = Number((stored?.metadata as { size?: number } | null)?.size ?? 0)
    if (!stored || !size || size > PO_ATTACHMENT_MAX_BYTES) {
      return NextResponse.json({ error: `"${name}" was not saved correctly. Please upload it again.` }, { status: 400 })
    }
    addedPaths.push(`${id}/${fileId}.${ext}`)
    added.push({ id: fileId, name, size, type: PO_ATTACHMENT_TYPES[ext], path: `${id}/${fileId}.${ext}`, uploaded_at: new Date().toISOString() })
  }
  const nextAttachments = [...kept, ...added]
  if (nextAttachments.length > PO_ATTACHMENT_MAX_COUNT) {
    return NextResponse.json({ error: `A work order can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.` }, { status: 400 })
  }

  const changes: Array<{ field: string; previous: unknown; new: unknown }> = diffWoFields(wo, prepared.values)
  if (Array.isArray(prepared.values.raw_materials)) {
    const before = summarizeMaterialRows(normalizeSavedRows(wo.raw_materials))
    const after = summarizeMaterialRows(prepared.values.raw_materials)
    if (before !== after) changes.push({ field: 'Raw Materials', previous: before, new: after })
  }
  if (added.length || removed.length) {
    changes.push({
      field: 'Attachments',
      previous: removed.length ? `Removed: ${removed.map(a => a.name).join(', ')}` : '—',
      new: added.length ? `Added: ${added.map(a => a.name).join(', ')}` : '—',
    })
  }
  if (changes.length === 0) {
    return NextResponse.json({ error: 'No changes to save. Edit at least one field before saving an amendment.' }, { status: 400 })
  }

  const { data: profile } = await service.from('profiles').select('name, email').eq('id', user.id).maybeSingle()
  const { data: newNo, error: rpcErr } = await service.rpc('amend_work_order', {
    p_wo_id: id,
    p_expected_amendment: Number(wo.amendment_no ?? 0),
    p_patch: { ...prepared.values, attachments: nextAttachments },
    p_reason: reason,
    p_user_id: user.id,
    p_user_name: profile?.name || profile?.email || null,
    p_changes: changes,
    p_details: `Amendment ${Number(wo.amendment_no ?? 0) + 1} saved: ${changes.map(c => c.field).join(', ')}.`,
  })

  if (rpcErr) {
    if (addedPaths.length) await service.storage.from(WO_ATTACHMENT_BUCKET).remove(addedPaths)
    const msg = String(rpcErr.message ?? '')
    if (/AMEND_CONFLICT/.test(msg)) {
      return NextResponse.json({ error: 'This work order was changed by someone else. Reload and try again.' }, { status: 409 })
    }
    if (rpcErr.code === 'PGRST202' || rpcErr.code === '42883' || /amend_work_order|amendment_no|work_order_versions/i.test(msg)) {
      return NextResponse.json({ error: WO_SETUP_HINT }, { status: 400 })
    }
    return NextResponse.json({ error: msg || 'Could not save the amendment.' }, { status: 500 })
  }

  const { data: updated } = await service.from('work_orders').select('*').eq('id', id).maybeSingle()
  return NextResponse.json({ workOrder: updated, amendment_no: newNo, changes })
}
