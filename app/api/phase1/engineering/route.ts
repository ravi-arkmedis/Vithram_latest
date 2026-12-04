import { createClient } from "@/lib/supabase/server"
import { NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest, { params }: { params: { orderId: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase.from("engineering_ga").select("*").eq("order_id", params.orderId).single()
  if (error?.code === "PGRST116") return NextResponse.json({ engineering: null })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ engineering: data })
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const { orderId, gaDrawingNumber, bomItems, bomFinalized, customerApprovalRequired, approve } = body

  if (approve && bomFinalized) {
    const { data, error } = await supabase
      .from("engineering_ga")
      .upsert({
        order_id: orderId,
        ga_drawing_number: gaDrawingNumber || null,
        bom_items: bomItems || [],
        bom_finalized: true,
        customer_approval_required: customerApprovalRequired ?? false,
        customer_approved: !customerApprovalRequired,
        customer_approval_date: !customerApprovalRequired ? new Date().toISOString() : null,
        status: "approved",
        released_for_planning: true,
        released_at: new Date().toISOString(),
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Update order stage
    await supabase.from("orders").update({ current_stage: "planning" }).eq("id", orderId)

    return NextResponse.json({ engineering: data })
  } else {
    const { data, error } = await supabase
      .from("engineering_ga")
      .upsert({
        order_id: orderId,
        ga_drawing_number: gaDrawingNumber || null,
        bom_items: bomItems || [],
        bom_finalized: bomFinalized ?? false,
        customer_approval_required: customerApprovalRequired ?? false,
        status: "pending",
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ engineering: data })
  }
}
