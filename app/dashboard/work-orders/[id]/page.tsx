import { WorkOrderCreateScreen } from '@/components/screens/Phase2/WorkOrderCreateScreen'

export default async function WorkOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ mode?: string; version?: string }>
}) {
  const { id } = await params
  const { mode, version } = await searchParams
  const parsedVersion = version !== undefined && /^\d+$/.test(version) ? Number(version) : undefined
  const initialMode = mode === 'edit' || mode === 'amend' ? mode : 'view'
  return (
    <WorkOrderCreateScreen
      key={`${id}:${parsedVersion ?? 'current'}`}
      woId={id}
      initialMode={initialMode}
      version={parsedVersion}
    />
  )
}
