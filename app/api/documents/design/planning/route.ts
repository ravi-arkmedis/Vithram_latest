import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    // TODO: Save to database
    return NextResponse.json({ success: true, id: `plan-${Date.now()}` })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to create design plan' }, { status: 500 })
  }
}

export async function GET() {
  try {
    // TODO: Fetch from database
    return NextResponse.json({ plans: [] })
  } catch (error) {
    return NextResponse.json({ plans: [] })
  }
}
