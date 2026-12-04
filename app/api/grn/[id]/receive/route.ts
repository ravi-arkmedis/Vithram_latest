import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { GRN_DESTINATIONS } from '@/lib/grn-stock'
import { joReceiveBlockReason } from '@/lib/grn-jo-progress'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/grn/[id]/receive — add every quantity currently ready on the GRN to inventory.
// The quantity is never taken from the client: the database function works it out from the
// receipt, the QC results and earlier stock receipts, inside one locked transaction.
// `expected` is only what the user saw on screen, used to refuse the action if it changed.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const destination = (GRN_DESTINATIONS as readonly string[]).includes(body?.destination) ? body.destination : 'Stores'
  const expected = Array.isArray(body?.expected)
    ? body.expected
        .filter((e: any) => e && typeof e.line_id === 'string')
        .map((e: any) => ({ line_id: e.line_id, qty: Number(e.qty) || 0 }))
    : null

  const service = getServiceClient()

  const blocked = await joReceiveBlockReason(service, id)
  if (blocked) return NextResponse.json({ error: blocked }, { status: 409 })

  // Fail closed before receiving to Stores if a source-linked GRN cannot identify its exact purchased need.
  const { error: attributionError } = await service.rpc('assert_grn_po_source_attribution', { p_grn_id: id })
  if (attributionError) return NextResponse.json({ error: attributionError.message }, { status: 409 })

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('grn_receive_into_stock', {
    p_grn_id: id,
    p_destination: destination,
    p_expected: expected,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    const missingFn = /grn_receive_into_stock|could not find the function/i.test(error.message)
    return NextResponse.json(
      {
        error: missingFn
          ? 'GRN database update is pending: run scripts/121_grn_qc_and_receive_into_stock.sql in Supabase first.'
          : error.message,
      },
      { status: missingFn ? 500 : 409 },
    )
  }

  return NextResponse.json({ ok: true, added: data })
}
