import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    // TODO: Save to database
    return NextResponse.json({ success: true, id: `cp-${Date.now()}` })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to register property' }, { status: 500 })
  }
}

export async function GET() {
  try {
    // TODO: Fetch from database
    return NextResponse.json({ properties: [] })
  } catch (error) {
    return NextResponse.json({ properties: [] })
  }
}
