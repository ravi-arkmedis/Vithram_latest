'use client'

import { Suspense } from 'react'
import { PurchaseOrderCreateScreen } from '@/components/screens/Phase2/PurchaseOrderCreateScreen'

export default function PurchaseOrderCreatePage() {
  return (
    <Suspense fallback={null}>
      <PurchaseOrderCreateScreen />
    </Suspense>
  )
}
