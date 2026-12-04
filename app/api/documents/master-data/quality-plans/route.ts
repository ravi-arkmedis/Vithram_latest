import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'QCD-R-01-List-of-Quality-Plan-924e33.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['List']
    const allData = utils.sheet_to_json(worksheet, { defval: '' })
    
    const plans = allData
      .filter((row: any) => {
        const vals = Object.values(row).filter(v => v && typeof v === 'string' && v.trim())
        return vals.length > 2
      })
      .slice(0, 100)
      .map((row: any, idx: number) => ({
        id: `qp-${idx}`,
        plan_number: row['Plan Number'] || row['PL'] || `QP-${idx}`,
        product_code: row['Product Code'] || row['Code'] || '',
        product_name: row['Product Name'] || row['Product'] || '',
        plan_date: row['Plan Date'] || row['Date'] || '',
        acceptance_criteria: row['Acceptance Criteria'] || row['Criteria'] || '',
        approved_by: row['Approved By'] || row['Approver'] || '',
      }))
      .filter(p => p.product_name)
    
    return NextResponse.json({ plans, total: plans.length })
  } catch (error) {
    console.error('Error reading quality plans:', error)
    return NextResponse.json({ plans: [], total: 0, error: 'Failed to load quality plans' })
  }
}
