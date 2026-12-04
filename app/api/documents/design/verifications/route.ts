import { NextResponse } from 'next/server'

export async function GET() {
  try {
    // TODO: Fetch from database
    return NextResponse.json({ verifications: [] })
  } catch (error) {
    return NextResponse.json({ verifications: [] })
  }
}
