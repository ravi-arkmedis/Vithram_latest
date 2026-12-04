import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/job-orders/attachments/[attachmentId]            — open the saved file (View)
// GET /api/job-orders/attachments/[attachmentId]?download=1 — retrieve the saved file (Download)
// Streams the stored file's real contents. Works for Draft and released Job Orders alike.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ attachmentId: string }> },
) {
  const { attachmentId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data: row, error: rowErr } = await service
    .from('job_order_attachments')
    .select('id, file_name, file_path, mime_type')
    .eq('id', attachmentId)
    .maybeSingle()
  if (rowErr) return NextResponse.json({ error: rowErr.message }, { status: 500 })
  if (!row) return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 })

  const { data: blob, error: dlErr } = await service.storage.from('files').download(row.file_path)
  if (dlErr || !blob) {
    return NextResponse.json(
      { error: 'The stored file could not be retrieved. It may be missing from storage.' },
      { status: 404 },
    )
  }

  const asDownload = request.nextUrl.searchParams.get('download') === '1'
  const asciiName = String(row.file_name).replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')
  const disposition = `${asDownload ? 'attachment' : 'inline'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(row.file_name)}`

  return new NextResponse(await blob.arrayBuffer(), {
    status: 200,
    headers: {
      'Content-Type': row.mime_type || blob.type || 'application/octet-stream',
      'Content-Disposition': disposition,
      'Cache-Control': 'private, no-store',
    },
  })
}

// DELETE /api/job-orders/attachments/[attachmentId]
// Removes this file from this Job Order's attachment list only. The stored file itself is retained.
// Only a Draft Job Order can have an attachment removed.
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ attachmentId: string }> },
) {
  const { attachmentId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data: row, error: rowErr } = await service
    .from('job_order_attachments')
    .select('id, job_order_id')
    .eq('id', attachmentId)
    .maybeSingle()
  if (rowErr) return NextResponse.json({ error: rowErr.message }, { status: 500 })
  if (!row) return NextResponse.json({ ok: true, alreadyRemoved: true })

  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .select('status')
    .eq('id', row.job_order_id)
    .maybeSingle()
  if (joErr) return NextResponse.json({ error: joErr.message }, { status: 500 })
  if (!jo || String(jo.status ?? 'Draft').trim().toLowerCase() !== 'draft') {
    return NextResponse.json(
      { error: 'Attachments can only be removed while the Job Order is a Draft.' },
      { status: 409 },
    )
  }

  const { error: delErr } = await service
    .from('job_order_attachments')
    .delete()
    .eq('id', attachmentId)
    .eq('job_order_id', row.job_order_id)
  if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
