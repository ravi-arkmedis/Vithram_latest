import { createClient } from "@/lib/supabase/server"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse } from "next/server"

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST: Add comment to a task
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { checklist_execution_id, comment_text } = await request.json()

  if (!checklist_execution_id || !comment_text) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
  }

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from("checklist_task_comments")
      .insert({
        checklist_execution_id,
        user_id: user.id,
        comment_text,
      })
      .select()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Log activity
    const checklistExecution = await service
      .from("checklist_executions")
      .select("order_id")
      .eq("id", checklist_execution_id)
      .single()

    if (checklistExecution.data?.order_id) {
      await service.from("checklist_activity_log").insert({
        order_id: checklistExecution.data.order_id,
        checklist_execution_id,
        user_id: user.id,
        action: "comment_added",
        description: `Comment added: "${comment_text.substring(0, 50)}..."`,
      })
    }

    return NextResponse.json({ success: true, data: data?.[0] })
  } catch (err) {
    console.error("[v0] Error adding comment:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// GET: Fetch comments for a task — uses service role to bypass RLS
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const checklist_execution_id = searchParams.get("execution_id")

  if (!checklist_execution_id) {
    return NextResponse.json({ error: "Missing execution_id" }, { status: 400 })
  }

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from("checklist_task_comments")
      .select("*")
      .eq("checklist_execution_id", checklist_execution_id)
      .order("created_at", { ascending: true })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({ comments: data ?? [] })
  } catch (err) {
    console.error("[v0] Error fetching comments:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
