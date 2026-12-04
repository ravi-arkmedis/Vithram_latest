import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    return NextResponse.json({ success: true, id: `htr-${Date.now()}` })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to record hydro test' }, { status: 500 })
  }
}

export async function GET() {
  try {
    return NextResponse.json({ tests: [] })
  } catch (error) {
    return NextResponse.json({ tests: [] })
  }
}
