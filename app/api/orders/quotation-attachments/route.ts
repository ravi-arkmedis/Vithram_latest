import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { PO_ATTACHMENT_BUCKET } from '@/lib/po-attachments'
import { sanitizeAttachments } from '@/lib/sales-quotation-extras'

// POST /api/orders/quotation-attachments  { quotationId }
// Gives the OC its own copy of the selected quotation version's attachments.
// The source files and the quotation record are only read, never changed.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const quotationId = String(body.quotationId ?? '').trim()
  if (!quotationId) return NextResponse.json({ error: 'Missing quotationId' }, { status: 400 })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data: quotation, error } = await service
    .from('sales_quotations')
    .select('attachments')
    .eq('id', quotationId)
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!quotation) return NextResponse.json({ error: 'Quotation not found' }, { status: 404 })

  const sources = sanitizeAttachments(quotation.attachments)
  const files: Array<{ docType: string; fileName: string; filePath: string; fileSize: number; mimeType: string }> = []
  const failed: string[] = []

  for (const [index, source] of sources.entries()) {
    const { data: blob, error: downloadErr } = await service.storage.from(PO_ATTACHMENT_BUCKET).download(source.path)
    if (downloadErr || !blob) {
      failed.push(source.name)
      continue
    }
    const safeName = source.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const filePath = `orders/${user.id}/${Date.now()}-${index}-${safeName}`
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const { error: uploadErr } = await service.storage.from('files').upload(filePath, bytes, {
      contentType: source.type || blob.type || 'application/octet-stream',
      upsert: false,
    })
    if (uploadErr) {
      failed.push(source.name)
      continue
    }
    files.push({
      docType: 'Quotation',
      fileName: source.name,
      filePath,
      fileSize: source.size || bytes.byteLength,
      mimeType: source.type || blob.type || '',
    })
  }

  return NextResponse.json({ files, failed })
}
