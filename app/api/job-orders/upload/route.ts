import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/job-orders/upload
// FormData fields: file (File), jobOrderId (string, optional)
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const formData = await request.formData()
  const file      = formData.get('file')      as File   | null
  const joId      = formData.get('jobOrderId') as string | null

  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

  const service = getServiceClient()

  // Uploading is a Draft-only action: a released / held / cancelled JO cannot gain attachments here.
  if (joId) {
    const { data: jo, error: joErr } = await service
      .from('job_orders')
      .select('status')
      .eq('id', joId)
      .maybeSingle()
    if (joErr) return NextResponse.json({ error: joErr.message }, { status: 500 })
    if (!jo) return NextResponse.json({ error: 'Job order not found.' }, { status: 404 })
    if (String(jo.status ?? 'Draft').trim().toLowerCase() !== 'draft') {
      return NextResponse.json(
        { error: 'Attachments can only be added while the Job Order is a Draft.' },
        { status: 409 },
      )
    }
  }

  const timestamp = Date.now()
  const safeName  = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const filePath  = `job-orders/${user.id}/${timestamp}-${safeName}`

  const arrayBuffer = await file.arrayBuffer()
  const { error: uploadError } = await service.storage
    .from('files')
    .upload(filePath, new Uint8Array(arrayBuffer), {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    })

  if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 })

  // Record in job_order_attachments if we have a JO id
  let attachmentId: string | null = null
  if (joId) {
    const { data: inserted, error: insertError } = await service
      .from('job_order_attachments')
      .insert({
        job_order_id: joId,
        file_name:    file.name,
        file_path:    filePath,
        file_size:    file.size,
        mime_type:    file.type || null,
        uploaded_by:  user.id,
      })
      .select('id')
      .single()
    if (insertError || !inserted) {
      // The file must not look saved when it is not attached to the JO: drop the object just uploaded.
      await service.storage.from('files').remove([filePath])
      return NextResponse.json(
        { error: `The file was uploaded but could not be saved against this Job Order: ${insertError?.message ?? 'unknown error'}` },
        { status: 500 },
      )
    }
    attachmentId = inserted.id
  }

  // Signed URLs (valid 1 hour) let the caller open / download an unsaved file before the JO exists
  const { data: signedData } = await service.storage
    .from('files')
    .createSignedUrl(filePath, 3600)
  const { data: downloadData } = await service.storage
    .from('files')
    .createSignedUrl(filePath, 3600, { download: file.name })

  return NextResponse.json({
    attachmentId,
    filePath,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type,
    signedUrl: signedData?.signedUrl ?? null,
    downloadUrl: downloadData?.signedUrl ?? null,
  })
}

// DELETE /api/job-orders/upload — remove an attachment record + storage object
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { attachmentId, filePath } = await request.json()
  const service = getServiceClient()

  if (attachmentId) {
    // A saved attachment is only unlinked from its Job Order (Draft only); the stored file is retained.
    const { data: row } = await service
      .from('job_order_attachments')
      .select('id, job_order_id')
      .eq('id', attachmentId)
      .maybeSingle()
    if (row) {
      const { data: jo } = await service.from('job_orders').select('status').eq('id', row.job_order_id).maybeSingle()
      if (!jo || String(jo.status ?? 'Draft').trim().toLowerCase() !== 'draft') {
        return NextResponse.json(
          { error: 'Attachments can only be removed while the Job Order is a Draft.' },
          { status: 409 },
        )
      }
      await service.from('job_order_attachments').delete().eq('id', attachmentId).eq('job_order_id', row.job_order_id)
    }
    return NextResponse.json({ ok: true })
  }
  if (filePath) {
    await service.storage.from('files').remove([filePath])
  }

  return NextResponse.json({ ok: true })
}
