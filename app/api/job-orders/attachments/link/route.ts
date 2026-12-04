import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/job-orders/attachments/link
// Links files that were already uploaded to Storage (during JO creation, before
// the job order id existed) to the now-created job order by inserting the
// missing job_order_attachments rows.
// Body: { jobOrderId: string, attachments: { filePath, fileName, fileSize, mimeType }[] }
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { jobOrderId, attachments } = await request.json()
  if (!jobOrderId || !Array.isArray(attachments) || attachments.length === 0) {
    return NextResponse.json({ error: 'jobOrderId and attachments are required' }, { status: 400 })
  }

  const service = getServiceClient()

  // Linking is a Draft action. A JO that was created and released in the same save (created moments
  // ago) may still receive the files that were uploaded before it existed.
  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .select('status, created_at')
    .eq('id', jobOrderId)
    .maybeSingle()
  if (joErr) return NextResponse.json({ error: joErr.message }, { status: 500 })
  if (!jo) return NextResponse.json({ error: 'Job order not found.' }, { status: 404 })
  const isDraft = String(jo.status ?? 'Draft').trim().toLowerCase() === 'draft'
  const justCreated = jo.created_at ? Date.now() - new Date(jo.created_at).getTime() < 60_000 : false
  if (!isDraft && !justCreated) {
    return NextResponse.json(
      { error: 'Attachments can only be added while the Job Order is a Draft.' },
      { status: 409 },
    )
  }

  // Never link the same stored file twice to the same JO
  const { data: already } = await service
    .from('job_order_attachments')
    .select('id, file_name, file_path, file_size, mime_type')
    .eq('job_order_id', jobOrderId)
  const alreadyPaths = new Set((already ?? []).map((r: any) => r.file_path))

  const rows = attachments
    .filter((a: any) => a?.filePath && a?.fileName && !alreadyPaths.has(a.filePath))
    .map((a: any) => ({
      job_order_id: jobOrderId,
      file_name:    a.fileName,
      file_path:    a.filePath,
      file_size:    a.fileSize ?? null,
      mime_type:    a.mimeType ?? null,
      uploaded_by:  user.id,
    }))

  if (rows.length === 0) return NextResponse.json({ inserted: [] })

  const { data, error } = await service
    .from('job_order_attachments')
    .insert(rows)
    .select('id, file_name, file_path, file_size, mime_type')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ inserted: data ?? [] })
}
