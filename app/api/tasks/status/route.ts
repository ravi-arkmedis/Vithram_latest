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

  const { checklist_execution_id, new_status } = await request.json()

  if (!checklist_execution_id || !new_status) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
  }

  try {
    const service = getServiceClient()

    // Get current status
    const { data: currentData } = await service
      .from("checklist_executions")
      .select("status, order_id, order_checklist_id")
      .eq("id", checklist_execution_id)
      .single()

    const oldStatus = currentData?.status

    const isApproved = new_status === "approved"

    // Update status + is_completed on execution row
    const { data, error } = await service
      .from("checklist_executions")
      .update({
        status: new_status,
        is_completed: isApproved,
        completed_by: isApproved ? user.id : null,
        completed_at: isApproved ? new Date().toISOString() : null,
        status_changed_at: new Date().toISOString(),
        status_changed_by: user.id,
      })
      .eq("id", checklist_execution_id)
      .select()

    // Also mirror completion state back to order_checklists if we have the row id
    if (!error && currentData?.order_checklist_id) {
      await service
        .from("order_checklists")
        .update({
          completed: isApproved,
          completed_by: isApproved ? user.id : null,
          completed_at: isApproved ? new Date().toISOString() : null,
        })
        .eq("id", currentData.order_checklist_id)
    }

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Log activity
    if (currentData?.order_id) {
      await service.from("checklist_activity_log").insert({
        order_id: currentData.order_id,
        checklist_execution_id,
        user_id: user.id,
        action: "status_changed",
        old_value: oldStatus,
        new_value: new_status,
        description: `Status changed from ${oldStatus} to ${new_status}`,
      })
    }

    return NextResponse.json({ success: true, data: data?.[0] })
  } catch (err) {
    console.error("[v0] Error updating status:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
