import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'PRD-D-01-List-of-Process-Flowchart-24c23f.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['List of PFD']
    const data = utils.sheet_to_json(worksheet, { defval: '' })
    
    const processes = data
      .filter(row => row['S.No'] || row['S No'] || row['Process Name'] || row['Process name'])
      .map((row: any, idx: number) => ({
        id: `proc-${idx}`,
        s_no: row['S.No'] || row['S No'],
        process_name: row['Process Name'] || row['Process name'] || '',
        process_code: row['Process Code'] || row['Code'] || '',
        description: row['Description'] || row['description'] || '',
        flowchart_path: row['Flowchart'] || '',
        reference_document: row['Reference'] || ''
      }))
    
    return NextResponse.json({ processes, total: processes.length })
  } catch (error) {
    console.error('Error reading processes:', error)
    return NextResponse.json({ processes: [], total: 0, error: 'Failed to load processes' })
  }
}
