import { WorkOrderDashboard } from '@/components/screens/Phase2/WorkOrderDashboard'
import { PageTransition } from '@/components/shared/PageTransition'

export default function WorkOrderPage() {
  return (
    <PageTransition>
      <WorkOrderDashboard />
    </PageTransition>
  )
}
