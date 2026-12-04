import { WorkCenterEdit } from '@/components/screens/WorkCenterEdit'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function WorkCenterEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <WorkCenterEdit id={id} />
    </PageTransition>
  )
}
