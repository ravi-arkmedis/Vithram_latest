import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { validateGstin, lookupGstinLive } from '@/lib/gstin'

// POST /api/admin/verify-gstin — any authenticated user can check a GSTIN.
// Step 1: offline structure + checksum validation (see lib/gstin.ts) — this
//   catches typos for free, before spending a real lookup credit.
// Step 2: if the structure is valid, verify the GSTIN in real time against
//   the live GST database via the gstinapi.in API.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const gstin = typeof body?.gstin === 'string' ? body.gstin : ''

  const offlineResult = validateGstin(gstin)
  if (!offlineResult.valid) {
    return NextResponse.json(offlineResult)
  }

  const liveResult = await lookupGstinLive(gstin.trim().toUpperCase())

  return NextResponse.json({
    valid: liveResult.ok,
    message: liveResult.message,
    stateCode: offlineResult.stateCode,
    stateName: offlineResult.stateName,
    pan: offlineResult.pan,
    legalName: liveResult.legalName,
    tradeName: liveResult.tradeName,
    gstStatus: liveResult.gstStatus,
    taxpayerType: liveResult.taxpayerType,
    address: liveResult.address,
    registrationDate: liveResult.registrationDate,
  })
}
