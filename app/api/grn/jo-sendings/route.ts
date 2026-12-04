import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { listEligibleJoSendings, loadJoSending } from '@/lib/grn-jo-receipts'
import { getJoPreviousGrns } from '@/lib/grn-previous'

// GET /api/grn/jo-sendings
//   -> every actual sending that still has quantity due back (original sendings today; rework sendings once recorded)
// GET /api/grn/jo-sendings?sending_id=...&exclude_grn_id=...
//   -> the saved details of one sending and its component line, from the saved sending / Job Order / Work Order operation
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const sendingId = searchParams.get('sending_id')
  const excludeGrnId = searchParams.get('exclude_grn_id')

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  try {
    if (sendingId) {
      const loaded = await loadJoSending(service, sendingId, excludeGrnId)
      if (!loaded) return NextResponse.json({ error: 'The selected sending was not found.' }, { status: 404 })
      const previous_grns = await getJoPreviousGrns(service, sendingId, excludeGrnId)
      return NextResponse.json({
        source: loaded.context,
        items: loaded.items,
        previous_grns,
        error: loaded.context.link_error ?? undefined,
      })
    }
    return NextResponse.json({ sendings: await listEligibleJoSendings(service) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to load sendings' }, { status: 500 })
  }
}
