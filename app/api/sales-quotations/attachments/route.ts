import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { getPoServiceClient } from '@/lib/purchase-orders'
import {
  PO_ATTACHMENT_BUCKET,
  attachmentExtension,
  validateAttachmentFile,
} from '@/lib/po-attachments'
import { SQ_ATTACHMENT_PREFIX } from '@/lib/sales-quotation-extras'

// GET /api/sales-quotations/attachments?path=sq/...&name=... — download one attached file
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const path = request.nextUrl.searchParams.get('path') ?? ''
  const name = request.nextUrl.searchParams.get('name') ?? ''
  if (!path.startsWith(SQ_ATTACHMENT_PREFIX) || path.includes('..')) {
    return NextResponse.json({ error: 'Invalid file.' }, { status: 400 })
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

// POST /api/sales-quotations/attachments  { action: 'prepare', name, size }
// Returns a signed upload target. The file only becomes part of a quotation
// when that quotation (or amendment) is saved with it in its attachment list.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  if (body.action !== 'prepare') {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }

  const name = String(body.name ?? '')
  const invalid = validateAttachmentFile(name, Number(body.size))
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

  const fileId = crypto.randomUUID()
  const path = `${SQ_ATTACHMENT_PREFIX}${fileId}.${attachmentExtension(name)}`
  const service = getPoServiceClient()
  const { data, error } = await service.storage.from(PO_ATTACHMENT_BUCKET).createSignedUploadUrl(path)
  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? 'Could not start the upload. Ensure script 113 has been run.' },
      { status: 500 },
    )
  }
  return NextResponse.json({ fileId, path, token: data.token })
}
