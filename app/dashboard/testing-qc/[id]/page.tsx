'use client'

import { useParams, useRouter } from 'next/navigation'
import TestingQCDetail from '@/components/screens/testing/TestingQCDetail'

export default function TestingQCDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()

  return (
    <TestingQCDetail
      orderId={id}
      onBack={() => router.push('/dashboard/testing-qc')}
    />
  )
}
