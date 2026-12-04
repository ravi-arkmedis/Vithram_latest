import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { orderId, documents } = await request.json()
  if (!orderId || !documents?.length) {
    return NextResponse.json({ error: "Missing orderId or documents" }, { status: 400 })
  }

  const rows = documents.map((d: any) => ({
    order_id: orderId,
    doc_type: d.doc_type,
    file_name: d.file_name,
    file_path: d.file_path,
    file_size: d.file_size,
    mime_type: d.mime_type,
    uploaded_by: user.id,
  }))

  const { error } = await supabase.from("order_documents").insert(rows)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}