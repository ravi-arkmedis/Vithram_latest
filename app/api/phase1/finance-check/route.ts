import { createClient } from "@/lib/supabase/server"
import { NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest, { params }: { params: { orderId: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase.from("finance_checks").select("*").eq("order_id", params.orderId).single()
  if (error?.code === "PGRST116") return NextResponse.json({ financeCheck: null })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ financeCheck: data })
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const { orderId, advancePaymentVerified, advanceAmountReceived, gstComplianceOk, creditWorthinessOk, approve, rejectReason } = body

  if (approve) {
    const year = new Date().getFullYear()
    const rand = String(Math.floor(Math.random() * 9000) + 1000)
    const piNo = `PI-${year}-${rand}`

    const { data, error } = await supabase
      .from("finance_checks")
      .upsert({
        order_id: orderId,
        advance_payment_verified: advancePaymentVerified ?? false,
        advance_amount_received: advanceAmountReceived ?? 0,
        gst_compliance_ok: gstComplianceOk ?? false,
        credit_worthiness_ok: creditWorthinessOk ?? false,
        proforma_invoice_no: piNo,
        pi_generated_at: new Date().toISOString(),
        status: "approved",
        approved_by: user.id,
        approved_at: new Date().toISOString(),
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Update order stage
    await supabase.from("orders").update({ current_stage: "engineering" }).eq("id", orderId)

    return NextResponse.json({ financeCheck: data, piNo })
  } else if (rejectReason) {
    const { data, error } = await supabase
      .from("finance_checks")
      .upsert({
        order_id: orderId,
        status: "rejected",
        rejection_reason: rejectReason,
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ financeCheck: data })
  } else {
    const { data, error } = await supabase
      .from("finance_checks")
      .upsert({
        order_id: orderId,
        advance_payment_verified: advancePaymentVerified ?? false,
        advance_amount_received: advanceAmountReceived ?? 0,
        gst_compliance_ok: gstComplianceOk ?? false,
        credit_worthiness_ok: creditWorthinessOk ?? false,
        status: "pending",
        created_by: user.id,
      }, { onConflict: "order_id" })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ financeCheck: data })
  }
}
