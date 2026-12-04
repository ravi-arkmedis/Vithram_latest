import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET() {
  try {
    const { data, error } = await supabase
      .from('customer_input_sheets')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) throw error

    return NextResponse.json({ sheets: data ?? [] })
  } catch (error) {
    console.error('[v0] Error fetching customer input sheets:', error)
    return NextResponse.json({ sheets: [], error: 'Failed to fetch' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()

    const { data, error } = await supabase
      .from('customer_input_sheets')
      .insert([
        {
          customer_name: body.customerName,
          project_no: body.projectNo,
          project_description: body.projectDescription,
          committed_delivery_date: body.committedDeliveryDate || null,
          expected_delivery_date: body.expectedDeliveryDate || null,
          location_of_delivery: body.locationOfDelivery,
          machine_size: body.machineSize,
          colors_required: body.colorsRequired,
          process_sequence: body.processSequence,
          cycle_time: body.cycleTime,
          conveyor_required: body.conveyorRequired || false,
          fixtures_required: body.fixturesRequired || false,
          data_logger_required: body.dataLoggerRequired || false,
          safety_fencing: body.safetyFencing || false,
          door_locks: body.doorLocks || false,
          safety_mats: body.safetyMats || false,
          emergency_scanner: body.emergencyScanner || false,
          noise_requirements: body.noiseRequirements,
          lighting_requirements: body.lightingRequirements,
          remote_control_required: body.remoteControlRequired || false,
          pc_integration_required: body.pcIntegrationRequired || false,
          other_requirements: body.otherRequirements,
          status: 'draft',
        },
      ])
      .select()

    if (error) throw error

    return NextResponse.json({ sheet: data?.[0], success: true })
  } catch (error) {
    console.error('[v0] Error creating customer input sheet:', error)
    return NextResponse.json({ error: 'Failed to create' }, { status: 500 })
  }
}
