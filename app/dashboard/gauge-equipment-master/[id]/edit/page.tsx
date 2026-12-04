import { GaugeEquipmentEdit } from '@/components/screens/GaugeEquipmentEdit'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function GaugeEquipmentEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <GaugeEquipmentEdit id={id} />
    </PageTransition>
  )
}
