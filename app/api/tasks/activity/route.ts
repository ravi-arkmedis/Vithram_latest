import { createClient } from "@/lib/supabase/server"
import { NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const order_id = searchParams.get("order_id")

  if (!order_id) {
    return NextResponse.json({ error: "Missing order_id" }, { status: 400 })
  }

  try {
    const { data, error } = await supabase
      .from("checklist_activity_log")
      .select("*, user:user_id(email, full_name)")
      .eq("order_id", order_id)
      .order("created_at", { ascending: false })
      .limit(50)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({ activities: data })
  } catch (err) {
    console.error("[v0] Error fetching activity log:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
