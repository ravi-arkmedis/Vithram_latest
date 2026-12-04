import { NextRequest, NextResponse } from 'next/server'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension } from '@/lib/po-attachments'
import { requireStoresAccess } from '@/lib/stores/access'
import {
  CORRECTION_REASON_MAX,
  CORRECTION_SETUP_HINT,
  SUPPLIER_RETURN_BUCKET,
  SUPPLIER_RETURN_DOC_REF_MAX,
  SUPPLIER_RETURN_FILE_TYPES,
  validateSupplierReturnFile,
} from '@/lib/stores/supplier-return'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * POST /api/stores/receiving/return/correct
 * Corrects ONLY the Return Date, Return Document Reference and attached document of an already saved supplier return.
 * Heat, GRN, Supplier, Item, quantity, UOM, rejection details and the original recording are never taken from the client
 * and cannot be changed (the database function and a guard trigger enforce this). No stock record is read or written.
 *
 *   { action: 'prepare', heat_source_id, name, size }  -> signed upload target for a new document. Nothing is saved.
 *   { action: 'correct', heat_source_id, request_id, expected_version, return_date, document_reference,
 *     correction_reason, file?: { id, name } | null }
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
    return NextResponse.json({ error: 'The return to correct was not identified. Nothing was changed.' }, { status: 400 })
  }

  if (body.action === 'prepare') {
    const name = String(body.name ?? '')
    const invalid = validateSupplierReturnFile(name, Number(body.size))
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

    const { data: ret } = await service.from('stores_supplier_returns').select('id').eq('heat_source_id', heatSourceId).maybeSingle()
    if (!ret) return NextResponse.json({ error: 'No supplier return is saved for this heat. Nothing was uploaded.' }, { status: 404 })

    const fileId = crypto.randomUUID()
    const path = `${heatSourceId}/${fileId}.${attachmentExtension(name)}`
    const { data, error } = await service.storage.from(SUPPLIER_RETURN_BUCKET).createSignedUploadUrl(path)
    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? 'Could not start the upload.' }, { status: 500 })
    }
    return NextResponse.json({ fileId, path, token: data.token })
  }

  if (body.action !== 'correct') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const requestId = typeof body.request_id === 'string' ? body.request_id : ''
  const expectedVersion = Number(body.expected_version)
  const returnDate = typeof body.return_date === 'string' ? body.return_date : ''
  const documentReference = typeof body.document_reference === 'string' ? body.document_reference.trim() : ''
  const reason = typeof body.correction_reason === 'string' ? body.correction_reason.trim() : ''

  if (!UUID.test(requestId) || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
    return NextResponse.json({ error: 'Invalid request. Nothing was changed.' }, { status: 400 })
  }
  if (!ISO_DATE.test(returnDate) || Number.isNaN(new Date(`${returnDate}T00:00:00Z`).getTime())) {
    return NextResponse.json({ error: 'Enter a valid Return Date. Nothing was changed.' }, { status: 400 })
  }
  if (!documentReference) {
    return NextResponse.json({ error: 'Enter the Return Document Reference. Nothing was changed.' }, { status: 400 })
  }
  if (documentReference.length > SUPPLIER_RETURN_DOC_REF_MAX) {
    return NextResponse.json(
      { error: `Return Document Reference can be at most ${SUPPLIER_RETURN_DOC_REF_MAX} characters. Nothing was changed.` },
      { status: 400 },
    )
  }
  if (!reason) return NextResponse.json({ error: 'Enter the Correction Reason. Nothing was changed.' }, { status: 400 })
  if (reason.length > CORRECTION_REASON_MAX) {
    return NextResponse.json({ error: `Correction Reason can be at most ${CORRECTION_REASON_MAX} characters. Nothing was changed.` }, { status: 400 })
  }

  // A new document must really be stored in the bucket before the return can reference it.
  let filePayload: { path: string; name: string; size: number; type: string } | null = null
  if (body.file) {
    const fileId = String(body.file.id ?? '')
    const name = String(body.file.name ?? '')
    const ext = attachmentExtension(name)
    if (!UUID.test(fileId) || !SUPPLIER_RETURN_FILE_TYPES[ext]) {
      return NextResponse.json({ error: 'Invalid upload. Nothing was changed.' }, { status: 400 })
    }
    const path = `${heatSourceId}/${fileId}.${ext}`
    const { data: found, error: listError } = await service.storage.from(SUPPLIER_RETURN_BUCKET).list(heatSourceId, { search: fileId, limit: 5 })
    const stored = found?.find(o => o.name === `${fileId}.${ext}`)
    if (listError || !stored) {
      return NextResponse.json({ error: 'The document was not saved. Please try uploading it again. Nothing was changed.' }, { status: 400 })
    }
    const size = Number((stored.metadata as { size?: number } | null)?.size ?? 0)
    if (!size || size > PO_ATTACHMENT_MAX_BYTES) {
      await service.storage.from(SUPPLIER_RETURN_BUCKET).remove([path])
      return NextResponse.json({ error: `"${name}" is empty or larger than 20 MB. Nothing was changed.` }, { status: 400 })
    }
    filePayload = { path, name, size, type: SUPPLIER_RETURN_FILE_TYPES[ext] }
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('stores_correct_supplier_return', {
    p_heat_source_id: heatSourceId,
    p_expected_version: expectedVersion,
    p_request_id: requestId,
    p_return_date: returnDate,
    p_document_ref: documentReference,
    p_file: filePayload,
    p_reason: reason,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    // The transaction rolled back, so a freshly uploaded file is not referenced by anything. Replaced files are never deleted.
    if (filePayload) await service.storage.from(SUPPLIER_RETURN_BUCKET).remove([filePayload.path])
    if (isMissingObject(error) || /stores_correct_supplier_return|stores_supplier_return_corrections|could not find the function/i.test(error.message)) {
      return NextResponse.json({ error: CORRECTION_SETUP_HINT, setup_required: true }, { status: 500 })
    }
    if (/STALE_CORRECTION/.test(error.message)) {
      return NextResponse.json({ error: error.message.replace(/^[\s\S]*?STALE_CORRECTION:\s*/, ''), stale: true }, { status: 409 })
    }
    if (/NO_CHANGE/.test(error.message)) {
      return NextResponse.json({ error: error.message.replace(/^[\s\S]*?NO_CHANGE:\s*/, ''), no_change: true }, { status: 400 })
    }
    if (/RETURN_NOT_FOUND/.test(error.message)) {
      return NextResponse.json({ error: error.message.replace(/^[\s\S]*?RETURN_NOT_FOUND:\s*/, '') }, { status: 404 })
    }
    return NextResponse.json({ error: error.message }, { status: 409 })
  }

  if (data?.already_applied) {
    if (filePayload && data.file_path !== filePayload.path) {
      await service.storage.from(SUPPLIER_RETURN_BUCKET).remove([filePayload.path])
    }
    return NextResponse.json({ ok: true, already_applied: true, result: data })
  }

  return NextResponse.json({ ok: true, result: data })
}
