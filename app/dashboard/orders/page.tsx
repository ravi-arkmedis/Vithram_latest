import { Suspense } from 'react'
import { ConsolidatedOrderScreen } from '@/components/screens/ConsolidatedOrderScreen'
import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'

export default function OrdersPage() {
  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'Orders' }]} />
      <Suspense fallback={null}>
        <ConsolidatedOrderScreen />
      </Suspense>
    </PageTransition>
  )
}
