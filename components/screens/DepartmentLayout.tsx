'use client'

import React from 'react'
import { useParams, useRouter } from 'next/navigation'
import { DepartmentType } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ChevronLeft, Users, ClipboardList } from 'lucide-react'

const DEPARTMENT_INFO: Record<DepartmentType, { name: string; icon: string; color: string }> = {
  sales: { name: 'Sales / OC', icon: '📋', color: 'bg-blue-500' },
  finance: { name: 'Finance', icon: '💰', color: 'bg-green-500' },
  engineering: { name: 'Engineering', icon: '🔧', color: 'bg-purple-500' },
  planning: { name: 'Planning', icon: '📅', color: 'bg-orange-500' },
  stores: { name: 'Stores', icon: '📦', color: 'bg-red-500' },
  purchase: { name: 'Purchase', icon: '🛒', color: 'bg-indigo-500' },
  grn: { name: 'GRN', icon: '📍', color: 'bg-cyan-500' },
  incoming_qc: { name: 'Incoming QC', icon: '✓', color: 'bg-teal-500' },
  work_order: { name: 'Work Order', icon: '📝', color: 'bg-slate-500' },
  assembly: { name: 'Assembly', icon: '⚙️', color: 'bg-amber-500' },
  testing: { name: 'Testing', icon: '🧪', color: 'bg-lime-500' },
  final_qc: { name: 'Final QC', icon: '🎯', color: 'bg-pink-500' },
  dispatch: { name: 'Dispatch', icon: '🚚', color: 'bg-yellow-500' },
  accounts: { name: 'Accounts', icon: '📊', color: 'bg-violet-500' },
  qms: { name: 'QMS', icon: '✅', color: 'bg-emerald-500' },
}

interface DepartmentLayoutProps {
  children: React.ReactNode
}

export function DepartmentLayout({ children }: DepartmentLayoutProps) {
  const params = useParams()
  const router = useRouter()
  const dept = (params?.dept as DepartmentType) || 'sales'
  const deptInfo = DEPARTMENT_INFO[dept] || DEPARTMENT_INFO.sales

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => router.back()}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl">{deptInfo.icon}</span>
              <h1 className="text-3xl font-bold text-slate-900">{deptInfo.name}</h1>
            </div>
            <p className="text-slate-600 text-sm mt-1">Department management and operations</p>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <Card className="p-0 border-0 bg-white">
        <div className="flex border-b border-slate-200">
          <button
            onClick={() => router.push(`/dashboard/departments/${dept}/orders`)}
            className="flex items-center gap-2 px-6 py-4 border-b-2 border-transparent hover:border-blue-500 transition-colors"
          >
            <ClipboardList className="w-4 h-4" />
            <span className="font-medium">Order Activities</span>
          </button>
          <button
            onClick={() => router.push(`/dashboard/departments/${dept}/tasks`)}
            className="flex items-center gap-2 px-6 py-4 border-b-2 border-transparent hover:border-blue-500 transition-colors"
          >
            <Users className="w-4 h-4" />
            <span className="font-medium">Team Tasks</span>
          </button>
        </div>
      </Card>

      {/* Content */}
      <div>{children}</div>
    </div>
  )
}
