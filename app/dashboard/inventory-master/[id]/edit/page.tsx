import { CreateInventoryItemForm } from '@/components/screens/Phase2/CreateInventoryItemForm'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function EditInventoryItemPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <CreateInventoryItemForm itemId={id} />
    </PageTransition>
  )
}
