import { Suspense } from 'react'
import { DefineRoutingOperationsScreen } from '@/components/screens/Phase2/DefineRoutingOperationsScreen'
import { PageTransition } from '@/components/shared/PageTransition'

export const metadata = {
  title: 'Define Routing Operations',
  description: 'Define the operation sequence and resources required to manufacture this component.',
}

export default function DefineRoutingOperationsPage() {
  return (
    <PageTransition>
      <Suspense fallback={
        <div className="min-h-screen bg-white flex items-center justify-center text-sm text-slate-400">
          Loading...
        </div>
      }>
        <DefineRoutingOperationsScreen />
      </Suspense>
    </PageTransition>
  )
}
