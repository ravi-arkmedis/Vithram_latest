'use client'

import { useParams } from 'next/navigation'
import AssemblyCompletion from '@/components/screens/assembly/AssemblyCompletion'

export default function AssemblyCompletionDetailPage() {
  const { id } = useParams<{ id: string }>()

  return <AssemblyCompletion preselectedOrderId={id} />
}
