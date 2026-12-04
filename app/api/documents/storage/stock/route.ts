import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    // TODO: Save to database
    return NextResponse.json({ success: true, id: `stock-${Date.now()}` })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to create stock record' }, { status: 500 })
  }
}

export async function GET() {
  try {
    // TODO: Fetch from database
    return NextResponse.json({ stocks: [] })
  } catch (error) {
    return NextResponse.json({ stocks: [] })
  }
}
