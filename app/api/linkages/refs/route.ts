import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// GET /api/linkages/refs?source_type=WO-Min-Max&ref_type=Work+Order
// Returns distinct reference numbers and types for populating dropdowns
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const sourceType = searchParams.get('source_type') ?? 'All'
  const refType    = searchParams.get('ref_type')    ?? 'All'

  try {
    // ── Reference Types available for a given source type ──
    const refTypeMap: Record<string, string[]> = {
      'WO-Customer Order': ['Work Order'],
      'WO-Min-Max':        ['Work Order'],
      'PO':                ['Purchase Order'],
      'JO-In-House':       ['Job Order'],
      'JO-Vendor':         ['Job Order'],
    }
    const availableRefTypes = sourceType === 'All'
      ? ['Work Order', 'Purchase Order', 'Job Order', 'Assembly Order', 'Customer Order']
      : (refTypeMap[sourceType] ?? [])

    // ── Reference Numbers for a given ref type ──
    let refNumbers: string[] = []

    const effectiveRefType = refType === 'All' ? null : refType

    if (!effectiveRefType) {
      // Return all ref numbers across all tables
      const [woRes, poRes, joRes] = await Promise.all([
        supabase.from('work_orders').select('wo_number').limit(200),
        supabase.from('purchase_orders').select('po_number').limit(200),
        supabase.from('job_orders').select('jo_number').limit(200),
      ])
      refNumbers = [
        ...(woRes.data ?? []).map((r: any) => r.wo_number),
        ...(poRes.data ?? []).map((r: any) => r.po_number),
        ...(joRes.data ?? []).map((r: any) => r.jo_number),
      ].filter(Boolean)
    } else if (effectiveRefType === 'Work Order') {
      // filter by source_type if applicable
      let q = supabase.from('work_orders').select('wo_number').limit(200)
      if (sourceType === 'WO-Customer Order') q = q.eq('source_type', 'Customer Shortage')
      if (sourceType === 'WO-Min-Max')        q = q.eq('source_type', 'Stock Order')
      const { data } = await q
      refNumbers = (data ?? []).map((r: any) => r.wo_number).filter(Boolean)
    } else if (effectiveRefType === 'Purchase Order') {
      const { data } = await supabase.from('purchase_orders').select('po_number').limit(200)
      refNumbers = (data ?? []).map((r: any) => r.po_number).filter(Boolean)
    } else if (effectiveRefType === 'Job Order') {
      let q = supabase.from('job_orders').select('jo_number').limit(200)
      if (sourceType === 'JO-In-House') q = q.eq('source_type', 'Customer Shortage')
      if (sourceType === 'JO-Vendor')   q = q.neq('source_type', 'Customer Shortage')
      const { data } = await q
      refNumbers = (data ?? []).map((r: any) => r.jo_number).filter(Boolean)
    }

    // Deduplicate and sort
    refNumbers = [...new Set(refNumbers)].sort()

    return NextResponse.json({ ref_types: availableRefTypes, ref_numbers: refNumbers })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
