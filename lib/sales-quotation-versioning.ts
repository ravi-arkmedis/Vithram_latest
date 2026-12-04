export const SQ_HEADER_FIELDS = [
  'title',
  'sq_number',
  'sq_date',
  'enquiry_date',
  'delivery_date',
  'enquiry_no',
  'no_of_items',
  'payment_terms',
  'total_amount',
  'supplier_name',
  'supplier_address',
  'supplier_contact_person',
  'supplier_contact_no',
  'supplier_email',
  'supplier_gstin',
  'buyer_name',
  'buyer_address',
  'buyer_contact_person',
  'buyer_contact_no',
  'buyer_email',
  'buyer_gstin',
  'buyer_place_of_supply',
  'buyer_kind_attention',
  'delivery_name',
  'delivery_address',
  'delivery_gstin',
  'sq_amount_words',
  'cgst_words',
  'sgst_words',
  'igst_total',
  'cess_total',
  'comments',
  'payment_terms_footer',
  'terms_and_conditions',
  'bank_name',
  'ac_name',
  'ac_number',
  'branch',
  'ifsc_code',
  'micr_code',
  'swift_code',
] as const

export const SQ_ROW_FIELDS = [
  'description',
  'item_id',
  'hsn_code',
  'delivery_date',
  'quantity',
  'unit',
  'rate',
  'cgst_rate',
  'sgst_rate',
  'line_type',
  'master_id',
  'igst_rate',
  'comments',
] as const

export const SQ_EXTRA_CHARGE_FIELDS = [
  'packing_charges',
  'packing_gst_rate',
  'freight_charges',
  'freight_gst_rate',
] as const

const EXTRA_CHARGE_LABELS: Record<(typeof SQ_EXTRA_CHARGE_FIELDS)[number], string> = {
  packing_charges: 'Packing Charges',
  packing_gst_rate: 'Packing GST Rate',
  freight_charges: 'Freight Charges',
  freight_gst_rate: 'Freight GST Rate',
}

const HEADER_LABELS: Record<string, string> = {
  title: 'Reference label',
  sq_number: 'SQ Number',
  sq_date: 'SQ Date',
  enquiry_date: 'Enquiry Date',
  delivery_date: 'Delivery/dispatch Date',
  enquiry_no: 'Enquiry No',
  no_of_items: 'No of Items',
  payment_terms: 'Payment Terms (legacy)',
  total_amount: 'Total Amount',
  supplier_name: 'Supplier Company Name',
  supplier_address: 'Supplier Address',
  supplier_contact_person: 'Supplier Contact Person',
  supplier_contact_no: 'Supplier Contact No',
  supplier_email: 'Supplier Email',
  supplier_gstin: 'Supplier GSTIN',
  buyer_name: 'Buyer Company Name',
  buyer_address: 'Buyer Address',
  buyer_contact_person: 'Buyer Contact Person',
  buyer_contact_no: 'Buyer Contact No',
  buyer_email: 'Buyer Email',
  buyer_gstin: 'Buyer GSTIN',
  buyer_place_of_supply: 'Place of Supply',
  buyer_kind_attention: 'Kind Attention',
  delivery_name: 'Delivery Company Name',
  delivery_address: 'Delivery Address',
  delivery_gstin: 'Delivery GSTIN',
  sq_amount_words: 'SQ Amount (words)',
  cgst_words: 'CGST (words)',
  sgst_words: 'SGST (words)',
  igst_total: 'IGST Total',
  cess_total: 'Cess Total',
  comments: 'Comments',
  payment_terms_footer: 'Payment Terms',
  terms_and_conditions: 'Terms And Conditions',
  bank_name: 'Bank Name',
  ac_name: 'A/C Name',
  ac_number: 'A/C Number',
  branch: 'Branch',
  ifsc_code: 'IFSC Code',
  micr_code: 'MICR Code',
  swift_code: 'SWIFT Code',
}

const ROW_LABELS: Record<string, string> = {
  description: 'Description',
  item_id: 'Item ID',
  hsn_code: 'HSN/SAC Code',
  delivery_date: 'Delivery Date',
  quantity: 'Quantity',
  unit: 'Unit',
  rate: 'Rate',
  cgst_rate: 'CGST Rate',
  sgst_rate: 'SGST Rate',
  line_type: 'Line Item Type',
  master_id: 'Master Item',
  igst_rate: 'IGST Rate',
  comments: 'Comments',
}

export interface SqFieldChange {
  field: string
  label: string
  previous: string
  new: string
}

type Row = Record<string, unknown>

function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v)
}

/** Field-by-field differences between the previous version and the new one. */
export function diffQuotations(
  previous: Row,
  next: Row,
): SqFieldChange[] {
  const changes: SqFieldChange[] = []

  for (const f of SQ_HEADER_FIELDS) {
    const a = str(previous[f])
    const b = str(next[f])
    if (a !== b) changes.push({ field: f, label: HEADER_LABELS[f] ?? f, previous: a, new: b })
  }

  // Extra Charges are only stored for new-style quotations, so they are
  // compared here without being part of SQ_HEADER_FIELDS (which drives inserts).
  for (const f of SQ_EXTRA_CHARGE_FIELDS) {
    const a = str(previous[f])
    const b = str(next[f])
    if (a !== b) changes.push({ field: f, label: EXTRA_CHARGE_LABELS[f], previous: a, new: b })
  }

  const prevTransit = str(previous.transit_insurance)
  const nextTransit = str(next.transit_insurance)
  if (prevTransit !== nextTransit) {
    changes.push({ field: 'transit_insurance', label: 'Transit Insurance', previous: prevTransit, new: nextTransit })
  }
  const attachmentNames = (v: unknown) =>
    (Array.isArray(v) ? (v as Row[]) : []).map((a) => str(a.name)).filter(Boolean).sort().join(', ')
  const prevFiles = attachmentNames(previous.attachments)
  const nextFiles = attachmentNames(next.attachments)
  if (prevFiles !== nextFiles) {
    changes.push({ field: 'attachments', label: 'Attachments', previous: prevFiles, new: nextFiles })
  }

  const prevRows = Array.isArray(previous.rows) ? (previous.rows as Row[]) : []
  const nextRows = Array.isArray(next.rows) ? (next.rows as Row[]) : []
  const max = Math.max(prevRows.length, nextRows.length)
  for (let i = 0; i < max; i++) {
    const p = prevRows[i]
    const n = nextRows[i]
    if (!p) {
      changes.push({ field: `rows.${i}`, label: `Item ${i + 1}`, previous: '(not present)', new: 'Item added' })
      continue
    }
    if (!n) {
      changes.push({ field: `rows.${i}`, label: `Item ${i + 1}`, previous: 'Item present', new: '(removed)' })
      continue
    }
    for (const f of SQ_ROW_FIELDS) {
      const a = str(p[f])
      const b = str(n[f])
      if (a !== b) {
        changes.push({
          field: `rows.${i}.${f}`,
          label: `Item ${i + 1} - ${ROW_LABELS[f] ?? f}`,
          previous: a,
          new: b,
        })
      }
    }
  }

  return changes
}

/** Trims the incoming rows to the known fields and drops fully blank rows. */
export function normaliseRows(rows: unknown[]): Record<string, string>[] {
  return rows
    .map((row) => {
      const r = (row ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of SQ_ROW_FIELDS) out[f] = String(r[f] ?? '')
      return out
    })
    .filter((r) => Object.values(r).some((v) => v.trim() !== ''))
}
