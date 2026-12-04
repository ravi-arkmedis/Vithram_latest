import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'PUR-D-02-Purchase-Order-507143.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['PO']
    const allData = utils.sheet_to_json(worksheet, { defval: '' })
    
    // Filter for actual PO records
    const orders = allData
      .filter((row: any) => {
        const vals = Object.values(row).filter(v => v && typeof v === 'string' && v.trim())
        return vals.length > 2
      })
      .filter((row: any) => !row.VI?.includes('PURCHASE'))
      .slice(0, 50)
      .map((row: any, idx: number) => ({
        id: `po-${idx}`,
        po_number: row['PO No'] || row['PO Number'] || row['PO'] || `PO-${idx}`,
        supplier_name: row['VITHRAM INDIA'] || row['Supplier'] || '',
        order_date: row['Order Date'] || row['Date'] || '',
        delivery_date: row['Delivery Date'] || row['Due Date'] || '',
        total_amount: row['Total'] || row['Amount'] || 0,
        status: row['Status'] || 'Pending',
        items: row['Items'] || '',
        terms: row['Terms'] || '',
      }))
      .filter(o => o.po_number)
    
    return NextResponse.json({ orders, total: orders.length })
  } catch (error) {
    console.error('Error reading purchase orders:', error)
    return NextResponse.json({ orders: [], total: 0, error: 'Failed to load purchase orders' })
  }
}
