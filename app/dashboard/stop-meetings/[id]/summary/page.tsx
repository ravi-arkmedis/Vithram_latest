'use client'

import { useParams } from 'next/navigation'
import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'
import { MeetingSummary } from '@/components/screens/stop-meetings/MeetingSummary'

export default function StopMeetingSummaryPage() {
  const { id } = useParams<{ id: string }>()

  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'STOP Meetings', href: '/dashboard/stop-meetings' }, { label: 'Summary' }]} />
      <MeetingSummary meetingId={id} />
    </PageTransition>
  )
}
