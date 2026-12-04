import { WorkCenterDetail } from '@/components/screens/WorkCenterDetail'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function WorkCenterViewPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <WorkCenterDetail id={id} />
    </PageTransition>
  )
}
