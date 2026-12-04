import { NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), 'data', 'QCD-R-08-Instrument-History-card-df5439.xlsx')
    const fileBuffer = fs.readFileSync(filePath)
    const workbook = read(fileBuffer)
    const worksheet = workbook.Sheets['IH-01'] || workbook.Sheets[workbook.SheetNames[0]]
    const allData = utils.sheet_to_json(worksheet, { defval: '' })
    
    const instruments = allData
      .filter((row: any) => {
        const vals = Object.values(row).filter(v => v && typeof v === 'string' && v.trim())
        return vals.length > 2
      })
      .slice(0, 100)
      .map((row: any, idx: number) => ({
        id: `inst-${idx}`,
        instrument_code: row['Instrument Code'] || row['Code'] || `INST-${idx}`,
        instrument_name: row['Instrument Name'] || row['Name'] || '',
        instrument_type: row['Type'] || row['Instrument Type'] || '',
        manufacturer: row['Manufacturer'] || '',
        model: row['Model'] || '',
        serial_number: row['Serial Number'] || row['Serial'] || '',
        measurement_range: row['Range'] || row['Measurement Range'] || '',
        accuracy: row['Accuracy'] || '',
        last_calibration_date: row['Last Calibration'] || row['Last Cal Date'] || '',
        next_calibration_due: row['Next Calibration Due'] || row['Next Cal Due'] || '',
        calibration_frequency: row['Frequency'] || row['Calibration Frequency'] || '',
        calibration_status: row['Status'] || 'calibrated',
        location: row['Location'] || '',
        custodian: row['Custodian'] || row['Owner'] || '',
      }))
      .filter(i => i.instrument_name)
    
    return NextResponse.json({ instruments, total: instruments.length })
  } catch (error) {
    console.error('Error reading instrument history:', error)
    return NextResponse.json({ instruments: [], total: 0, error: 'Failed to load instruments' })
  }
}
