import { Suspense } from 'react'
import { ComponentRoutingMasterNew } from '@/components/screens/Phase2/ComponentRoutingMasterNew'
import { PageTransition } from '@/components/shared/PageTransition'

export default function ComponentRoutingMasterNewPage() {
  return (
    <PageTransition>
      <Suspense fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-400">
          Loading…
        </div>
      }>
        <ComponentRoutingMasterNew />
      </Suspense>
    </PageTransition>
  )
}
