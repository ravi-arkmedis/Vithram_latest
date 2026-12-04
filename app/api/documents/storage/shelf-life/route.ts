import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'STR-D-01-List-of-Shelf-life-items-0931cd.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['List of shelf life items'] || workbook.Sheets[workbook.SheetNames[0]]
    const allData = utils.sheet_to_json(worksheet, { defval: '' })
    
    const items = allData
      .filter((row: any) => {
        const vals = Object.values(row).filter(v => v && typeof v === 'string' && v.trim())
        return vals.length > 2
      })
      .slice(0, 100)
      .map((row: any, idx: number) => ({
        id: `shelf-${idx}`,
        item_code: row['Item Code'] || row['Code'] || `ITEM-${idx}`,
        item_name: row['Item Name'] || row['Name'] || '',
        category: row['Category'] || '',
        manufacturer: row['Manufacturer'] || '',
        expiry_date: row['Expiry Date'] || '',
        shelf_life_months: row['Shelf Life (Months)'] || 0,
        quantity_on_hand: row['Quantity on Hand'] || 0,
        unit_of_measure: row['Unit'] || 'pcs',
        location: row['Location'] || '',
        retest_frequency: row['Retest Frequency'] || '',
        last_retest_date: row['Last Retest'] || '',
        status: row['Status'] || 'active',
      }))
      .filter(i => i.item_name)
    
    return NextResponse.json({ items, total: items.length })
  } catch (error) {
    console.error('Error reading shelf-life items:', error)
    return NextResponse.json({ items: [], total: 0, error: 'Failed to load items' })
  }
}
