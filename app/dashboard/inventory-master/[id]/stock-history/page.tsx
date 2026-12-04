import { StockHistoryScreen } from '@/components/screens/Phase2/inventory/StockHistoryScreen'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function StockHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <StockHistoryScreen itemId={id} />
    </PageTransition>
  )
}
