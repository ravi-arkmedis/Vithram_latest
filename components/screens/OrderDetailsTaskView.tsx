'use client'

import React, { useState } from 'react'
import { CheckCircle2, Clock, AlertCircle } from 'lucide-react'
import { ChecklistComponent } from '@/components/shared/ChecklistComponent'

const DEPARTMENTS = [
  'Sales',
  'Finance',
  'Engineering',
  'Planning',
  'Stores',
  'Purchase',
  'GRN',
  'Incoming QC',
  'Work Order',
  'Assembly',
  'Final QC',
  'Dispatch',
  'Accounts',
]

interface OrderDetailsTaskViewProps {
  orderId: string
  orderNumber: string
  customerName: string
}

export function OrderDetailsTaskView({
  orderId,
  orderNumber,
  customerName,
}: OrderDetailsTaskViewProps) {
  const [activeTab, setActiveTab] = useState(DEPARTMENTS[0])
  const [activityLog, setActivityLog] = useState<any[]>([])

  React.useEffect(() => {
    fetchActivityLog()
  }, [orderId])

  async function fetchActivityLog() {
    try {
      const res = await fetch(`/api/tasks/activity?order_id=${orderId}`)
      const data = await res.json()
      setActivityLog(data.activities || [])
    } catch (err) {
      console.error('[v0] Error fetching activity log:', err)
    }
  }

  return (
    <div className="space-y-6">
      {/* Order Header */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-lg p-6">
        <h2 className="text-2xl font-bold mb-2">{orderNumber}</h2>
        <p className="text-slate-300">{customerName}</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Left: Department Tabs & Checklists */}
        <div className="col-span-2 space-y-4">
          {/* Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            {DEPARTMENTS.map(dept => (
              <button
                key={dept}
                onClick={() => setActiveTab(dept)}
                className={`px-4 py-2 rounded-t-lg font-semibold text-sm transition-all ${
                  activeTab === dept
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {dept}
              </button>
            ))}
          </div>

          {/* Checklist for Selected Tab */}
          <ChecklistComponent
            department={activeTab.toLowerCase().replace(' ', '_')}
            orderId={orderId}
          />
        </div>

        {/* Right: Activity Feed */}
        <div className="space-y-4">
          <div className="bg-slate-50 rounded-lg p-4 border border-slate-200">
            <h3 className="font-bold text-slate-900 mb-4">Activity Log</h3>
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {activityLog.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-4">No activity yet</p>
              ) : (
                activityLog.map((activity, idx) => (
                  <div key={idx} className="border-l-2 border-slate-300 pl-3 pb-3">
                    <div className="flex items-start gap-2">
                      {activity.action === 'status_changed' && (
                        <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5" />
                      )}
                      {activity.action === 'comment_added' && (
                        <Clock className="w-4 h-4 text-blue-500 mt-0.5" />
                      )}
                      {activity.action === 'document_attached' && (
                        <AlertCircle className="w-4 h-4 text-amber-500 mt-0.5" />
                      )}
                      <div className="text-xs">
                        <p className="font-semibold text-slate-900">{activity.description}</p>
                        <p className="text-slate-500 mt-1">{new Date(activity.created_at).toLocaleString()}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Quick Stats */}
          <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-lg p-4 border border-green-200">
            <h4 className="font-semibold text-green-900 mb-3">Order Status</h4>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-green-700">Departments Active</span>
                <span className="font-bold text-green-900">{DEPARTMENTS.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-green-700">Total Activities</span>
                <span className="font-bold text-green-900">{activityLog.length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
