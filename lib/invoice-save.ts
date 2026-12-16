import { validateInvoiceUniqueIdentifiers } from './invoice-uniqueness'
// Shared create / update logic for Invoices. Used by POST /api/invoices and
// PUT /api/invoices/[id] so the "new" and "resume draft" paths behave identically.

import {
  INVOICE_NUMBER_MAX_LENGTH,
  amountPayable,
  buildLineAvailability,
  checkAdvancePaid,
  computeInvoice,
  defaultInvoiceDetails,
  defaultInvoicePricing,
  normalizeInvoiceCreationMode,
  normalizeInvoiceNumberingMode,
  readStoredInvoiceDetails,
  roundQty,
  sanitizeInvoiceDetails,
  sanitizeInvoicePricing,
  savedInvoicePricing,
  validateInvoiceDetails,
  validateInvoiceLines,
  validateInvoicePricing,
  validateSerialNumbers,
  type InvoiceLineInput,
} from './invoice-calc'
import {
  INVOICE_TABLE_MISSING_MESSAGE,
  describeInvoiceDbError,
  findInvoiceNumberClash,
  generateAutomaticInvoiceNumber,
  isMissingInvoiceTable,
  loadOrderAvailability,
} from './invoice-server'

export interface SaveResult {
  status: number
  body: Record<string, unknown>
}

const fail = (status: number, error: string, extra: Record<string, unknown> = {}): SaveResult => ({
  status,
  body: { error, ...extra },
})

const dbFail = (error: { code?: string; message?: string }): SaveResult => {
  const d = describeInvoiceDbError(error)
  return fail(d.status, d.message)
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function parseLines(raw: unknown): InvoiceLineInput[] {
  if (!Array.isArray(raw)) return []
  const out: InvoiceLineInput[] = []
  for (const r of raw as any[]) {
    const idx = Number(r?.ocLineIndex)
    const qty = Number.parseFloat(String(r?.quantity ?? ''))
    if (!Number.isInteger(idx) || idx < 0 || !Number.isFinite(qty) || qty <= 0) continue
    out.push({ ocLineIndex: idx, quantity: qty })
  }
  return out
}

/** Pump Sr No per OC line: [{ ocLineIndex, serialNumbers: string[] }]. */
export function parseSerials(raw: unknown): Map<number, string[]> {
  const out = new Map<number, string[]>()
  if (!Array.isArray(raw)) return out
  for (const r of raw as any[]) {
    const idx = Number(r?.ocLineIndex)
    if (!Number.isInteger(idx) || idx < 0 || !Array.isArray(r?.serialNumbers)) continue
    out.set(
      idx,
      (r.serialNumbers as unknown[]).slice(0, 1000).map((s) => String(s ?? '').trim().slice(0, 100)),
    )
  }
  return out
}

export function withSerials(selected: InvoiceLineInput[], serials: Map<number, string[]>): InvoiceLineInput[] {
  return selected.map((s) => ({ ...s, serialNumbers: serials.get(s.ocLineIndex) ?? [] }))
}

function ocSnapshot(order: Record<string, any>) {
  return {
    order_number: order.order_number ?? null,
    oc_date: order.created_at ?? null,
    customer_name: order.customer_name ?? null,
    customer_code: order.customer_code ?? null,
    contact_person: order.contact_person ?? null,
    mobile_number: order.mobile_number ?? null,
    email: order.email ?? null,
    gst_number: order.gst_number ?? null,
    pan_number: order.pan_number ?? null,
    billing_address: order.billing_address ?? null,
    shipping_address: order.shipping_address ?? null,
    state: order.state ?? null,
    country: order.country ?? null,
    pincode: order.pincode ?? null,
    customer_po_number: order.customer_po_number ?? null,
    po_date: order.po_date ?? null,
    payment_terms: order.payment_terms ?? null,
    credit_days: order.credit_days ?? null,
    currency: order.currency ?? null,
    quotation_number: order.quotation_number ?? null,
  }
}

async function findByRequestKey(service: any, requestKey: string): Promise<Record<string, any> | null> {
  const { data } = await service.from('invoices').select('*').eq('request_key', requestKey).maybeSingle()
  return data ?? null
}

export async function saveInvoice(
  service: any,
  userId: string,
  body: any,
  existingId?: string,
): Promise<SaveResult> {
  const action: 'draft' | 'issue' = body?.action === 'issue' ? 'issue' : 'draft'
  const requestKey = String(body?.requestKey ?? '').trim().slice(0, 100) || null

  // A repeated submit of the same creation request returns the Invoice it already created.
  if (action === 'issue' && requestKey) {
    const already = await findByRequestKey(service, requestKey)
    if (already && already.status === 'issued') return { status: 200, body: { invoice: already, duplicate: true } }
  }

  let existing: Record<string, any> | null = null
  if (existingId) {
    const { data, error } = await service.from('invoices').select('*').eq('id', existingId).maybeSingle()
    if (error) return dbFail(error)
    if (!data) return fail(404, 'Invoice not found.')
    if (data.status === 'issued') {
      return fail(409, 'This Invoice has already been created. Its Invoice Number, numbering mode and source OC are locked.')
    }
    existing = data
  }

  // The source OC and creation mode of a saved draft never change.
  const orderId = existing ? String(existing.order_id) : String(body?.orderId ?? '').trim()
  if (!orderId) return fail(400, 'Every Invoice must be prepared from a saved OC.')
  const creationMode = existing ? existing.creation_mode : normalizeInvoiceCreationMode(body?.mode)

  const numberingMode = normalizeInvoiceNumberingMode(body?.numberingMode)
  const manualNumber = String(body?.manualInvoiceNumber ?? '').trim()
  if (manualNumber.length > INVOICE_NUMBER_MAX_LENGTH) {
    return fail(400, `Invoice Number must be ${INVOICE_NUMBER_MAX_LENGTH} characters or fewer.`)
  }
  const rawDate = String(body?.invoiceDate ?? '').trim()
  const invoiceDate = DATE_RE.test(rawDate) ? rawDate : null

  const loaded = await loadOrderAvailability(service, orderId)
  if ('error' in loaded) {
    return fail(
      loaded.notFound ? 404 : loaded.error === INVOICE_TABLE_MISSING_MESSAGE ? 503 : 500,
      loaded.error,
    )
  }
  const { order, lines: availability, prior } = loaded

  const remainingTotal = roundQty(availability.reduce((s, l) => s + l.remainingQty, 0))
  if (remainingTotal <= 0) {
    return fail(409, 'Every quantity on this OC has already been invoiced, so no new Invoice can be prepared from it.')
  }

  // Full Invoice / Invoice Remaining Balance always means every remaining quantity.
  const parsed = parseLines(body?.lines)
  const selected: InvoiceLineInput[] = withSerials(
    creationMode === 'full'
      ? availability.filter((l) => l.remainingQty > 0).map((l) => ({ ocLineIndex: l.ocLineIndex, quantity: l.remainingQty }))
      : parsed,
    parseSerials(body?.serials),
  )

  // Logistics values carry over from the OC and stay editable for this Invoice only.
  const details = sanitizeInvoiceDetails(
    body?.details,
    readStoredInvoiceDetails(existing?.invoice_details, defaultInvoiceDetails(order)),
  )

  // Packing / Freight Charges and Round Off are entered per Invoice. Only the first Full Invoice
  // starts from the OC's charge amounts; everything else starts blank. The OC is never changed.
  const pricing = sanitizeInvoicePricing(
    body?.pricing,
    existing
      ? savedInvoicePricing(existing, order)
      : defaultInvoicePricing(order, creationMode === 'full' && loaded.issued.length === 0),
  )

  const now = new Date().toISOString()
  const baseFields = {
    numbering_mode: numberingMode,
    manual_invoice_number: manualNumber || null,
    invoice_date: invoiceDate,
    invoice_details: { ...details, pricing },
    updated_at: now,
  }

  // ── Draft: nothing is issued, no number is generated, no quantity is consumed ──
  if (action === 'draft') {
    const draftLines = selected.filter((s) => availability[s.ocLineIndex])
    const fields = {
      ...baseFields,
      lines: draftLines.map((l) => ({
        ocLineIndex: l.ocLineIndex,
        quantity: roundQty(l.quantity),
        ...(l.serialNumbers?.length ? { serialNumbers: l.serialNumbers } : {}),
      })),
      customer_name: order.customer_name ?? null,
      currency: order.currency ?? null,
    }
    if (existing) {
      const { data, error } = await service
        .from('invoices')
        .update(fields)
        .eq('id', existing.id)
        .eq('status', 'draft')
        .select()
        .maybeSingle()
      if (error) return dbFail(error)
      if (!data) return fail(409, 'This draft has already been created as an Invoice.')
      return { status: 200, body: { invoice: data } }
    }
    const { data, error } = await service
      .from('invoices')
      .insert({
        ...fields,
        order_id: orderId,
        oc_number: order.order_number,
        status: 'draft',
        creation_mode: creationMode,
        invoice_number: null,
        created_by: userId,
      })
      .select()
      .single()
    if (error) return dbFail(error)
    return { status: 201, body: { invoice: data } }
  }

  // ── Final creation ──
  if (!invoiceDate) return fail(400, 'Invoice Date is required to create the Invoice.')
  if (numberingMode === 'manual' && !manualNumber) {
    return fail(400, 'Enter an Invoice Number, or switch Invoice Number to Automatic.')
  }

  // A Full / Remaining Balance preparation must create exactly the quantities the user reviewed.
  // If the balance moved since the screen loaded, stop instead of silently creating a different Invoice.
  if (creationMode === 'full' && Array.isArray(body?.expectedLines)) {
    const expectedLines = parseLines(body.expectedLines)
    const same =
      expectedLines.length === selected.length &&
      selected.every((s) =>
        expectedLines.some((e) => e.ocLineIndex === s.ocLineIndex && roundQty(e.quantity) === roundQty(s.quantity)),
      )
    if (!same) {
      return fail(
        409,
        'The remaining OC quantities changed after this screen was loaded. The balances have been refreshed - review the updated quantities and totals, then create the Invoice again.',
        { code: 'balance_changed' },
      )
    }
  }

  const lineError = validateInvoiceLines(selected, availability)
  if (lineError) return fail(400, lineError)

  const detailsError = validateInvoiceDetails(details, true)
  if (detailsError) return fail(400, detailsError, { field: 'details' })
  const serialError = validateSerialNumbers(selected, order.line_items ?? [])
  if (serialError) return fail(400, serialError, { field: 'serials' })
  const pricingError = validateInvoicePricing(pricing)
  if (pricingError) return fail(400, pricingError, { field: 'pricing' })
  try {
    const conflict = await validateInvoiceUniqueIdentifiers(service, details, selected, existing?.id)
    if (conflict) return fail(409, conflict, { field: 'invoiceIdentifiers' })
  } catch (error) {
    return fail(503, `Could not validate Invoice identifiers: ${error instanceof Error ? error.message : 'retry later'}`)
  }


  if (numberingMode === 'manual') {
    const { clash, error } = await findInvoiceNumberClash(service, manualNumber, existing?.id)
    if (error) return fail(500, error)
    if (clash) {
      return fail(409, `Invoice Number "${manualNumber}" already belongs to another Invoice. Enter a different number.`, {
        field: 'invoiceNumber',
      })
    }
  }

  const computed = computeInvoice(order, selected, availability, prior, pricing)
  if (computed.discountError) return fail(400, computed.discountError)
  const advanceCheck = checkAdvancePaid(details.advancePaid, computed.calc.grandTotal)
  if (advanceCheck.error) return fail(400, advanceCheck.error, { field: 'advance' })
  const advanceApplied = advanceCheck.advance
  const issueFields = {
    ...baseFields,
    status: 'issued',
    lines: computed.lines,
    amounts: {
      ...computed.amounts,
      advanceApplied,
      amountPayable: amountPayable(computed.calc.grandTotal, advanceApplied),
    },
    oc_snapshot: ocSnapshot(order),
    grand_total: computed.calc.grandTotal,
    customer_name: order.customer_name ?? null,
    currency: order.currency ?? null,
    issued_at: now,
    request_key: requestKey,
  }

  let saved: Record<string, any> | null = null
  for (let attempt = 0; attempt < 5 && !saved; attempt++) {
    let finalNumber = manualNumber
    if (numberingMode === 'automatic') {
      const generated = await generateAutomaticInvoiceNumber(service)
      if (!generated.number) return fail(500, generated.error ?? 'Could not generate an Invoice Number.')
      finalNumber = generated.number
    }

    const query = existing
      ? service.from('invoices').update({ ...issueFields, invoice_number: finalNumber }).eq('id', existing.id).eq('status', 'draft')
      : service.from('invoices').insert({
          ...issueFields,
          invoice_number: finalNumber,
          order_id: orderId,
          oc_number: order.order_number,
          creation_mode: creationMode,
          created_by: userId,
        })
    const { data, error } = await query.select().maybeSingle()

    if (!error && data) {
      saved = data
      break
    }
    if (!error && !data) {
      // The draft was finalised by another request in the meantime; never create it twice.
      const current = existing ? (await service.from('invoices').select('*').eq('id', existing.id).maybeSingle()).data : null
      if (current?.status === 'issued' && requestKey && current.request_key === requestKey) {
        return { status: 200, body: { invoice: current, duplicate: true } }
      }
      return fail(409, 'This draft has already been created as an Invoice.')
    }
    if (error.code === '23505') {
      if (requestKey) {
        const raced = await findByRequestKey(service, requestKey)
        if (raced && raced.status === 'issued') return { status: 200, body: { invoice: raced, duplicate: true } }
      }
      if (numberingMode === 'manual') {
        return fail(409, `Invoice Number "${finalNumber}" already belongs to another Invoice. Enter a different number.`, {
          field: 'invoiceNumber',
        })
      }
      continue
    }
    return dbFail(error)
  }
  if (!saved) return fail(500, 'Could not generate a unique Invoice Number. Please try again.')

  // Guard against two Invoices being issued at the same moment for the same quantity.
  const { data: issuedNow } = await service
    .from('invoices')
    .select('id, lines')
    .eq('order_id', orderId)
    .eq('status', 'issued')
  const after = buildLineAvailability(order, issuedNow ?? [])
  const over = after.find((l) => roundQty(l.invoicedQty) > l.orderedQty)
  if (over) {
    if (existing) {
      await service
        .from('invoices')
        .update({
          status: 'draft',
          invoice_number: null,
          amounts: null,
          oc_snapshot: null,
          grand_total: null,
          issued_at: null,
          request_key: null,
        })
        .eq('id', saved.id)
    } else {
      await service.from('invoices').delete().eq('id', saved.id)
    }
    return fail(409, 'Another Invoice was created for this OC at the same time and used some of these quantities. Reopen the form and try again.')
  }

  return { status: existing ? 200 : 201, body: { invoice: saved } }
}

export { isMissingInvoiceTable }
