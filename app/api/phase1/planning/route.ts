import { createClient } from "@/lib/supabase/server"
import { NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest, { params }: { params: { orderId: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase.from("planning_checks").select("*").eq("order_id", params.orderId).single()
  if (error?.code === "PGRST116") return NextResponse.json({ planning: null })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ planning: data })
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const { orderId, plannedStartDate, plannedEndDate, allMaterialsAvailable, shortageList, approve } = body

  if (approve && allMaterialsAvailable) {
    // Generate work order request
    const year = new Date().getFullYear()
    const rand = String(Math.floor(Math.random() * 9000) + 1000)
    const worNo = `WOR-${year}-${rand}`

    const { data, error } = await supabase
      .from("planning_checks")
      .upsert({
        order_id: orderId,
        all_materials_available: true,
        planned_start_date: plannedStartDate || null,
        planned_end_date: plannedEndDate || null,
        estimated_production_days: plannedEndDate && plannedStartDate ? Math.ceil((new Date(plannedEndDate).getTime() - new Date(plannedStartDate).getTime()) / (1000 * 60 * 60 * 24)) : null,
        work_order_request_created: true,
        work_order_request_no: worNo,
        requested_at: new Date().toISOString(),
        status: "plan_created",
        released_for_production: true,
        released_at: new Date().toISOString(),
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Update order stage
    await supabase.from("orders").update({ current_stage: "production" }).eq("id", orderId)

    return NextResponse.json({ planning: data, workOrderNo: worNo })
  } else if (shortageList && shortageList.length > 0) {
    // Record shortages
    const shortageRows = shortageList.map((s: any) => ({ order_id: orderId, ...s }))
    await supabase.from("material_shortages").insert(shortageRows)

    const { data, error } = await supabase
      .from("planning_checks")
      .upsert({
        order_id: orderId,
        all_materials_available: false,
        planned_start_date: plannedStartDate || null,
        planned_end_date: plannedEndDate || null,
        status: "shortage_identified",
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ planning: data, shortageIdentified: true })
  } else {
    const { data, error } = await supabase
      .from("planning_checks")
      .upsert({
        order_id: orderId,
        all_materials_available: allMaterialsAvailable ?? false,
        planned_start_date: plannedStartDate || null,
        planned_end_date: plannedEndDate || null,
        status: "pending",
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ planning: data })
  }
}
