import { NextResponse } from 'next/server'

export async function GET() {
  try {
    return NextResponse.json({ procedures: [] })
  } catch (error) {
    return NextResponse.json({ procedures: [] })
  }
}
