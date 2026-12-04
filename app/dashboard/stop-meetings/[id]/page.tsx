'use client'

import { useParams } from 'next/navigation'
import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'
import { MeetingRunScreen } from '@/components/screens/stop-meetings/MeetingRunScreen'

export default function StopMeetingRunPage() {
  const { id } = useParams<{ id: string }>()

  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'STOP Meetings', href: '/dashboard/stop-meetings' }, { label: 'Run' }]} />
      <MeetingRunScreen meetingId={id} />
    </PageTransition>
  )
}
