import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'MKT-D-01-List-of-Products-c51b19.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['List of Prod']
    const data = utils.sheet_to_json(worksheet, { defval: '' })
    
    // Filter out empty rows and map to expected format
    const products = data
      .filter(row => row['S.No'] || row['S No'])
      .map((row: any, idx: number) => ({
        id: `prod-${idx}`,
        s_no: row['S.No'] || row['S No'],
        product_name: row['Product Name'] || row['Product name'] || '',
        product_code: row['Product Code'] || row['Product code'] || '',
        description: row['Description'] || row['description'] || '',
        category: row['Category'] || row['category'] || '',
        unit: row['UOM'] || row['Unit'] || '',
        specifications: row['Specifications'] || {}
      }))
    
    return NextResponse.json({ products, total: products.length })
  } catch (error) {
    console.error('Error reading products:', error)
    return NextResponse.json({ products: [], total: 0, error: 'Failed to load products' })
  }
}
