import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'PRD-D-04-Welding-Paramteter-chart-c69f17.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['Parameter chart']
    const data = utils.sheet_to_json(worksheet, { defval: '' })
    
    const parameters = data
      .filter(row => row['S.No'] || row['S No'] || row['Material'])
      .map((row: any, idx: number) => ({
        id: `weld-${idx}`,
        s_no: row['S.No'] || row['S No'],
        material: row['Material'] || '',
        thickness: row['Thickness'] || '',
        welding_type: row['Welding Type'] || row['Type'] || '',
        electrode_type: row['Electrode'] || row['Electrode Type'] || '',
        voltage_min: parseFloat(row['Voltage Min'] || 0),
        voltage_max: parseFloat(row['Voltage Max'] || 0),
        current_min: parseFloat(row['Current Min'] || 0),
        current_max: parseFloat(row['Current Max'] || 0),
        travel_speed: row['Travel Speed'] || '',
        gas_type: row['Gas'] || row['Gas Type'] || '',
        gas_flow_rate: row['Gas Flow'] || row['Flow Rate'] || '',
        remarks: row['Remarks'] || ''
      }))
    
    return NextResponse.json({ parameters, total: parameters.length })
  } catch (error) {
    console.error('Error reading welding parameters:', error)
    return NextResponse.json({ parameters: [], total: 0, error: 'Failed to load parameters' })
  }
}
