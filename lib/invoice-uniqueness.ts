/** Read-only early validation for human-readable duplicate messages.
 * The database trigger in migration 234 is the final atomic guard.
 */
export async function validateInvoiceUniqueIdentifiers(
  service: any,
  details: { eWayBillNumber?: string },
  lines: Array<{ ocLineIndex: number; serialNumbers?: string[] }>,
  excludeInvoiceId?: string,
): Promise<string> {
  const key = (v: unknown) => String(v ?? '').replace(/\s+/g, '').toLowerCase()
  const eway = key(details.eWayBillNumber)
  const owned = new Map<string, string>()
  for (const line of lines) {
    for (const serial of line.serialNumbers ?? []) {
      const clean = key(serial)
      if (!clean) continue
      const where = `line ${line.ocLineIndex + 1}`
      if (owned.has(clean)) {
        return `Pump Sr No "${serial}" is repeated on ${owned.get(clean)} and ${where}. Enter a different serial.`
      }
      owned.set(clean, where)
    }
  }
  // Supabase's default row limit is 1000; paginate to check every created Invoice.
  for (let start = 0; ; start += 500) {
    const { data, error } = await service.from('invoices')
      .select('id, invoice_number, invoice_details, lines')
      .eq('status', 'issued')
      .range(start, start + 499)
    if (error) throw new Error(error.message ?? 'Could not verify Invoice identifiers.')
    for (const other of data ?? []) {
      if (other.id === excludeInvoiceId) continue
      if (eway && key(other.invoice_details?.eWayBillNumber) === eway) {
        return `E Way Bill Number is already used on Invoice ${other.invoice_number}. Enter a unique number.`
      }
      for (const line of Array.isArray(other.lines) ? other.lines : []) {
        for (const serial of Array.isArray(line.serialNumbers) ? line.serialNumbers : []) {
          const normalized = key(serial)
          if (normalized && owned.has(normalized)) {
            return `Pump Sr No "${serial}" on ${owned.get(normalized)} is already used on Invoice ${other.invoice_number}.`
          }
        }
      }
    }
    if ((data ?? []).length < 500) break
  }
  return ''
}
