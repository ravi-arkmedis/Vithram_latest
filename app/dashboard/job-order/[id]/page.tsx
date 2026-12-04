'use client'

import { useParams } from 'next/navigation'
import { JobOrderCreateScreen } from '@/components/screens/Phase2/JobOrderCreateScreen'

export default function JobOrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  return <JobOrderCreateScreen jobOrderId={id} />
}
