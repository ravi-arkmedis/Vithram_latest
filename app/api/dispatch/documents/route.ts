import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/dispatch/documents — attach a document record
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.dispatch_order_id) return NextResponse.json({ error: 'dispatch_order_id required' }, { status: 400 })
  if (!body.document_name)     return NextResponse.json({ error: 'document_name required' }, { status: 400 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('dispatch_documents')
    .insert({
      dispatch_order_id: body.dispatch_order_id,
      document_name:     body.document_name,
      document_type:     body.document_type  ?? null,
      file_size_kb:      body.file_size_kb   ?? null,
      file_url:          body.file_url       ?? null,
      uploaded_by:       body.uploaded_by    ?? user.email ?? user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ document: data }, { status: 201 })
}

// PATCH /api/dispatch/documents — update a document record
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('dispatch_documents')
    .update(fields)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ document: data })
}

// DELETE /api/dispatch/documents?id=... — remove a document record
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service.from('dispatch_documents').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
