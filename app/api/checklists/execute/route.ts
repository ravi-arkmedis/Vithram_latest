import { createClient } from "@/lib/supabase/server"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse } from "next/server"

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const {
    order_id,
    department,
    checklist_master_id,
    order_checklist_id,
    is_completed,
    notes,
  } = body

  if (!order_id || !department || !order_checklist_id) {
    return NextResponse.json({ error: "Missing required fields: order_id, department, order_checklist_id" }, { status: 400 })
  }

  // Build the upsert payload using order_checklist_id only (NOT checklist_master_id which has an FK to checklist_items)
  const payload: Record<string, unknown> = {
    order_id,
    department,
    order_checklist_id,
    is_completed: is_completed ?? false,
    completed_by: is_completed ? user.id : null,
    completed_at: is_completed ? new Date().toISOString() : null,
    notes: notes ?? null,
  }

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from("checklist_executions")
      .upsert(payload, { onConflict: "order_id,order_checklist_id" })
      .select()

    if (error) {
      console.error("[v0] Error upserting checklist execution:", error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, data })
  } catch (err) {
    console.error("[v0] Error updating checklist:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
