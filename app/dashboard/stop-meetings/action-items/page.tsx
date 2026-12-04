'use client'

import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'
import { ActionItemTracker } from '@/components/screens/stop-meetings/ActionItemTracker'

export default function StopMeetingActionItemsPage() {
  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'STOP Meetings', href: '/dashboard/stop-meetings' }, { label: 'Action Items' }]} />
      <ActionItemTracker />
    </PageTransition>
  )
}
