import { createClient } from "@/lib/supabase/server"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse } from "next/server"

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const department = searchParams.get("department")
  const orderId = searchParams.get("order_id")

  if (!department) {
    return NextResponse.json({ error: "Missing department parameter" }, { status: 400 })
  }

  try {
    // Query order_checklists filtered by department (case-insensitive match)
    // If order_id is provided, further filter by that order
    // Departments are stored using their underscore slug (e.g. "incoming_qc", "work_order"),
    // so match against the slug directly instead of replacing underscores with spaces.
    const slug = department.toLowerCase()
    let query = supabase
      .from("order_checklists")
      .select(`
        id,
        order_id,
        department,
        completed,
        completed_at,
        completed_by,
        notes,
        checklist_item_id,
        checklist_items (
          id,
          item,
          mandatory,
          sequence
        )
      `)
      .ilike("department", slug)
      .order("checklist_item_id", { ascending: true })

    if (orderId) {
      query = query.eq("order_id", orderId)
    }

    const { data, error } = await query

    if (error) {
      console.error("[v0] Error fetching order_checklists:", error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    // Look up display names for everyone who completed a checklist item, so
    // the UI can show "Completed by <name>" instead of just a raw user id.
    // Uses the service client because a regular user's RLS on `profiles`
    // only lets them read their own row (or all rows if they're an owner),
    // which isn't enough to resolve names for other users' completions.
    const completedByIds = Array.from(
      new Set((data || []).map((row: any) => row.completed_by).filter(Boolean)),
    ) as string[]

    let namesById: Record<string, string> = {}
    if (completedByIds.length > 0) {
      const service = getServiceClient()
      const { data: profiles } = await service
        .from("profiles")
        .select("id, name")
        .in("id", completedByIds)
      namesById = Object.fromEntries((profiles || []).map((p: any) => [p.id, p.name]))
    }

    const items = (data || []).map((row: any) => {
      const ci = row.checklist_items
      return {
        id: row.id,                                        // order_checklists.id (used as execution key)
        checklist_item: ci?.item || "Unnamed item",
        description: row.notes || "",
        is_mandatory: ci?.mandatory ?? false,
        sequence: ci?.sequence ?? 0,
        completed: row.completed ?? false,
        completed_at: row.completed_at ?? null,
        completed_by: row.completed_by ?? null,
        completed_by_name: row.completed_by ? (namesById[row.completed_by] ?? null) : null,
        status: row.completed ? "approved" : "pending",
        priority: ci?.mandatory ? "high" : "normal",
      }
    })

    return NextResponse.json({
      department,
      items,
      completed_count: items.filter((i: any) => i.completed).length,
      total_count: items.length,
      mandatory_count: items.filter((i: any) => i.is_mandatory).length,
    })
  } catch (err) {
    console.error("[v0] Error fetching checklists:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
