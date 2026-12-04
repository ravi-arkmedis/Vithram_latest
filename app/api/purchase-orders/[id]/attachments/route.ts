import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { AMENDABLE_STATUSES, getPoServiceClient } from '@/lib/purchase-orders'
import {
  PO_ATTACHMENT_BUCKET,
  PO_ATTACHMENT_MAX_BYTES,
  PO_ATTACHMENT_MAX_COUNT,
  PO_ATTACHMENT_TYPES,
  attachmentExtension,
  validateAttachmentFile,
  type PoAttachment,
} from '@/lib/po-attachments'

type Service = ReturnType<typeof getPoServiceClient>

type Target =
  | { kind: 'po'; list: PoAttachment[] }
  | { kind: 'amendment'; draftId: string; content: Record<string, any>; list: PoAttachment[] }

// Attachments can only change on a Draft PO or on its open amendment draft.
async function resolveEditableTarget(
  service: Service,
  id: string,
): Promise<{ target: Target } | { error: NextResponse }> {
  const { data: po, error } = await service
    .from('purchase_orders')
    .select('id, status, attachments')
    .eq('id', id)
    .maybeSingle()
  if (error) return { error: NextResponse.json({ error: error.message }, { status: 500 }) }
  if (!po) return { error: NextResponse.json({ error: 'Purchase order not found' }, { status: 404 }) }

  if (po.status === 'Draft') {
    return { target: { kind: 'po', list: Array.isArray(po.attachments) ? po.attachments : [] } }
  }

  if (AMENDABLE_STATUSES.includes(po.status)) {
    const { data: draft } = await service
      .from('purchase_order_amendments')
      .select('id, content')
      .eq('po_id', id)
      .eq('status', 'Draft')
      .maybeSingle()
    if (draft) {
      const content = (draft.content ?? {}) as Record<string, any>
      return {
        target: {
          kind: 'amendment',
          draftId: draft.id,
          content,
          list: Array.isArray(content.attachments) ? content.attachments : [],
        },
      }
    }
    return {
      error: NextResponse.json(
        { error: 'Attachments on a released purchase order can only be changed through an amendment.' },
        { status: 409 },
      ),
    }
  }

  return {
    error: NextResponse.json(
      { error: `Attachments cannot be changed on a ${po.status} purchase order.` },
      { status: 409 },
    ),
  }
}

async function saveList(service: Service, id: string, target: Target, list: PoAttachment[], userId: string) {
  if (target.kind === 'po') {
    const { error } = await service
      .from('purchase_orders')
      .update({ attachments: list })
      .eq('id', id)
      .eq('status', 'Draft')
    return error
  }
  const { error } = await service
    .from('purchase_order_amendments')
    .update({ content: { ...target.content, attachments: list }, updated_by: userId })
    .eq('id', target.draftId)
    .eq('status', 'Draft')
  return error
}

// GET /api/purchase-orders/[id]/attachments?path=...&name=... — download one attached file
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const path = request.nextUrl.searchParams.get('path') ?? ''
  const name = request.nextUrl.searchParams.get('name') ?? ''
  if (!path.startsWith(`${id}/`) || path.includes('..')) {
    return NextResponse.json({ error: 'File does not belong to this purchase order.' }, { status: 400 })
  }

  const service = getPoServiceClient()
  const { data, error } = await service.storage
    .from(PO_ATTACHMENT_BUCKET)
    .createSignedUrl(path, 60, { download: name || true })
  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: error?.message ?? 'Could not prepare the download.' }, { status: 500 })
  }
  return NextResponse.redirect(data.signedUrl)
}

// POST /api/purchase-orders/[id]/attachments
//   { action: 'prepare', name, size }  -> signed upload target (nothing is attached yet)
//   { action: 'confirm', fileId, name } -> verifies the stored file and attaches it
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const service = getPoServiceClient()

  const resolved = await resolveEditableTarget(service, id)
  if ('error' in resolved) return resolved.error
  const { target } = resolved

  if (body.action === 'prepare') {
    const name = String(body.name ?? '')
    const invalid = validateAttachmentFile(name, Number(body.size))
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })
    if (target.list.length >= PO_ATTACHMENT_MAX_COUNT) {
      return NextResponse.json(
        { error: `A purchase order can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.` },
        { status: 400 },
      )
    }
    const fileId = crypto.randomUUID()
    const path = `${id}/${fileId}.${attachmentExtension(name)}`
    const { data, error } = await service.storage.from(PO_ATTACHMENT_BUCKET).createSignedUploadUrl(path)
    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? 'Could not start the upload. Ensure script 113 has been run.' },
        { status: 500 },
      )
    }
    return NextResponse.json({ fileId, path, token: data.token })
  }

  if (body.action === 'confirm') {
    const fileId = String(body.fileId ?? '')
    const name = String(body.name ?? '')
    const ext = attachmentExtension(name)
    if (!/^[0-9a-f-]{36}$/i.test(fileId) || !PO_ATTACHMENT_TYPES[ext]) {
      return NextResponse.json({ error: 'Invalid upload.' }, { status: 400 })
    }
    if (target.list.length >= PO_ATTACHMENT_MAX_COUNT) {
      return NextResponse.json(
        { error: `A purchase order can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.` },
        { status: 400 },
      )
    }

    const path = `${id}/${fileId}.${ext}`
    const { data: found, error: listErr } = await service.storage
      .from(PO_ATTACHMENT_BUCKET)
      .list(id, { search: fileId, limit: 5 })
    const stored = found?.find(o => o.name === `${fileId}.${ext}`)
    if (listErr || !stored) {
      return NextResponse.json({ error: 'The file was not saved. Please try uploading again.' }, { status: 400 })
    }
    const size = Number((stored.metadata as { size?: number } | null)?.size ?? 0)
    if (!size || size > PO_ATTACHMENT_MAX_BYTES) {
      await service.storage.from(PO_ATTACHMENT_BUCKET).remove([path])
      return NextResponse.json({ error: `"${name}" is empty or larger than 20 MB.` }, { status: 400 })
    }

    const attachment: PoAttachment = {
      id: fileId,
      name,
      size,
      type: PO_ATTACHMENT_TYPES[ext],
      path,
      uploaded_at: new Date().toISOString(),
    }
    const list = [...target.list, attachment]
    const saveErr = await saveList(service, id, target, list, user.id)
    if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 500 })
    return NextResponse.json({ attachment, attachments: list })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}

// DELETE /api/purchase-orders/[id]/attachments?fileId=... — remove from this Draft / amendment draft only
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const fileId = request.nextUrl.searchParams.get('fileId') ?? ''
  const service = getPoServiceClient()

  const resolved = await resolveEditableTarget(service, id)
  if ('error' in resolved) return resolved.error
  const { target } = resolved

  const existing = target.list.find(a => a.id === fileId)
  if (!existing) return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 })

  const list = target.list.filter(a => a.id !== fileId)
  const saveErr = await saveList(service, id, target, list, user.id)
  if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 500 })

  // Only a never-released Draft owns its files outright; an amendment draft's file may also exist in earlier versions.
  if (target.kind === 'po') {
    await service.storage.from(PO_ATTACHMENT_BUCKET).remove([existing.path])
  }
  return NextResponse.json({ attachments: list })
}
