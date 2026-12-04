import { InventoryItemDetail } from '@/components/screens/Phase2/InventoryItemDetail'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function InventoryItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <InventoryItemDetail slug={id} />
    </PageTransition>
  )
}
