import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import {
  getItemQcRequired,
  getJoDrawings,
  getJoMaterialSource,
  getVendorAddressText,
} from '@/lib/job-order-server'
import type { JobOrderPrintData } from '@/lib/job-order-print-pdf'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim())

// GET /api/job-orders/[id]/print — the SAVED Job Order as vendor-PDF data. Strictly read-only: nothing is
// released, sent, posted or saved, so printing can be repeated freely.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()

  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .select(`
      *,
      work_orders ( wo_number ),
      orders ( order_number ),
      inventory_items ( item_code, item_name, inventory_uoms ( abbreviation ) )
    `)
    .eq('id', id)
    .maybeSingle()
  if (joErr) return NextResponse.json({ error: joErr.message }, { status: 500 })
  if (!jo) return NextResponse.json({ error: 'Job order not found.' }, { status: 404 })

  const warnings: string[] = []
  const status = text(jo.status) || 'Draft'
  const isCancelled = status.toLowerCase() === 'cancelled'
  const isSent = !!jo.sent_date
  const marking: JobOrderPrintData['marking'] = isCancelled ? 'cancelled' : isSent ? null : 'draft'

  // Vendor address: a sent JO keeps the address it was issued with; an unsent one reads the vendor's current address.
  let vendorAddress: string | null
  if (isSent) {
    vendorAddress = text(jo.vendor_address) || null
    if (!vendorAddress) {
      warnings.push('The vendor address used when this Job Order was sent is not saved (run scripts/183_job_order_print_vendor_address.sql). The address is left blank.')
    }
  } else {
    vendorAddress = await getVendorAddressText(service, jo.vendor_id)
    if (!vendorAddress) warnings.push('The vendor has no address in Vendor Master. The address is left blank.')
  }
  if (!jo.vendor_id) warnings.push('No vendor is linked to this Job Order.')

  // QC Required comes from the component's Item Master. A sent JO keeps what was saved.
  const liveQc = await getItemQcRequired(service, jo.inventory_item_id)
  const savedQc = text(jo.qc_required) || null
  const qcRequired = isSent ? (savedQc ?? liveQc) : (liveQc ?? savedQc)
  if (!qcRequired) warnings.push('QC Required could not be read from the component Item Master. It is left blank.')

  const drawings = (await getJoDrawings(service, id, jo))
    .filter(d => text(d.drawing_no) || text(d.revision_no))
    .map(d => ({ drawing_no: text(d.drawing_no), revision_no: text(d.revision_no) }))
  if (drawings.length === 0) warnings.push('No drawing is saved on this Job Order.')

  const { data: matRows, error: matErr } = await service
    .from('job_order_materials')
    .select('*')
    .eq('job_order_id', id)
    .order('created_at', { ascending: true })
  if (matErr) warnings.push(`Material rows could not be read: ${matErr.message}`)
  let materials = (matRows ?? []).map((m: any) => ({
    material_code: text(m.material_code),
    description: text(m.description),
    heat_batch_no: text(m.heat_batch_no),
    qty: m.qty == null ? null : Number(m.qty),
    uom: text(m.uom),
  }))

  // An unsent JO with no saved material rows yet shows what the confirmed Stores issue will supply.
  if (materials.length === 0 && !isSent && !isCancelled && jo.work_order_id) {
    const source = await getJoMaterialSource(service, {
      workOrderId: jo.work_order_id,
      operationId: jo.work_order_operation_id ?? null,
      excludeJoId: id,
    })
    if (source.error) warnings.push(source.error)
    if (source.normal_first_jo) {
      materials = source.rows.map(r => ({
        material_code: text(r.material_code),
        description: text(r.description),
        heat_batch_no: text(r.heat_batch_no),
        qty: r.qty == null ? null : Number(r.qty),
        uom: text(r.uom),
      }))
      if (source.missing.length > 0) {
        warnings.push(`Planned material has no confirmed Stores issue: ${source.missing.map(m => m.item_code ?? m.item_name ?? 'item').join(', ')}.`)
      }
    }
  }

  const print: JobOrderPrintData = {
    joNumber: text(jo.jo_number),
    joDate: jo.jo_date ?? null,
    status,
    marking,
    sentDate: jo.sent_date ?? null,
    expectedReturnDate: jo.expected_return_date ?? null,
    vendorName: text(jo.vendor_name),
    vendorAddress: vendorAddress ?? '',
    contactPerson: text(jo.contact_person),
    phone: text(jo.phone),
    email: text(jo.email),
    workOrderNo: text(jo.work_orders?.wo_number),
    customerOrderNo: text(jo.customer_order_no ?? jo.orders?.order_number),
    componentCode: text(jo.component_code ?? jo.inventory_items?.item_code),
    componentName: text(jo.component_name ?? jo.inventory_items?.item_name),
    joQty: jo.job_order_qty == null ? null : Number(jo.job_order_qty),
    uom: text(jo.uom ?? jo.inventory_items?.inventory_uoms?.abbreviation),
    operationCode: text(jo.operation_code),
    operationName: text(jo.operation_name),
    vendorWorkCentre: text(jo.vendor_work_centre),
    operationDescription: text(jo.operation_description),
    drawings,
    materials,
    specialInstructions: text(jo.special_instructions),
    rateReference: text(jo.rate_reference_po_no),
    transportTerms: text(jo.transport_terms),
    paymentTerms: text(jo.payment_terms),
    qcRequired: qcRequired ?? '',
  }

  return NextResponse.json({ print, warnings })
}
