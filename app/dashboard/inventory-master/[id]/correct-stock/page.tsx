import { CorrectStockForm } from '@/components/screens/Phase2/inventory/CorrectStockForm'
import { PageTransition } from '@/components/shared/PageTransition'

export default async function CorrectStockPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <PageTransition>
      <CorrectStockForm itemId={id} />
    </PageTransition>
  )
}
