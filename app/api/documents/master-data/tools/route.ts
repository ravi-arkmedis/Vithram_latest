import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'PRD-D-02-List-of-Tools-c5efbf.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    
    // Try multiple sheet names
    const sheetName = workbook.SheetNames.find(n => n.includes('LATHE') || n.includes('List'))
    if (!sheetName) return NextResponse.json({ tools: [], total: 0 })
    
    const worksheet = workbook.Sheets[sheetName]
    const data = utils.sheet_to_json(worksheet, { defval: '' })
    
    const tools = data
      .filter(row => row['S.No'] || row['S No'] || row['Tool Name'])
      .map((row: any, idx: number) => ({
        id: `tool-${idx}`,
        s_no: row['S.No'] || row['S No'],
        tool_name: row['Tool Name'] || row['Tool name'] || '',
        tool_code: row['Tool Code'] || row['Code'] || '',
        tool_type: row['Type'] || row['Tool Type'] || '',
        machine_type: row['Machine'] || row['Machine Type'] || '',
        manufacturer: row['Manufacturer'] || '',
        specifications: {}
      }))
    
    return NextResponse.json({ tools, total: tools.length })
  } catch (error) {
    console.error('Error reading tools:', error)
    return NextResponse.json({ tools: [], total: 0, error: 'Failed to load tools' })
  }
}
