import { Suspense } from 'react'
import { RoutingMasterNew } from '@/components/screens/Phase2/RoutingMasterNew'
import { PageTransition } from '@/components/shared/PageTransition'

export default function RoutingMasterNewPage() {
  return (
    <PageTransition>
      <Suspense fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-400">
          Loading…
        </div>
      }>
        <RoutingMasterNew />
      </Suspense>
    </PageTransition>
  )
}
