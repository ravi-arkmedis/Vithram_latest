import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'PUR-D-01-List-of-Approved-External-Providers-e3d19a.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['Approved Suppliers'] || workbook.Sheets['Approved vendors']
    const allData = utils.sheet_to_json(worksheet, { defval: '' })
    
    // Filter for actual supplier records (skip headers and metadata)
    const suppliers = allData
      .filter((row: any) => {
        const vals = Object.values(row).filter(v => v && typeof v === 'string' && v.trim())
        return vals.length > 2
      })
      .filter((row: any) => !row.VI?.includes('LIST') && !row.VI?.includes('REV'))
      .slice(0, 100)
      .map((row: any, idx: number) => ({
        id: `sup-${idx}`,
        supplier_name: row['VI'] || row[Object.keys(row)[0]] || '',
        supplier_code: row['Supplier Code'] || row['Code'] || '',
        contact_person: row['Contact Person'] || row['Contact'] || '',
        email: row['Email'] || row['email'] || '',
        phone: row['Phone'] || row['phone'] || '',
        address: row['Address'] || row['address'] || '',
        category: row['Category'] || row['category'] || '',
        status: row['Status'] || 'Active',
      }))
      .filter(s => s.supplier_name)
    
    return NextResponse.json({ suppliers, total: suppliers.length })
  } catch (error) {
    console.error('Error reading suppliers:', error)
    return NextResponse.json({ suppliers: [], total: 0, error: 'Failed to load suppliers' })
  }
}
