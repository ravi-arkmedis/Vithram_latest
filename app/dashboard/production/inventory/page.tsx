import { InventoryDashboard } from '@/components/screens/Phase2/InventoryDashboard'
import { PageTransition } from '@/components/shared/PageTransition'

export default function InventoryPage() {
  return (
    <PageTransition>
      <InventoryDashboard />
    </PageTransition>
  )
}
