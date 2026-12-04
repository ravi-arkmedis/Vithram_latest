'use client'

import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'
import { NewMeetingForm } from '@/components/screens/stop-meetings/NewMeetingForm'

export default function NewStopMeetingPage() {
  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'STOP Meetings', href: '/dashboard/stop-meetings' }, { label: 'New' }]} />
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-slate-900">New STOP Meeting</h1>
        <p className="text-slate-500 mt-2">Schedule the daily 15-minute STOP meeting.</p>
      </div>
      <NewMeetingForm />
    </PageTransition>
  )
}
