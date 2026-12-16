import { validateInvoiceUniqueIdentifiers } from './invoice-uniqueness'
// Invoice amendments. An amendment keeps the Invoice Number and source OC, bumps the
// Amendment Number, and stores the previous version in invoice_versions. The invoices
// row always holds the latest version, so an amendment is never an extra billing record.

import {
  amountPayable,
  buildLineAvailability,
  computeInvoice,
  defaultInvoiceDetails,
  outstandingBalance,
  readStoredInvoiceDetails,
  roundQty,
  sanitizeInvoiceDetails,
  sanitizeInvoicePricing,
  savedInvoicePricing,
  validateInvoiceDetails,
  validateInvoiceLines,
  validateInvoicePricing,
  validateSerialNumbers,
} from './invoice-calc'
import { describeInvoiceDbError, isMissingV2Table, INVOICE_V2_MISSING_MESSAGE, loadOrderAvailability } from './invoice-server'
import { parseLines, parseSerials, withSerials, type SaveResult } from './invoice-save'

const fail = (status: number, error: string): SaveResult => ({ status, body: { error } })

const dbFail = (error: { code?: string; message?: string }): SaveResult => {
  const d = describeInvoiceDbError(error)
  return fail(d.status, d.message)
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export async function sumInvoicePayments(
  service: any,
  invoiceId: string,
): Promise<{ total: number; error?: { code?: string; message?: string } }> {
  const { data, error } = await service.from('invoice_payments').select('amount').eq('invoice_id', invoiceId)
  if (error) return isMissingV2Table(error) ? { total: 0 } : { total: 0, error }
  const total = (data ?? []).reduce((s: number, p: { amount: unknown }) => s + Number(p.amount ?? 0), 0)
  return { total: Math.round(total * 100) / 100 }
}

export async function amendInvoice(service: any, userId: string, body: any, id: string): Promise<SaveResult> {
  const { data: current, error: loadError } = await service.from('invoices').select('*').eq('id', id).maybeSingle()
  if (loadError) return dbFail(loadError)
  if (!current) return fail(404, 'Invoice not found.')
  if (current.status !== 'issued') {
    return fail(409, 'Only a created Invoice can be amended. Resume the saved draft instead.')
  }

  const expected = Number(body?.expectedAmendmentNumber)
  if (!Number.isInteger(expected) || expected !== Number(current.amendment_number)) {
    return fail(409, 'This Invoice was amended after you opened it. Reload the Invoice and try again.')
  }

  const rawDate = String(body?.invoiceDate ?? '').trim()
  if (!DATE_RE.test(rawDate)) return fail(400, 'Invoice Date is required to save the amendment.')

  // Availability excludes this Invoice, so its own quantities can be re-used or reduced,
  // but never pushed past the OC balance left by every other Invoice.
  const loaded = await loadOrderAvailability(service, String(current.order_id), id)
  if ('error' in loaded) return fail(loaded.notFound ? 404 : 500, loaded.error)
  const { order, lines: availability, prior } = loaded

  const selected = withSerials(parseLines(body?.lines), parseSerials(body?.serials))
  if (selected.length === 0) return fail(400, 'Select at least one line with a quantity for the amended Invoice.')
  const lineError = validateInvoiceLines(selected, availability)
  if (lineError) return fail(400, lineError)
  const serialError = validateSerialNumbers(selected, order.line_items ?? [])
  if (serialError) return fail(400, serialError)

  const details = sanitizeInvoiceDetails(
    body?.details,
    readStoredInvoiceDetails(current.invoice_details, defaultInvoiceDetails(order)),
  )
  const detailsError = validateInvoiceDetails(details, true)
  if (detailsError) return fail(400, detailsError)
  try {
    const conflict = await validateInvoiceUniqueIdentifiers(service, details, selected, id)
    if (conflict) return fail(409, conflict)
  } catch (error) {
    return fail(503, `Could not validate Invoice identifiers: ${error instanceof Error ? error.message : 'retry later'}`)
  }


  // Charges and Round Off are what was entered for this amendment; an Invoice saved before these
  // fields existed keeps its saved charge amounts and Round Off choice unless they are changed.
  const pricing = sanitizeInvoicePricing(body?.pricing, savedInvoicePricing(current, order))
  const pricingError = validateInvoicePricing(pricing)
  if (pricingError) return fail(400, pricingError)

  const computed = computeInvoice(order, selected, availability, prior, pricing)
  if (computed.discountError) return fail(400, computed.discountError)
  // The Advance Paid recorded on this Invoice is kept as it is; an amendment never changes it.
  const advanceApplied = Math.round(Number(current.amounts?.advanceApplied ?? 0) * 100) / 100
  const amendedAmounts = {
    ...computed.amounts,
    advanceApplied,
    amountPayable: amountPayable(computed.calc.grandTotal, advanceApplied),
  }
  const amendedDetails = { ...details, advancePaid: String(advanceApplied) }

  if (computed.calc.grandTotal < advanceApplied) {
    return fail(
      409,
      `The amended Invoice total (${computed.calc.grandTotal.toFixed(2)}) cannot be lower than the Advance Paid already recorded on this Invoice (${advanceApplied.toFixed(2)}).`,
    )
  }

  const paid = await sumInvoicePayments(service, id)
  if (paid.error) return dbFail(paid.error)
  const covered = Math.round((advanceApplied + paid.total) * 100) / 100
  if (computed.calc.grandTotal < covered) {
    return fail(
      409,
      `The amended Invoice total cannot be lower than the advance and payments already recorded (${covered.toLocaleString('en-IN', { minimumFractionDigits: 2 })}).`,
    )
  }

  const previousNumber = Number(current.amendment_number)
  const now = new Date().toISOString()

  // Keep the version being replaced. The (invoice_id, amendment_number) unique key stops
  // two competing amendments from both saving the same version.
  const { error: versionError } = await service.from('invoice_versions').insert({
    invoice_id: id,
    amendment_number: previousNumber,
    snapshot: current,
    created_by: userId,
  })
  if (versionError) {
    if (versionError.code === '23505') {
      return fail(409, 'This Invoice was amended after you opened it. Reload the Invoice and try again.')
    }
    return isMissingV2Table(versionError) ? fail(503, INVOICE_V2_MISSING_MESSAGE) : dbFail(versionError)
  }

  const { data: saved, error: updateError } = await service
    .from('invoices')
    .update({
      invoice_date: rawDate,
      lines: computed.lines,
      amounts: amendedAmounts,
      grand_total: computed.calc.grandTotal,
      invoice_details: { ...amendedDetails, pricing },
      amendment_number: previousNumber + 1,
      amended_at: now,
      amended_by: userId,
      updated_at: now,
    })
    .eq('id', id)
    .eq('status', 'issued')
    .eq('amendment_number', previousNumber)
    .select()
    .maybeSingle()

  if (updateError || !saved) {
    await service.from('invoice_versions').delete().eq('invoice_id', id).eq('amendment_number', previousNumber)
    if (updateError) return dbFail(updateError)
    return fail(409, 'This Invoice was amended after you opened it. Reload the Invoice and try again.')
  }

  // Recheck against everything issued now, in case another Invoice took the same quantity meanwhile.
  const { data: issuedNow } = await service
    .from('invoices')
    .select('id, lines')
    .eq('order_id', current.order_id)
    .eq('status', 'issued')
  const after = buildLineAvailability(order, issuedNow ?? [])
  if (after.some((l) => roundQty(l.invoicedQty) > l.orderedQty)) {
    await service
      .from('invoices')
      .update({
        invoice_date: current.invoice_date,
        lines: current.lines,
        amounts: current.amounts,
        grand_total: current.grand_total,
        invoice_details: current.invoice_details,
        amendment_number: previousNumber,
        amended_at: current.amended_at,
        amended_by: current.amended_by,
        updated_at: current.updated_at,
      })
      .eq('id', id)
    await service.from('invoice_versions').delete().eq('invoice_id', id).eq('amendment_number', previousNumber)
    return fail(409, 'Another Invoice used some of these quantities at the same time. Reopen the amendment and try again.')
  }

  return {
    status: 200,
    body: {
      invoice: saved,
      outstanding: outstandingBalance(saved.grand_total, advanceApplied, paid.total),
    },
  }
}
