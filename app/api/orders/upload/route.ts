import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/orders/upload
// Accepts multipart/form-data with fields: file (File), docType (string), orderId (string, optional)
// Returns: { filePath, fileName, fileSize, mimeType }
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const formData = await request.formData()
  const file = formData.get('file') as File | null
  const docType = formData.get('docType') as string | null
  const orderId = formData.get('orderId') as string | null

  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

  const service = getServiceClient()

  // Build a unique path: orders/{userId}/{timestamp}-{originalName}
  const timestamp = Date.now()
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const filePath = `orders/${user.id}/${timestamp}-${safeName}`

  const arrayBuffer = await file.arrayBuffer()
  const buffer = new Uint8Array(arrayBuffer)

  const { error: uploadError } = await service.storage
    .from('files')
    .upload(filePath, buffer, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    })

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 })
  }

  // If we already have an orderId, record metadata in order_documents
  if (orderId && docType) {
    await service.from('order_documents').insert({
      order_id: orderId,
      doc_type: docType,
      file_name: file.name,
      file_path: filePath,
      file_size: file.size,
      mime_type: file.type || null,
      uploaded_by: user.id,
    })
  }

  return NextResponse.json({
    filePath,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type,
  })
}
