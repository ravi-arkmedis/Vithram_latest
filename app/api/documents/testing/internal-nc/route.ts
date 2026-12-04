import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    return NextResponse.json({ success: true, id: `nc-${Date.now()}` })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to record internal NC' }, { status: 500 })
  }
}

export async function GET() {
  try {
    return NextResponse.json({ records: [] })
  } catch (error) {
    return NextResponse.json({ records: [] })
  }
}
