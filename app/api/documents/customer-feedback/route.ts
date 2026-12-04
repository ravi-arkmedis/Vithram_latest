import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET() {
  try {
    const { data, error } = await supabase
      .from('customer_feedback')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) throw error

    return NextResponse.json({ feedback: data ?? [] })
  } catch (error) {
    console.error('[v0] Error fetching customer feedback:', error)
    return NextResponse.json({ feedback: [], error: 'Failed to fetch' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()

    const { data, error } = await supabase
      .from('customer_feedback')
      .insert([
        {
          customer_name: body.customerName,
          contact_email: body.contactEmail,
          feedback_date: body.feedbackDate || new Date().toISOString().split('T')[0],
          product_satisfaction: body.productSatisfaction,
          product_comments: body.productComments,
          service_satisfaction: body.serviceSatisfaction,
          service_comments: body.serviceComments,
          delivery_satisfaction: body.deliverySatisfaction,
          delivery_comments: body.deliveryComments,
          communication_satisfaction: body.communicationSatisfaction,
          support_satisfaction: body.supportSatisfaction,
          overall_rating: body.overallRating,
          would_recommend: body.wouldRecommend || false,
          additional_feedback: body.additionalFeedback,
        },
      ])
      .select()

    if (error) throw error

    return NextResponse.json({ feedback: data?.[0], success: true })
  } catch (error) {
    console.error('[v0] Error creating customer feedback:', error)
    return NextResponse.json({ error: 'Failed to create' }, { status: 500 })
  }
}
