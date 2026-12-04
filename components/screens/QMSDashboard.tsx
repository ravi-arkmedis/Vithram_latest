'use client'

import React from 'react'
import { useQuality } from '@/lib/hooks'
import { useUser } from '@/context/UserContext'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { StatusBadge } from '@/components/shared'
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react'

export function QMSDashboard() {
  const { qmsRecords, updateRecordStatus, getQualityMetrics, getRecordsByType } = useQuality()
  const { currentUser } = useUser()
  const [activeType, setActiveType] = React.useState<'ncr' | 'afr' | 'dar' | 'capa' | 'calibration'>('ncr')

  const metrics = getQualityMetrics(currentUser.role === 'owner' ? undefined : currentUser.department)
  const recordsByType = getRecordsByType(activeType)

  const severityColor: Record<string, string> = {
    critical: 'bg-red-100 text-red-800',
    high: 'bg-orange-100 text-orange-800',
    medium: 'bg-yellow-100 text-yellow-800',
    low: 'bg-blue-100 text-blue-800'
  }

  const typeLabels: Record<string, string> = {
    ncr: 'Non-Conformance Report',
    afr: 'Acknowledgement of Field Report',
    dar: 'Design Analysis Report',
    capa: 'Corrective Action Plan',
    calibration: 'Calibration'
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Quality Management System</h1>
        <p className="text-slate-600 mt-2">Monitor and manage quality records and issues</p>
      </div>

      {/* Quality Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <Card className="p-6">
          <p className="text-sm font-medium text-slate-600">Total Issues</p>
          <p className="text-3xl font-bold mt-2">{metrics.total}</p>
        </Card>
        <Card className="p-6 bg-red-50 border-red-200">
          <p className="text-sm font-medium text-slate-600">Critical</p>
          <p className="text-3xl font-bold mt-2 text-red-600">{metrics.critical}</p>
        </Card>
        <Card className="p-6 bg-orange-50 border-orange-200">
          <p className="text-sm font-medium text-slate-600">High</p>
          <p className="text-3xl font-bold mt-2 text-orange-600">{metrics.high}</p>
        </Card>
        <Card className="p-6 bg-green-50 border-green-200">
          <p className="text-sm font-medium text-slate-600">Resolved</p>
          <p className="text-3xl font-bold mt-2 text-green-600">{metrics.resolved}</p>
        </Card>
        <Card className="p-6">
          <p className="text-sm font-medium text-slate-600">Overdue Calibration</p>
          <p className="text-3xl font-bold mt-2">{metrics.calibrationOverdue}</p>
        </Card>
      </div>

      {/* Record Type Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {(['ncr', 'afr', 'dar', 'capa', 'calibration'] as const).map(type => (
          <button
            key={type}
            onClick={() => setActiveType(type)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              activeType === type
                ? 'bg-blue-500 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {typeLabels[type]}
          </button>
        ))}
      </div>

      {/* Records List */}
      <Card className="p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-4">{typeLabels[activeType]}</h3>
        <div className="space-y-3">
          {recordsByType.length === 0 ? (
            <p className="text-slate-500 text-center py-8">No records of this type</p>
          ) : (
            recordsByType.map(record => (
              <div key={record.id} className="border rounded-lg p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1">
                    <p className="font-semibold text-slate-900">{record.recordNumber}</p>
                    <p className="text-sm text-slate-600">{record.description}</p>
                  </div>
                  <div className="flex gap-2">
                    <Badge className={severityColor[record.severity]}>
                      {record.severity}
                    </Badge>
                    <StatusBadge status={record.status} />
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs mb-3 py-2 border-t">
                  <div>
                    <span className="text-slate-500">Department:</span> {record.department}
                  </div>
                  <div>
                    <span className="text-slate-500">Detected:</span> {record.detectedDate.toLocaleDateString()}
                  </div>
                  <div>
                    <span className="text-slate-500">Due:</span> {record.dueDate.toLocaleDateString()}
                  </div>
                  <div>
                    <span className="text-slate-500">Assigned to:</span> {record.assignedTo}
                  </div>
                </div>

                {record.rootCause && (
                  <div className="bg-slate-50 p-2 rounded text-sm mb-3">
                    <p className="text-slate-600"><strong>Root Cause:</strong> {record.rootCause}</p>
                  </div>
                )}

                {record.status !== 'closed' && (
                  <div className="flex gap-2 pt-2 border-t">
                    <select 
                      value={record.status}
                      onChange={(e) => updateRecordStatus(record.id, e.target.value as any)}
                      className="flex-1 px-2 py-1 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                    <Button size="sm" variant="outline">View Details</Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  )
}
