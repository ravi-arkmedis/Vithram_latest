import { NextRequest, NextResponse } from 'next/server'
import { read, utils } from 'xlsx'
import fs from 'fs'
import path from 'path'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const dataDir = path.join(process.cwd(), 'data')

    // Helper to safely read and parse Excel files
    const parseExcelFile = (filename: string, sheetName?: string) => {
      try {
        const filePath = path.join(dataDir, filename)
        if (!fs.existsSync(filePath)) return null

        const workbook = read(fs.readFileSync(filePath))
        const sheet = sheetName && workbook.SheetNames.includes(sheetName) 
          ? workbook.Sheets[sheetName]
          : workbook.Sheets[workbook.SheetNames[0]]
        
        return utils.sheet_to_json(sheet, { defval: '' })
      } catch (err) {
        console.error(`Error parsing ${filename}:`, err)
        return null
      }
    }

    // ── Parse all 6 documents ─────────────────────────────────────
    const enquiries = parseExcelFile('MKT-R-02-Enquiry-cum-Feasability-review-register-f464b3.xlsx', 'Sheet1')
    const inputSheets = parseExcelFile('MKT-R-01-Customer-Input-sheet-c019a9.xlsx', 'Sheet1')
    const feedback = parseExcelFile('MKT-R-03-Customer-Feedback-form-c3813f.xlsx', 'Sheet1')
    const contracts = parseExcelFile('MKT-R-04-Contract-review-checklist-df77e6.xlsx', 'Sheet1')
    const orderReviews = parseExcelFile('MKT-R-05-Order-Review-Register-389541.xlsx', 'Order review')
    const complaints = parseExcelFile('MKT-R-06-Customer-Complaint-Register-1-0d77e4.xlsx', 'Complaints 2025-2026')

    // ── Format and normalize data ────────────────────────────────
    const formatDocuments = (data: any[], docType: string) => {
      if (!data) return []
      return data
        .filter(row => Object.values(row).some(v => v && String(v).trim() !== ''))
        .slice(0, 100)
        .map((row, idx) => ({ ...row, _docType: docType, _id: `${docType}-${idx}` }))
    }

    return NextResponse.json({
      success: true,
      documents: {
        enquiries: formatDocuments(enquiries, 'MKT-R-02'),
        customerInputSheets: formatDocuments(inputSheets, 'MKT-R-01'),
        customerFeedback: formatDocuments(feedback, 'MKT-R-03'),
        contractChecklists: formatDocuments(contracts, 'MKT-R-04'),
        orderReviews: formatDocuments(orderReviews, 'MKT-R-05'),
        customerComplaints: formatDocuments(complaints, 'MKT-R-06'),
      },
      stats: {
        totalEnquiries: enquiries?.length ?? 0,
        totalInputSheets: inputSheets?.length ?? 0,
        totalFeedback: feedback?.length ?? 0,
        totalContracts: contracts?.length ?? 0,
        totalOrderReviews: orderReviews?.length ?? 0,
        totalComplaints: complaints?.length ?? 0,
      },
    })
  } catch (error) {
    console.error('Error fetching documents:', error)
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    )
  }
}
