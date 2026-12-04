'use client'

import { Suspense } from 'react'
import { NewOrderForm } from '@/components/screens'
import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'

export default function NewOrderPage() {
  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'Orders', href: '/dashboard/orders' }, { label: 'Create New Order' }]} />
      <Suspense fallback={null}>
        <NewOrderForm />
      </Suspense>
    </PageTransition>
  )
}
