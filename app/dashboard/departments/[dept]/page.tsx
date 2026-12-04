'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DepartmentTeamTasks } from '@/components/screens'
import { DepartmentOrdersActivities } from '@/components/screens'
import { DepartmentType } from '@/lib/types'
import { Users, CheckSquare, AlertCircle, ArrowLeft, Loader2 } from 'lucide-react'
import { useRouter, useParams } from 'next/navigation'

const DEPARTMENT_INFO: Record<string, { name: string; icon: string; color: string; description: string }> = {
  sales: { name: 'Sales / OC', icon: '📋', color: 'blue', description: 'Order confirmation and sales management' },
  finance: { name: 'Finance', icon: '💰', color: 'green', description: 'Payment processing and financial tracking' },
  engineering: { name: 'Engineering', icon: '🔧', color: 'purple', description: 'Design and technical specifications' },
  planning: { name: 'Planning', icon: '📅', color: 'orange', description: 'Production scheduling and planning' },
  stores: { name: 'Stores', icon: '📦', color: 'red', description: 'Material inventory management' },
  purchase: { name: 'Purchase', icon: '🛒', color: 'indigo', description: 'Supplier management and orders' },
  grn: { name: 'GRN', icon: '📍', color: 'cyan', description: 'Goods receipt and inward management' },
  incoming_qc: { name: 'Incoming QC', icon: '✓', color: 'teal', description: 'Quality check for incoming materials' },
  work_order: { name: 'Work Order', icon: '📝', color: 'slate', description: 'Work order creation and management' },
  assembly: { name: 'Assembly', icon: '⚙️', color: 'amber', description: 'Manufacturing and assembly operations' },
  testing: { name: 'Testing', icon: '🧪', color: 'lime', description: 'Product testing and validation' },
  final_qc: { name: 'Final QC', icon: '🎯', color: 'pink', description: 'Final quality inspection' },
  dispatch: { name: 'Dispatch', icon: '🚚', color: 'yellow', description: 'Shipping and dispatch' },
  accounts: { name: 'Accounts', icon: '📊', color: 'violet', description: 'Final payment and accounting' },
  qms: { name: 'QMS', icon: '📋', color: 'rose', description: 'Quality management system' },
}

interface Member {
  id: string
  name: string
  email: string
  role: string
  department: string
}

interface ChecklistStats {
  total: number
  completed: number
  pending: number
}

export default function DepartmentPage() {
  const router = useRouter()
  const params = useParams()
  const dept = (params.dept as string)
  const deptInfo = DEPARTMENT_INFO[dept] || { name: dept, icon: '📂', color: 'gray', description: 'Department' }

  const [members, setMembers] = React.useState<Member[]>([])
  const [membersLoading, setMembersLoading] = React.useState(true)
  const [stats, setStats] = React.useState<ChecklistStats>({ total: 0, completed: 0, pending: 0 })
  const [statsLoading, setStatsLoading] = React.useState(true)

  // Fetch real team members for this department
  React.useEffect(() => {
    setMembersLoading(true)
    fetch(`/api/departments/members?department=${dept}`)
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (json?.members) setMembers(json.members)
      })
      .catch(() => {})
      .finally(() => setMembersLoading(false))
  }, [dept])

  // Fetch checklist stats for this department across all orders
  React.useEffect(() => {
    setStatsLoading(true)
    fetch('/api/orders')
      .then(r => r.ok ? r.json() : null)
      .then(async (json) => {
        if (!json?.orders || json.orders.length === 0) {
          setStats({ total: 0, completed: 0, pending: 0 })
          return
        }
        // Fetch only the most recent 10 orders to keep it fast
        const recentOrders = json.orders.slice(0, 10)
        let total = 0, completed = 0
        await Promise.all(
          recentOrders.map(async (order: any) => {
            const res = await fetch(`/api/orders/${order.id}`)
            if (!res.ok) return
            const data = await res.json()
            const deptChecklists = (data.checklists || []).filter((c: any) => c.department === dept)
            total += deptChecklists.length
            completed += deptChecklists.filter((c: any) => c.completed).length
          })
        )
        setStats({ total, completed, pending: total - completed })
      })
      .catch(() => {})
      .finally(() => setStatsLoading(false))
  }, [dept])

  return (
    <div className="space-y-6">
      {/* Back Button */}
      <Button variant="outline" onClick={() => router.back()} className="gap-1">
        <ArrowLeft className="w-4 h-4" />
        Back
      </Button>

      {/* Department Header */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white p-8 rounded-lg">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="text-5xl">{deptInfo.icon}</div>
            <div>
              <h1 className="text-4xl font-bold">{deptInfo.name}</h1>
              <p className="text-slate-300 mt-2">{deptInfo.description}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-6 bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-blue-700">Team Members</p>
              {membersLoading ? (
                <Loader2 className="w-5 h-5 animate-spin text-blue-400 mt-2" />
              ) : (
                <p className="text-3xl font-bold text-blue-900 mt-2">{members.length}</p>
              )}
            </div>
            <Users className="w-12 h-12 text-blue-300" />
          </div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-green-50 to-green-100 border-green-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-green-700">Completed Tasks</p>
              {statsLoading ? (
                <Loader2 className="w-5 h-5 animate-spin text-green-400 mt-2" />
              ) : (
                <p className="text-3xl font-bold text-green-900 mt-2">{stats.completed}</p>
              )}
            </div>
            <CheckSquare className="w-12 h-12 text-green-300" />
          </div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-amber-50 to-amber-100 border-amber-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-amber-700">Pending Tasks</p>
              {statsLoading ? (
                <Loader2 className="w-5 h-5 animate-spin text-amber-400 mt-2" />
              ) : (
                <p className="text-3xl font-bold text-amber-900 mt-2">{stats.pending}</p>
              )}
            </div>
            <AlertCircle className="w-12 h-12 text-amber-300" />
          </div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-purple-50 to-purple-100 border-purple-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-purple-700">Total Checklist Items</p>
              {statsLoading ? (
                <Loader2 className="w-5 h-5 animate-spin text-purple-400 mt-2" />
              ) : (
                <p className="text-3xl font-bold text-purple-900 mt-2">{stats.total}</p>
              )}
            </div>
            <CheckSquare className="w-12 h-12 text-purple-300" />
          </div>
        </Card>
      </div>

      {/* Team Members */}
      <Card className="p-6">
        <h2 className="text-xl font-bold text-slate-900 mb-4">Team Members</h2>
        {membersLoading ? (
          <div className="flex items-center gap-2 text-slate-500 py-4">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">Loading team members...</span>
          </div>
        ) : members.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">No team members assigned to this department yet. Add users in Admin Settings.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {members.map(member => (
              <div key={member.id} className="p-4 border border-slate-200 rounded-lg hover:shadow-md transition-shadow">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-white flex items-center justify-center font-bold text-sm">
                    {member.name?.charAt(0)?.toUpperCase() || '?'}
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">{member.name}</p>
                    <p className="text-xs text-slate-500">{member.role}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-500 truncate">{member.email}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Tabs for Orders/Activities and Team Tasks */}
      <Tabs defaultValue="orders" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="orders">Order Activities</TabsTrigger>
          <TabsTrigger value="tasks">Team Tasks</TabsTrigger>
        </TabsList>

        <TabsContent value="orders" className="space-y-4 mt-6">
          <DepartmentOrdersActivities />
        </TabsContent>

        <TabsContent value="tasks" className="space-y-4 mt-6">
          <DepartmentTeamTasks />
        </TabsContent>
      </Tabs>
    </div>
  )
}
