import { createClient } from "@/lib/supabase/server"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const formData = await request.formData()
  const file = formData.get("file") as File
  const checklist_execution_id = formData.get("execution_id") as string

  if (!file || !checklist_execution_id) {
    return NextResponse.json({ error: "Missing file or execution_id" }, { status: 400 })
  }

  try {
    // Upload to storage
    const filename = `${Date.now()}-${file.name}`
    const storagePath = `tasks/${checklist_execution_id}/${filename}`
    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(storagePath, file)

    if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 })

    // Generate a signed URL (1 year expiry) since the bucket is private
    const { data: signedData, error: signedError } = await supabase.storage
      .from("documents")
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365)

    const documentUrl = signedData?.signedUrl ?? storagePath

    // Save record — store the storage path so we can regenerate signed URLs later
    const { data, error } = await supabase
      .from("checklist_task_documents")
      .insert({
        checklist_execution_id,
        document_name: file.name,
        document_url: documentUrl,
        storage_path: storagePath,
        document_type: file.type.split("/")[1] || "unknown",
        uploaded_by: user.id,
      })
      .select()

    if (error) {
      // If storage_path column doesn't exist yet, fallback gracefully
      const { data: data2, error: error2 } = await supabase
        .from("checklist_task_documents")
        .insert({
          checklist_execution_id,
          document_name: file.name,
          document_url: documentUrl,
          document_type: file.type.split("/")[1] || "unknown",
          uploaded_by: user.id,
        })
        .select()
      if (error2) return NextResponse.json({ error: error2.message }, { status: 500 })
      return NextResponse.json({ success: true, data: data2?.[0] })
    }

    // Log activity
    const checklistExecution = await supabase
      .from("checklist_executions")
      .select("order_id")
      .eq("id", checklist_execution_id)
      .single()

    if (checklistExecution.data?.order_id) {
      await supabase.from("checklist_activity_log").insert({
        order_id: checklistExecution.data.order_id,
        checklist_execution_id,
        user_id: user.id,
        action: "document_attached",
        description: `Document uploaded: ${file.name}`,
      })
    }

    return NextResponse.json({ success: true, data: data?.[0] })
  } catch (err) {
    console.error("[tasks/documents POST] Error:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const checklist_execution_id = searchParams.get("execution_id")

  if (!checklist_execution_id) {
    return NextResponse.json({ error: "Missing execution_id" }, { status: 400 })
  }

  try {
    // Use service role to bypass RLS — read-only fetch
    const service = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    )

    const { data, error } = await service
      .from("checklist_task_documents")
      .select("*")
      .eq("checklist_execution_id", checklist_execution_id)
      .order("created_at", { ascending: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Refresh signed URLs for documents that have a storage_path
    const documents = await Promise.all(
      (data ?? []).map(async (doc: any) => {
        const path = doc.storage_path || (doc.document_url?.includes('/tasks/') ? doc.document_url.split('/tasks/').pop() ? `tasks/${doc.document_url.split('/tasks/').pop()?.split('?')[0]}` : null : null)
        if (path) {
          const { data: sd } = await service.storage.from("documents").createSignedUrl(path, 60 * 60 * 24)
          if (sd?.signedUrl) return { ...doc, document_url: sd.signedUrl }
        }
        return doc
      })
    )

    return NextResponse.json({ documents })
  } catch (err) {
    console.error("[tasks/documents GET] Error:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const document_id = searchParams.get("id")

  if (!document_id) {
    return NextResponse.json({ error: "Missing document id" }, { status: 400 })
  }

  try {
    // Fetch the document record first to get the storage path
    const { data: doc, error: fetchError } = await supabase
      .from("checklist_task_documents")
      .select("*")
      .eq("id", document_id)
      .single()

    if (fetchError || !doc) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 })
    }

    // Try to remove from storage
    const storagePath = doc.storage_path || (() => {
      try {
        const url = new URL(doc.document_url)
        const parts = url.pathname.split('/documents/')
        return parts[1]?.split('?')[0] ?? null
      } catch { return null }
    })()

    if (storagePath) {
      await supabase.storage.from("documents").remove([storagePath])
    }

    // Delete DB record
    const { error: deleteError } = await supabase
      .from("checklist_task_documents")
      .delete()
      .eq("id", document_id)

    if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 })

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("[tasks/documents DELETE] Error:", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
