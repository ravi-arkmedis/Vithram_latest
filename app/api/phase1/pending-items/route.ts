import { createClient } from "@/lib/supabase/server"
import { NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const stage = searchParams.get("stage") // 'sales', 'finance', 'engineering', 'planning'

  if (!stage) return NextResponse.json({ error: "Missing stage parameter" }, { status: 400 })

  // Map stage to table/column - fetch ALL non-approved items
  const stageMap: Record<string, { table: string; statusNotIn?: string[] }> = {
    sales: { table: "sales_checks", statusNotIn: ["approved"] },
    finance: { table: "finance_checks", statusNotIn: ["approved"] },
    engineering: { table: "engineering_ga", statusNotIn: ["released"] },
    planning: { table: "planning_checks", statusNotIn: ["released"] },
  }

  const config = stageMap[stage]
  if (!config) return NextResponse.json({ error: "Invalid stage" }, { status: 400 })

  try {
    // Fetch items for this stage (pending or pending review, excluding approved/released)
    let query = supabase
      .from(config.table)
      .select(`
        id,
        order_id,
        status,
        created_at,
        updated_at
      `)
      .order("created_at", { ascending: false })

    // Filter out approved/released items
    if (config.statusNotIn) {
      for (const status of config.statusNotIn) {
        query = query.neq("status", status)
      }
    }

    const { data: items, error } = await query

    if (error) {
      console.error(`[v0] Error fetching ${config.table}:`, error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    if (!items || items.length === 0) {
      return NextResponse.json({ stage, items: [], count: 0 })
    }

    // Get order details for these items
    const orderIds = [...new Set(items.map(i => i.order_id).filter(Boolean))]
    
    let { data: orders, error: orderError } = await supabase
      .from("orders")
      .select("id, order_number, customer_name, total_order_value, delivery_priority, current_stage")
      .in("id", orderIds)

    if (orderError) {
      console.error("[v0] Error fetching orders:", orderError)
      return NextResponse.json({ error: orderError.message }, { status: 500 })
    }

    // Merge order info with pending items
    const enriched = items.map(item => ({
      ...item,
      order: orders?.find(o => o.id === item.order_id) || null,
    }))

    console.log(`[v0] Fetched ${enriched.length} pending items for stage: ${stage}`)
    return NextResponse.json({ stage, items: enriched, count: enriched.length })
  } catch (err) {
    console.error("[v0] Error fetching pending items:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
