import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'PUR-D-03-Supplier-Audit-Plan-65eae3.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['IA Plan']
    const allData = utils.sheet_to_json(worksheet, { defval: '' })
    
    // Filter for actual audit plan records
    const plans = allData
      .filter((row: any) => {
        const vals = Object.values(row).filter(v => v && typeof v === 'string' && v.trim())
        return vals.length > 2
      })
      .filter((row: any) => !row.VI?.includes('EXTERNAL') && !row.VI?.includes('AUDIT'))
      .slice(0, 100)
      .map((row: any, idx: number) => ({
        id: `audit-${idx}`,
        supplier_name: row['VI'] || row['Supplier'] || '',
        audit_date: row['Audit Date'] || row['Date'] || '',
        planned_date: row['Planned Date'] || '',
        audit_type: row['Audit Type'] || 'Internal',
        auditor: row['Auditor'] || row['Auditor Name'] || '',
        objective: row['Objective'] || row['Objective/Scope'] || '',
        status: row['Status'] || 'Planned',
      }))
      .filter(p => p.supplier_name)
    
    return NextResponse.json({ plans, total: plans.length })
  } catch (error) {
    console.error('Error reading audit plans:', error)
    return NextResponse.json({ plans: [], total: 0, error: 'Failed to load audit plans' })
  }
}
