import { NextRequest, NextResponse } from 'next/server'
import { RMT_REPORT_BUCKET } from '@/lib/qc/raw-material-testing'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET ?mode=view|download : opens the saved report file. Read-only; creates no transaction of any kind.
// The storage path always comes from the saved report row, never from the request.
export async function GET(req: NextRequest, { params }: { params: Promise<{ lineId: string; reportId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId, reportId } = await params
  if (!UUID_RE.test(lineId) || !UUID_RE.test(reportId)) {
    return NextResponse.json({ error: 'Invalid report.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data: report } = await service
    .from('rmt_reports')
    .select('file_path, file_name')
    .eq('id', reportId)
    .eq('grn_line_item_id', lineId)
    .maybeSingle()
  if (!report?.file_path) return NextResponse.json({ error: 'This report has no saved file.' }, { status: 404 })

  const download = req.nextUrl.searchParams.get('mode') === 'download'
  const { data, error } = await service.storage
    .from(RMT_REPORT_BUCKET)
    .createSignedUrl(report.file_path, 60, download ? { download: report.file_name ?? true } : undefined)
  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: error?.message ?? 'Could not open the file.' }, { status: 500 })
  }
  return NextResponse.redirect(data.signedUrl)
}
