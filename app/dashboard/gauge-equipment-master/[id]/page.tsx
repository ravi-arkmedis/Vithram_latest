import { GaugeEquipmentDetail } from '@/components/screens/GaugeEquipmentDetail'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function GaugeEquipmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <GaugeEquipmentDetail id={id} />
    </PageTransition>
  )
}
