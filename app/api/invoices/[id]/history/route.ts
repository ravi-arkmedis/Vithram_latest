import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { describeInvoiceDbError, getInvoiceServiceClient, isMissingV2Table } from '@/lib/invoice-server'

// GET /api/invoices/[id]/history — every saved version of one Invoice (read-only).
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getInvoiceServiceClient()
  const { data: current, error } = await service
    .from('invoices')
    .select('id, invoice_number, status, amendment_number, invoice_date, grand_total, updated_at, amended_at')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    const d = describeInvoiceDbError(error)
    return NextResponse.json({ error: d.message }, { status: d.status })
  }
  if (!current) return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })

  const { data: rows, error: versionError } = await service
    .from('invoice_versions')
    .select('amendment_number, created_at, snapshot')
    .eq('invoice_id', id)
    .order('amendment_number', { ascending: false })
  if (versionError && !isMissingV2Table(versionError)) {
    const d = describeInvoiceDbError(versionError)
    return NextResponse.json({ error: d.message }, { status: d.status })
  }

  const versions = [
    {
      amendment_number: current.amendment_number,
      invoice_date: current.invoice_date,
      grand_total: current.grand_total,
      saved_at: current.amended_at ?? current.updated_at,
      is_current: true,
    },
    ...(rows ?? []).map((r: any) => ({
      amendment_number: r.amendment_number,
      invoice_date: r.snapshot?.invoice_date ?? null,
      grand_total: r.snapshot?.grand_total ?? null,
      saved_at: r.snapshot?.amended_at ?? r.snapshot?.updated_at ?? r.created_at,
      is_current: false,
    })),
  ]

  return NextResponse.json({
    invoice: { id: current.id, invoice_number: current.invoice_number, status: current.status },
    versions,
  })
}
