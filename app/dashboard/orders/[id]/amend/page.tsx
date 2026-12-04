'use client'

import { Suspense, use } from 'react'
import { NewOrderForm } from '@/components/screens'
import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'

export default function AmendOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'Orders', href: '/dashboard/orders' }, { label: 'Amend OC' }]} />
      <Suspense fallback={null}>
        <NewOrderForm amendOrderId={id} />
      </Suspense>
    </PageTransition>
  )
}
