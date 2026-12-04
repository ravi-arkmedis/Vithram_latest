import { createClient } from "@/lib/supabase/server"
import { NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest, { params }: { params: { orderId: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase
    .from("sales_checks")
    .select("*")
    .eq("order_id", params.orderId)
    .single()

  if (error && error.code !== "PGRST116") return NextResponse.json({ error: error.message }, { status: 500 })
  if (error?.code === "PGRST116") return NextResponse.json({ salesCheck: null })

  return NextResponse.json({ salesCheck: data })
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const { orderId, poQuoteVerified, deliveryAddressConfirmed, transportVerified, commercialTermsOk, approve, rejectReason } = body

  if (approve) {
    // Generate OC number
    const year = new Date().getFullYear()
    const rand = String(Math.floor(Math.random() * 9000) + 1000)
    const ocNo = `OC-${year}-${rand}`

    const { data, error } = await supabase
      .from("sales_checks")
      .upsert({
        order_id: orderId,
        po_quote_verified: poQuoteVerified ?? false,
        delivery_address_confirmed: deliveryAddressConfirmed ?? false,
        transport_verified: transportVerified ?? false,
        commercial_terms_ok: commercialTermsOk ?? false,
        order_confirmation_no: ocNo,
        oc_generated_at: new Date().toISOString(),
        status: "approved",
        approved_by: user.id,
        approved_at: new Date().toISOString(),
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Update order stage
    await supabase.from("orders").update({ current_stage: "finance" }).eq("id", orderId)

    return NextResponse.json({ salesCheck: data, ocNo })
  } else if (rejectReason) {
    const { data, error } = await supabase
      .from("sales_checks")
      .upsert({
        order_id: orderId,
        status: "rejected",
        rejection_reason: rejectReason,
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ salesCheck: data })
  } else {
    const { data, error } = await supabase
      .from("sales_checks")
      .upsert({
        order_id: orderId,
        po_quote_verified: poQuoteVerified ?? false,
        delivery_address_confirmed: deliveryAddressConfirmed ?? false,
        transport_verified: transportVerified ?? false,
        commercial_terms_ok: commercialTermsOk ?? false,
        status: "pending",
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ salesCheck: data })
  }
}
