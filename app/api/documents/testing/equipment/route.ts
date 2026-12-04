import { NextResponse } from 'next/server'

export async function GET() {
  try {
    return NextResponse.json({ equipment: [] })
  } catch (error) {
    return NextResponse.json({ equipment: [] })
  }
}
