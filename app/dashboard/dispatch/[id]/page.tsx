'use client'

import { useParams, useRouter } from 'next/navigation'
import DispatchOrderDetail from '@/components/screens/dispatch/DispatchOrderDetail'

export default function DispatchOrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()

  return (
    <DispatchOrderDetail
      dispatchId={id}
      onBack={() => router.push('/dashboard/dispatch')}
    />
  )
}
