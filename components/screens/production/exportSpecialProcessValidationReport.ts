import type { SpecialProcessValidationReportData, SpvSection } from './SpecialProcessValidationReportSheet'

function pushSection(aoa: (string | number)[][], merges: { s: { r: number; c: number }; e: { r: number; c: number } }[], heading: string, col2Label: string, col3Label: string, section: SpvSection) {
  merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: 2 } })
  aoa.push([heading, '', ''])
  aoa.push(['Sl. No.', col2Label, col3Label])
  aoa.push(['1', section.operator_label, section.operator_value])

  section.groups.forEach((group) => {
    merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: 2 } })
    aoa.push([group.group_label, '', ''])
    group.items.forEach((item) => {
      aoa.push(['2', item.label, item.value])
    })
  })
}

/**
 * Downloads a saved Special Process Validation Report as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, process
 * banner, header fields, both validation sections with their nested
 * groups, conclusion, and the Verified By / Approved By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportSpecialProcessValidationReportToExcel(data: SpecialProcessValidationReportData) {
  const { utils, writeFile } = await import('xlsx')

  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = []

  merges.push({ s: { r: 0, c: 0 }, e: { r: 2, c: 0 } }, { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } })

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', 'DOC NO: ' + data.doc_no],
    ['', '', 'REV NO: ' + data.rev_no],
    ['', '', 'REV DATE: ' + data.rev_date],
  ]

  merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: 2 } })
  aoa.push([`SPECIAL PROCESS VALIDATION REPORT -${data.process_title.toUpperCase()}`, '', ''])

  aoa.push(['Location:', data.location, 'Date: ' + data.report_date])
  aoa.push(['Process:', data.process, 'Faculty: ' + data.faculty])
  aoa.push(['Component Description:', data.component_description, ''])

  pushSection(aoa, merges, 'I. Validation Parameters', 'Parameters', 'Requirements', data.section1)
  pushSection(aoa, merges, 'II. Validation Parameter Set Details', 'Details', 'Observation', data.section2)

  merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: 2 } })
  aoa.push(['Conclusion:', '', ''])
  merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: 2 } })
  aoa.push([data.conclusion, '', ''])

  merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: 2 } })
  aoa.push(['Next Validation Date: ' + data.next_validation_date, '', ''])

  aoa.push(['Verified By', data.verified_by, ''])
  aoa.push(['Approved By', data.approved_by, ''])

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [{ wch: 26 }, { wch: 40 }, { wch: 30 }]
  sheet['!merges'] = merges

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Special Process Validation')

  const safeTitle = (data.process_title || 'special-process-validation-report')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Special-Process-Validation-Report-${safeTitle || 'report'}.xlsx`)
}
