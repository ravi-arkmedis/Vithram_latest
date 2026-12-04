'use client'

import { PageTransition } from '@/components/shared/PageTransition'
import { MeetingList } from '@/components/screens/stop-meetings/MeetingList'

export default function StopMeetingsPage() {
  return (
    <PageTransition>
      <MeetingList />
    </PageTransition>
  )
}
