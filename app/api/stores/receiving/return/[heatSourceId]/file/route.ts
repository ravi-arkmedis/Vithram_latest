import { NextRequest, NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { SUPPLIER_RETURN_BUCKET } from '@/lib/stores/supplier-return'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET ?mode=view|download : opens the document saved on a supplier return. Read-only; creates no transaction of any kind.
// The storage path always comes from the saved return row, never from the request.
export async function GET(req: NextRequest, { params }: { params: Promise<{ heatSourceId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { heatSourceId } = await params
  if (!UUID.test(heatSourceId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const { data: ret } = await service
    .from('stores_supplier_returns')
    .select('*')
    .eq('heat_source_id', heatSourceId)
    .maybeSingle()
  if (!ret) return NextResponse.json({ error: 'No supplier return is saved for this heat.' }, { status: 404 })

  // Default: the current document. History links ask for the original recording or one side of a saved correction.
  let filePath: string | null = ret.file_path ?? null
  let fileName: string | null = ret.file_name ?? null
  const correctionId = req.nextUrl.searchParams.get('correction')
  if (correctionId) {
    const side = req.nextUrl.searchParams.get('side') === 'new' ? 'new' : 'previous'
    if (!UUID.test(correctionId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    const { data: corr } = await service
      .from('stores_supplier_return_corrections')
      .select('previous_file_path, previous_file_name, new_file_path, new_file_name')
      .eq('id', correctionId)
      .eq('return_id', ret.id)
      .maybeSingle()
    filePath = side === 'new' ? (corr?.new_file_path ?? null) : (corr?.previous_file_path ?? null)
    fileName = side === 'new' ? (corr?.new_file_name ?? null) : (corr?.previous_file_name ?? null)
  } else if (req.nextUrl.searchParams.get('original') === '1') {
    filePath = ret.original_file_path ?? null
    fileName = ret.original_file_name ?? null
  }
  if (!filePath) return NextResponse.json({ error: 'This supplier return has no attached document.' }, { status: 404 })

  const download = req.nextUrl.searchParams.get('mode') === 'download'
  const { data, error } = await service.storage
    .from(SUPPLIER_RETURN_BUCKET)
    .createSignedUrl(filePath, 60, download ? { download: fileName ?? true } : undefined)
  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: error?.message ?? 'Could not open the document.' }, { status: 500 })
  }
  return NextResponse.redirect(data.signedUrl)
}
