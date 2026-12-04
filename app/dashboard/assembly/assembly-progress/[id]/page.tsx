'use client'

import { useParams } from 'next/navigation'
import AssemblyProgress from '@/components/screens/assembly/AssemblyProgress'

export default function AssemblyProgressDetailPage() {
  const { id } = useParams<{ id: string }>()

  return <AssemblyProgress preselectedOrderId={id} />
}
