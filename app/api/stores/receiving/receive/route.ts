import { NextRequest, NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * POST /api/stores/receiving/receive
 * Receives ONE Approved for Use heat into stock. The quantity, UOM, GRN line, Supplier and testing record are never taken
 * from the client: the database function reads them from the saved heat source and rechecks the current Quality decision,
 * the date and any earlier receipt inside one locked transaction.
 * Body: { heat_source_id, stock_receipt_date: 'YYYY-MM-DD' }
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const body = await request.json().catch(() => ({}))
  const heatSourceId = typeof body?.heat_source_id === 'string' ? body.heat_source_id : ''
  const receiptDate = typeof body?.stock_receipt_date === 'string' ? body.stock_receipt_date : ''

  if (!UUID.test(heatSourceId)) {
    return NextResponse.json({ error: 'The heat to receive was not identified. Nothing was added.' }, { status: 400 })
  }
  if (!ISO_DATE.test(receiptDate) || Number.isNaN(new Date(`${receiptDate}T00:00:00Z`).getTime())) {
    return NextResponse.json({ error: 'Enter a valid Stock Receipt Date. Nothing was added.' }, { status: 400 })
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('stores_receive_heat_into_stock', {
    p_heat_source_id: heatSourceId,
    p_stock_receipt_date: receiptDate,
    p_user_id: user.id,
    p_user_name: userName,
    p_destination: 'Stores',
  })

  if (error) {
    if (isMissingObject(error) || /stores_receive_heat_into_stock|could not find the function/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Receive into Stock needs database script 165 to be run first. Nothing was added.', setup_required: true },
        { status: 500 },
      )
    }
    return NextResponse.json({ error: error.message }, { status: 409 })
  }

  if (data?.already_received) {
    return NextResponse.json(
      { error: 'This heat was already received into stock. It was not posted again.', already_received: true, result: data },
      { status: 409 },
    )
  }

  return NextResponse.json({ ok: true, result: data })
}
