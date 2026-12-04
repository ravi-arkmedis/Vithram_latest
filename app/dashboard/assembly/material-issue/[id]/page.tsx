'use client'

import { useParams } from 'next/navigation'
import { AssemblyMaterialIssue } from '@/components/screens/assembly/AssemblyMaterialIssue'

export default function MaterialIssueDetailPage() {
  const { id } = useParams<{ id: string }>()

  return <AssemblyMaterialIssue preselectedOrderId={id} />
}
