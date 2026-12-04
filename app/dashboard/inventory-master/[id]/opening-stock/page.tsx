import { EnterOpeningStockForm } from '@/components/screens/Phase2/inventory/EnterOpeningStockForm'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function OpeningStockPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <EnterOpeningStockForm itemId={id} />
    </PageTransition>
  )
}
