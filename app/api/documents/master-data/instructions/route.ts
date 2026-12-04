import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'PRD-D-03-List-of-Work-Instructions-5abbe3.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['List of WI']
    const data = utils.sheet_to_json(worksheet, { defval: '' })
    
    const instructions = data
      .filter(row => row['S.No'] || row['S No'] || row['Instruction Number'])
      .map((row: any, idx: number) => ({
        id: `instr-${idx}`,
        s_no: row['S.No'] || row['S No'],
        instruction_number: row['Instruction Number'] || row['WI Number'] || '',
        title: row['Title'] || row['Instruction Title'] || '',
        process_name: row['Process'] || row['Process Name'] || '',
        department: row['Department'] || '',
        document_path: row['Document'] || '',
        version: row['Version'] || '1.0',
        effective_date: row['Effective Date'] || ''
      }))
    
    return NextResponse.json({ instructions, total: instructions.length })
  } catch (error) {
    console.error('Error reading instructions:', error)
    return NextResponse.json({ instructions: [], total: 0, error: 'Failed to load instructions' })
  }
}
