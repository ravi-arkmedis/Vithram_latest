import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'MKT-R-02-Enquiry-cum-Feasability-review-register-f464b3.xlsx')
    
    if (!fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: 'Inquiry register file not found', inquiries: [] },
        { status: 404 }
      )
    }

    const workbook = read(fs.readFileSync(filePath))
    const worksheetName = workbook.SheetNames[0]
    const worksheet = workbook.Sheets[worksheetName]
    const data = utils.sheet_to_json(worksheet)

    const inquiries = data.map((row: any, index: number) => ({
      id: `inq-${index}`,
      s_no: row['S.No'] || row['S.No.'] || index + 1,
      customer_name: row['Customer Name'] || row['Customer Name '] || '—',
      item_description: row['Item Description'] || row['Item Description '] || '—',
      offer_ref_no: row['Offer Ref. No.'] || row['Offer Ref No'] || '—',
      offer_date: row['Offer Date'] || '—',
      po_ref_no: row['Customer PO Ref. No.'] || row['PO Ref No'] || row['Po Ref'] || '—',
      po_date: row['Customer PO Date'] || row['PO Date'] || '—',
      status: row['Status'] || 'Quoted',
    }))

    return NextResponse.json({ inquiries, count: inquiries.length })
  } catch (error) {
    console.error('[v0] Error reading inquiry register:', error)
    return NextResponse.json(
      { error: 'Failed to read inquiry register', inquiries: [] },
      { status: 500 }
    )
  }
}
