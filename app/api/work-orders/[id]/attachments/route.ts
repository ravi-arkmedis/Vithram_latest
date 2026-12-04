import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import {
  PO_ATTACHMENT_MAX_BYTES,
  PO_ATTACHMENT_MAX_COUNT,
  PO_ATTACHMENT_TYPES,
  attachmentExtension,
  validateAttachmentFile,
  type PoAttachment,
} from '@/lib/po-attachments'
import { WO_ATTACHMENT_BUCKET, recordWoEvent } from '@/lib/work-order-history'

const SETUP_HINT = 'Work order attachments need database script 156_work_order_attachments_history.sql to be run first.'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

type Service = ReturnType<typeof getServiceClient>

async function loadWorkOrder(service: Service, id: string) {
  const { data, error } = await service
    .from('work_orders')
    .select('id, wo_number, status, attachments, created_at, created_by')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    const message = /attachments/i.test(error.message) ? SETUP_HINT : error.message
    return { error: NextResponse.json({ error: message }, { status: /attachments/i.test(error.message) ? 400 : 500 }) }
  }
  if (!data) return { error: NextResponse.json({ error: 'Work order not found' }, { status: 404 }) }
  const list: PoAttachment[] = Array.isArray(data.attachments) ? data.attachments : []
  return {
    wo: data as { id: string; wo_number: string; status: string; created_at: string; created_by: string | null },
    list,
  }
}

// GET /api/work-orders/[id]/attachments
//   (no query)                 -> this work order's saved attachments
//   ?fileId=...&mode=view      -> opens the file inline (PDF / images)
//   ?fileId=...&mode=download  -> downloads the original file
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()
  const loaded = await loadWorkOrder(service, id)
  if ('error' in loaded) return loaded.error

  const fileId = request.nextUrl.searchParams.get('fileId')
  if (!fileId) return NextResponse.json({ attachments: loaded.list })

  // The file is looked up from this work order's own saved references, never from a client-supplied path.
  const file = loaded.list.find(a => a.id === fileId)
  if (!file) return NextResponse.json({ error: 'Attachment not found on this work order.' }, { status: 404 })

  const mode = request.nextUrl.searchParams.get('mode') === 'download' ? 'download' : 'view'
  const { data, error } = await service.storage
    .from(WO_ATTACHMENT_BUCKET)
    .createSignedUrl(file.path, 60, mode === 'download' ? { download: file.name } : undefined)
  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: error?.message ?? 'Could not open the file.' }, { status: 500 })
  }
  return NextResponse.redirect(data.signedUrl)
}

// POST /api/work-orders/[id]/attachments  (Draft work orders only)
//   { action: 'prepare', name, size }   -> signed upload target (nothing is attached yet)
//   { action: 'confirm', fileId, name } -> verifies the stored file, then attaches it to this work order
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const service = getServiceClient()

  const loaded = await loadWorkOrder(service, id)
  if ('error' in loaded) return loaded.error
  const { wo, list } = loaded

  // Files chosen on the creation screen are part of creation: a work order released in the same
  // save may receive them by its creator for a short window right after it is created.
  const isCreationUpload =
    body.initial === true &&
    wo.created_by === user.id &&
    Date.now() - Date.parse(wo.created_at) < 10 * 60 * 1000
  // During an amendment a file may only be uploaded to storage ("prepare"); it becomes part of the
  // work order only when Save Amendment succeeds, so nothing is attached or logged here.
  const isAmendPrepare =
    body.action === 'prepare' && body.amend === true && ['Released', 'On Hold'].includes(wo.status)
  if (wo.status !== 'Draft' && !isCreationUpload && !isAmendPrepare) {
    return NextResponse.json(
      { error: `Files can only be added while the work order is a Draft. This work order is ${wo.status}.` },
      { status: 409 },
    )
  }

  if (body.action === 'prepare') {
    const name = String(body.name ?? '')
    const invalid = validateAttachmentFile(name, Number(body.size))
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })
    if (list.length >= PO_ATTACHMENT_MAX_COUNT) {
      return NextResponse.json({ error: `A work order can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.` }, { status: 400 })
    }
    const fileId = crypto.randomUUID()
    const path = `${id}/${fileId}.${attachmentExtension(name)}`
    const { data, error } = await service.storage.from(WO_ATTACHMENT_BUCKET).createSignedUploadUrl(path)
    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? `Could not start the upload. ${SETUP_HINT}` }, { status: 500 })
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
    if (list.length >= PO_ATTACHMENT_MAX_COUNT) {
      return NextResponse.json({ error: `A work order can have at most ${PO_ATTACHMENT_MAX_COUNT} attachments.` }, { status: 400 })
    }

    const path = `${id}/${fileId}.${ext}`
    const { data: found, error: listErr } = await service.storage
      .from(WO_ATTACHMENT_BUCKET)
      .list(id, { search: fileId, limit: 5 })
    const stored = found?.find(o => o.name === `${fileId}.${ext}`)
    if (listErr || !stored) {
      return NextResponse.json({ error: 'The file was not saved. Please try uploading again.' }, { status: 400 })
    }
    const size = Number((stored.metadata as { size?: number } | null)?.size ?? 0)
    if (!size || size > PO_ATTACHMENT_MAX_BYTES) {
      await service.storage.from(WO_ATTACHMENT_BUCKET).remove([path])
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
    const next = [...list, attachment]
    const { error: saveErr } = await service
      .from('work_orders')
      .update({ attachments: next, updated_by: user.id })
      .eq('id', id)
      .eq('status', wo.status)
    if (saveErr) {
      await service.storage.from(WO_ATTACHMENT_BUCKET).remove([path])
      return NextResponse.json({ error: saveErr.message }, { status: 500 })
    }

    await recordWoEvent(service, {
      woId: id,
      userId: user.id,
      action: wo.status === 'Draft' ? 'Draft Updated' : 'Attachment Added',
      details: `Attachment added: ${name}`,
    })
    return NextResponse.json({ attachment, attachments: next })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
