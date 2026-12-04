import { NextRequest, NextResponse } from 'next/server'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension } from '@/lib/po-attachments'
import { requireStoresAccess } from '@/lib/stores/access'
import {
  SUPPLIER_RETURN_BUCKET,
  SUPPLIER_RETURN_DOC_REF_MAX,
  SUPPLIER_RETURN_FILE_TYPES,
  SUPPLIER_RETURN_SETUP_HINT,
  validateSupplierReturnFile,
} from '@/lib/stores/supplier-return'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * POST /api/stores/receiving/return
 * Records the full physical supplier return of ONE Rejected heat. Quantity, UOM, Supplier, GRN, GRN line and testing record
 * are never taken from the client: the database function reads them from the saved heat and rechecks the current Quality
 * rejection, the dates and any earlier stock receipt or return inside one locked transaction.
 *
 *   { action: 'prepare', heat_source_id, name, size }   -> signed upload target for the optional document. Nothing is saved.
 *   { action: 'record', heat_source_id, return_date, document_reference, file?: { id, name } | null }
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const heatSourceId = typeof body.heat_source_id === 'string' ? body.heat_source_id : ''
  if (!UUID.test(heatSourceId)) {
    return NextResponse.json({ error: 'The heat to return was not identified. Nothing was recorded.' }, { status: 400 })
  }

  if (body.action === 'prepare') {
    const name = String(body.name ?? '')
    const invalid = validateSupplierReturnFile(name, Number(body.size))
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

    // Do not accept an upload for a heat that can no longer be returned (avoids orphaned files).
    const { data: hs } = await service.from('grn_line_heat_sources').select('qc_status').eq('id', heatSourceId).maybeSingle()
    if (!hs || hs.qc_status !== 'Rejected') {
      return NextResponse.json({ error: 'This heat is not currently Rejected. Reload the list. Nothing was uploaded.' }, { status: 409 })
    }

    const fileId = crypto.randomUUID()
    const path = `${heatSourceId}/${fileId}.${attachmentExtension(name)}`
    const { data, error } = await service.storage.from(SUPPLIER_RETURN_BUCKET).createSignedUploadUrl(path)
    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? `Could not start the upload. ${SUPPLIER_RETURN_SETUP_HINT}` }, { status: 500 })
    }
    return NextResponse.json({ fileId, path, token: data.token })
  }

  if (body.action !== 'record') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const returnDate = typeof body.return_date === 'string' ? body.return_date : ''
  const documentReference = typeof body.document_reference === 'string' ? body.document_reference.trim() : ''

  if (!ISO_DATE.test(returnDate) || Number.isNaN(new Date(`${returnDate}T00:00:00Z`).getTime())) {
    return NextResponse.json({ error: 'Enter a valid Return Date. Nothing was recorded.' }, { status: 400 })
  }
  if (!documentReference) {
    return NextResponse.json({ error: 'Enter the Return Document Reference. Nothing was recorded.' }, { status: 400 })
  }
  if (documentReference.length > SUPPLIER_RETURN_DOC_REF_MAX) {
    return NextResponse.json(
      { error: `Return Document Reference can be at most ${SUPPLIER_RETURN_DOC_REF_MAX} characters. Nothing was recorded.` },
      { status: 400 },
    )
  }

  // The optional document must really be stored in the bucket before the return can reference it.
  let filePayload: { path: string; name: string; size: number; type: string } | null = null
  if (body.file) {
    const fileId = String(body.file.id ?? '')
    const name = String(body.file.name ?? '')
    const ext = attachmentExtension(name)
    if (!UUID.test(fileId) || !SUPPLIER_RETURN_FILE_TYPES[ext]) {
      return NextResponse.json({ error: 'Invalid upload. Nothing was recorded.' }, { status: 400 })
    }
    const path = `${heatSourceId}/${fileId}.${ext}`
    const { data: found, error: listError } = await service.storage.from(SUPPLIER_RETURN_BUCKET).list(heatSourceId, { search: fileId, limit: 5 })
    const stored = found?.find(o => o.name === `${fileId}.${ext}`)
    if (listError || !stored) {
      return NextResponse.json({ error: 'The document was not saved. Please try uploading it again. Nothing was recorded.' }, { status: 400 })
    }
    const size = Number((stored.metadata as { size?: number } | null)?.size ?? 0)
    if (!size || size > PO_ATTACHMENT_MAX_BYTES) {
      await service.storage.from(SUPPLIER_RETURN_BUCKET).remove([path])
      return NextResponse.json({ error: `"${name}" is empty or larger than 20 MB. Nothing was recorded.` }, { status: 400 })
    }
    filePayload = { path, name, size, type: SUPPLIER_RETURN_FILE_TYPES[ext] }
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('stores_record_supplier_return', {
    p_heat_source_id: heatSourceId,
    p_return_date: returnDate,
    p_document_ref: documentReference,
    p_file: filePayload,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    if (filePayload) await service.storage.from(SUPPLIER_RETURN_BUCKET).remove([filePayload.path])
    if (isMissingObject(error) || /stores_record_supplier_return|stores_supplier_returns|could not find the function/i.test(error.message)) {
      return NextResponse.json({ error: SUPPLIER_RETURN_SETUP_HINT, setup_required: true }, { status: 500 })
    }
    return NextResponse.json({ error: error.message }, { status: 409 })
  }

  if (data?.already_returned) {
    // Keep the uploaded file only when it is the one already saved on the return (an uncertain retry of the same request).
    if (filePayload && data.file_path !== filePayload.path) {
      await service.storage.from(SUPPLIER_RETURN_BUCKET).remove([filePayload.path])
    }
    return NextResponse.json(
      { error: 'This heat was already returned to the supplier. It was not recorded again.', already_returned: true, result: data },
      { status: 409 },
    )
  }

  return NextResponse.json({ ok: true, result: data })
}
