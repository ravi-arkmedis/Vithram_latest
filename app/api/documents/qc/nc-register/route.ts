import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    // TODO: Save to database
    return NextResponse.json({ success: true, id: `nc-${Date.now()}` })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to create NC register' }, { status: 500 })
  }
}

export async function GET() {
  try {
    // TODO: Fetch from database
    return NextResponse.json({ records: [] })
  } catch (error) {
    return NextResponse.json({ records: [] })
  }
}
