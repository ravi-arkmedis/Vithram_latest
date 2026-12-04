import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { INVOICE_TABLE_MISSING_MESSAGE, getInvoiceServiceClient, isMissingInvoiceTable } from '@/lib/invoice-server'
import { saveInvoice } from '@/lib/invoice-save'
import { amendInvoice } from '@/lib/invoice-amend'

// GET /api/invoices/[id][?version=N] — one Invoice or draft (read-only).
// With ?version=N, returns that earlier saved version exactly as it was saved.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getInvoiceServiceClient()
  const { data, error } = await service.from('invoices').select('*').eq('id', id).maybeSingle()
  if (error) {
    if (isMissingInvoiceTable(error)) return NextResponse.json({ error: INVOICE_TABLE_MISSING_MESSAGE }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })

  const versionParam = request.nextUrl.searchParams.get('version')
  if (versionParam !== null && versionParam !== '') {
    const version = Number(versionParam)
    if (!Number.isInteger(version) || version < 0) {
      return NextResponse.json({ error: 'Invalid version.' }, { status: 400 })
    }
    if (version === Number(data.amendment_number)) {
      return NextResponse.json({ invoice: data, historic: false, currentAmendmentNumber: data.amendment_number })
    }
    const { data: row, error: versionError } = await service
      .from('invoice_versions')
      .select('snapshot')
      .eq('invoice_id', id)
      .eq('amendment_number', version)
      .maybeSingle()
    if (versionError || !row) return NextResponse.json({ error: 'That Invoice version was not found.' }, { status: 404 })
    return NextResponse.json({
      invoice: row.snapshot,
      historic: true,
      currentAmendmentNumber: data.amendment_number,
    })
  }

  return NextResponse.json({ invoice: data, historic: false, currentAmendmentNumber: data.amendment_number })
}

// PUT /api/invoices/[id] — update a draft, create (issue) the Invoice from it,
// or (action: 'amend') save an amendment to a created Invoice.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const service = getInvoiceServiceClient()
  const result =
    body.action === 'amend'
      ? await amendInvoice(service, user.id, body, id)
      : await saveInvoice(service, user.id, body, id)
  return NextResponse.json(result.body, { status: result.status })
}
