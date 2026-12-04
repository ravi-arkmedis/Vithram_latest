'use client'

import { useParams, useRouter } from 'next/navigation'
import AssemblyOrderDetail from '@/components/screens/assembly/AssemblyOrderDetail'

export default function ControlTowerOrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()

  return (
    <AssemblyOrderDetail
      orderId={id}
      onBack={() => router.push('/dashboard/assembly/control-tower')}
    />
  )
}
