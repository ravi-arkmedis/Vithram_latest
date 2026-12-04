'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { useOrders, useWorkOrders, useQuality, useTasks } from '@/lib/hooks'
import { useUser } from '@/context/UserContext'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusBadge, FilterBar, OrderCard } from '@/components/shared'
import { TrendingUp, AlertCircle, CheckCircle2, Clock, Package, BarChart3, Plus, ListTodo, X } from 'lucide-react'

type MetricModalKey =
  | 'critical'
  | 'total'
  | 'active'
  | 'completed'
  | 'delayed'
  | 'activeWO'
  | 'assembly'
  | 'dispatch'
  | 'quality'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface OwnerControlTowerProps {
  showDepartmentView?: boolean
}

export function OwnerControlTower({ showDepartmentView = false }: OwnerControlTowerProps) {
  const { currentUser } = useUser()
  // Keep legacy hooks — other parts of the app may still use them
  const { orders: _mockOrders, getOrdersByDepartment } = useOrders()
  const { workOrders: _mockWOs, getWorkOrderMetrics: _getMockWOMetrics } = useWorkOrders()
  const { qmsRecords, getQualityMetrics } = useQuality()
  const { tasks: _mockTasks } = useTasks()
  const [filters, setFilters] = React.useState({ status: '', priority: '' })
  const [activeTab, setActiveTab] = React.useState('overview')
  const [showCreateOrder, setShowCreateOrder] = React.useState(false)
  const [activeModal, setActiveModal] = React.useState<MetricModalKey | null>(null)
  const [newOrderData, setNewOrderData] = React.useState({
    customerName: '',
    productCode: '',
    quantity: 1,
    deliveryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  })

  // ── Real data via SWR ──────────────────────────────────────────────────────
  const { data: ordersData } = useSWR('/api/orders', fetcher)
  const { data: woData }     = useSWR('/api/work-orders', fetcher)
  const { data: asmData }    = useSWR('/api/assembly?page_size=200', fetcher)
  const { data: dispData }   = useSWR('/api/dispatch?page_size=200', fetcher)
  const { data: tasksData }  = useSWR('/api/tasks/my-tasks', fetcher)

  const liveOrders:     any[] = ordersData?.orders     ?? []
  const liveWOs:        any[] = woData?.workOrders      ?? []
  const liveAsm:        any[] = asmData?.assemblies     ?? []
  const liveDispatches: any[] = dispData?.dispatches    ?? []
  const liveTasks:      any[] = tasksData?.tasks        ?? []
  const isLoading = !ordersData && !woData

  // ── Metrics derived from live data ────────────────────────────────────────
  const metrics = React.useMemo(() => ({
    total:     liveOrders.length,
    active:    liveOrders.filter(o => ['in_progress', 'In Progress'].includes(o.status)).length,
    completed: liveOrders.filter(o => ['completed', 'Completed'].includes(o.status)).length,
    delayed:   liveOrders.filter(o => ['delayed', 'Delayed'].includes(o.status)).length,
    cancelled: liveOrders.filter(o => ['cancelled', 'Cancelled'].includes(o.status)).length,
    totalRevenue: liveOrders.reduce((s, o) => s + (Number(o.po_value) || 0), 0),
  }), [liveOrders])

  const woMetrics = React.useMemo(() => ({
    total:             liveWOs.length,
    active:            liveWOs.filter(wo => ['In Process', 'Released', 'in_progress'].includes(wo.status)).length,
    averageCompletion: liveAsm.length > 0
      ? liveAsm.reduce((s, a) => s + (Number(a.completion_pct) || 0), 0) / liveAsm.length
      : 0,
  }), [liveWOs, liveAsm])

  const qualityMetrics = getQualityMetrics(showDepartmentView ? currentUser.department : undefined)

  // ── Filter orders for display ─────────────────────────────────────────────
  let displayedOrders: any[] = showDepartmentView
    ? liveOrders.filter(o => {
        const stageMap: Record<string, string[]> = {
          sales: ['sales'], finance: ['finance'], engineering: ['engineering'],
          planning: ['planning'], stores: ['stores'], purchase: ['purchase'],
          grn: ['grn'], incoming_qc: ['incoming_qc'],
          assembly: ['work_order', 'assembly'], final_qc: ['final_qc'],
          dispatch: ['dispatch'],
        }
        const stages = stageMap[currentUser.department?.toLowerCase()] ?? []
        return stages.includes((o.current_stage ?? '').toLowerCase())
      })
    : liveOrders

  if (filters.status)   displayedOrders = displayedOrders.filter(o => o.status?.toLowerCase() === filters.status.toLowerCase())
  if (filters.priority) displayedOrders = displayedOrders.filter(o => (o.delivery_priority ?? o.priority)?.toLowerCase() === filters.priority.toLowerCase())

  const delayedOrders = displayedOrders.filter(o => ['delayed', 'Delayed'].includes(o.status ?? ''))
  const criticalQuality = qmsRecords.filter(q => q.severity === 'critical' && q.status !== 'closed' && (!showDepartmentView || q.department === currentUser.department))
  const activeWOs = liveWOs.filter(wo => ['In Process', 'Released', 'in_progress'].includes(wo.status ?? ''))

  // ── Stage distribution ────────────────────────────────────────────────────
  const stageDistribution = React.useMemo(() => {
    const stages: Record<string, number> = {}
    displayedOrders.forEach(order => {
      const stage = order.current_stage ?? 'unknown'
      stages[stage] = (stages[stage] || 0) + 1
    })
    return stages
  }, [displayedOrders])

  // ── Task insights from live data ──────────────────────────────────────────
  const sortedTasks = React.useMemo(() =>
    [...liveTasks].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    [liveTasks]
  )
  const recentTasks = showDepartmentView
    ? sortedTasks.filter(t => t.department === currentUser.department).slice(0, 5)
    : sortedTasks.slice(0, 5)

  const now = new Date()
  const overdueTasks  = recentTasks.filter(t => t.due_date && new Date(t.due_date) < now && t.status !== 'completed')
  const blockedTasks  = liveTasks.filter(t =>
    t.status === 'blocked' && (!showDepartmentView || t.department === currentUser.department)
  )

  // ── Modal list sources ─────────────────────────────────────────────────────
  const activeOrdersList    = liveOrders.filter(o => ['in_progress', 'In Progress'].includes(o.status))
  const completedOrdersList = liveOrders.filter(o => ['completed', 'Completed'].includes(o.status))
  const activeAssemblies    = liveAsm.filter(a => ['In Progress', 'in_progress'].includes(a.status))
  const activeDispatchesList = liveDispatches.filter(d => !['Delivered', 'Cancelled', 'Closed'].includes(d.status ?? ''))
  const openQualityIssues   = qmsRecords.filter(q => q.status === 'open' && (!showDepartmentView || q.department === currentUser.department))

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          {showDepartmentView ? `${currentUser.department} Dashboard` : 'Owner Control Tower'}
        </h1>
        <p className="text-slate-600 mt-2">
          {showDepartmentView 
            ? `Manage ${currentUser.department} operations and track progress`
            : 'Complete overview of all manufacturing operations'}
        </p>
      </div>

      {/* Quick Actions & Recent Tasks Section */}
      {!showDepartmentView && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Quick Actions */}
          <Card className="p-6 lg:col-span-1">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Quick Actions</h3>
            <div className="space-y-2">
              <Link href="/dashboard/orders/new">
                <Button className="w-full justify-start bg-green-600 hover:bg-green-700">
                  <Plus className="w-4 h-4 mr-2" />
                  Create New Order
                </Button>
              </Link>
              {/* <Button onClick={() => setShowCreateOrder(true)} className="w-full justify-start bg-blue-600 hover:bg-blue-700">
                <Plus className="w-4 h-4 mr-2" />
                Quick Order
              </Button> */}
              <Link href="/dashboard/departments">
                <Button variant="outline" className="w-full justify-start">
                  <Package className="w-4 h-4 mr-2" />
                  View Departments
                </Button>
              </Link>
              <Link href="/dashboard/all-tasks">
                <Button variant="outline" className="w-full justify-start">
                  <ListTodo className="w-4 h-4 mr-2" />
                  All Tasks
                </Button>
              </Link>
            </div>
          </Card>

          {/* Critical Issues Widget */}
          <Card
            className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
            onClick={() => setActiveModal('critical')}
          >
            <h3 className="text-lg font-bold text-slate-900 mb-4">Critical Issues</h3>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {overdueTasks.length > 0 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm font-semibold text-red-700">{overdueTasks.length} Overdue Task(s)</p>
                  <p className="text-xs text-red-600 mt-1">Requires immediate attention</p>
                </div>
              )}
              {blockedTasks.length > 0 && (
                <div className="p-3 bg-orange-50 border border-orange-200 rounded-lg">
                  <p className="text-sm font-semibold text-orange-700">{blockedTasks.length} Blocked Task(s)</p>
                  <p className="text-xs text-orange-600 mt-1">Waiting for dependencies</p>
                </div>
              )}
              {delayedOrders.length > 0 && (
                <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <p className="text-sm font-semibold text-yellow-700">{delayedOrders.length} Delayed Order(s)</p>
                  <p className="text-xs text-yellow-600 mt-1">Behind schedule</p>
                </div>
              )}
              {overdueTasks.length === 0 && blockedTasks.length === 0 && delayedOrders.length === 0 && (
                <div className="p-3 text-center text-green-600">
                  <CheckCircle2 className="w-8 h-8 mx-auto mb-2" />
                  <p className="text-sm font-semibold">All Clear!</p>
                  <p className="text-xs">No critical issues</p>
                </div>
              )}
            </div>
          </Card>

          {/* Recent Tasks */}
          <Card className="p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Recent Tasks</h3>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {recentTasks.length > 0 ? (
                recentTasks.map(task => (
                  <div key={task.id} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50">
                    <p className="text-xs font-semibold text-slate-900 truncate">{task.title}</p>
                    <div className="flex justify-between items-center mt-1">
                      <span className="text-xs text-slate-600">{task.assigned_to_name ?? task.assignedTo ?? '—'}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded ${
                        task.status === 'completed' ? 'bg-green-100 text-green-700' :
                        task.status === 'in_progress' ? 'bg-blue-100 text-blue-700' :
                        task.status === 'blocked' ? 'bg-red-100 text-red-700' :
                        'bg-yellow-100 text-yellow-700'
                      }`}>
                        {task.status === 'in_progress' ? 'In Progress' : task.status}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500 text-center py-4">No tasks yet</p>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Critical Alerts */}
      <div className="space-y-3">
        {delayedOrders.length > 0 && (
          <Card className="p-4 bg-yellow-50 border-yellow-200 border">
            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <h4 className="font-semibold text-yellow-900">{delayedOrders.length} Delayed Orders</h4>
                <p className="text-sm text-yellow-800 mt-1">Orders have exceeded their target completion dates. Immediate action required.</p>
              </div>
              <Button size="sm" variant="outline">View</Button>
            </div>
          </Card>
        )}
        
        {criticalQuality.length > 0 && (
          <Card className="p-4 bg-red-50 border-red-200 border">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <h4 className="font-semibold text-red-900">{criticalQuality.length} Critical Quality Issues</h4>
                <p className="text-sm text-red-800 mt-1">High-severity quality issues require immediate resolution.</p>
              </div>
              <Button size="sm" variant="outline">View</Button>
            </div>
          </Card>
        )}
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card
          className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
          onClick={() => setActiveModal('total')}
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">Total Orders</p>
              <p className="text-3xl font-bold text-slate-900 mt-2">{isLoading ? '—' : metrics.total}</p>
              <p className="text-xs text-slate-500 mt-2">All status states</p>
            </div>
            <Package className="w-8 h-8 text-blue-500 opacity-20" />
          </div>
        </Card>

        <Card
          className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
          onClick={() => setActiveModal('active')}
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">Active Orders</p>
              <p className="text-3xl font-bold text-slate-900 mt-2">{isLoading ? '—' : metrics.active}</p>
              <p className="text-xs text-green-600 mt-2">{metrics.active > 0 ? `${metrics.active} in progress` : 'None active'}</p>
            </div>
            <TrendingUp className="w-8 h-8 text-green-500 opacity-20" />
          </div>
        </Card>

        <Card
          className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
          onClick={() => setActiveModal('completed')}
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">Completed</p>
              <p className="text-3xl font-bold text-slate-900 mt-2">{isLoading ? '—' : metrics.completed}</p>
              <p className="text-xs text-slate-500 mt-2">This month</p>
            </div>
            <CheckCircle2 className="w-8 h-8 text-green-500 opacity-20" />
          </div>
        </Card>

        <Card
          className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
          onClick={() => setActiveModal('delayed')}
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">Delayed</p>
              <p className="text-3xl font-bold text-slate-900 mt-2">{isLoading ? '—' : metrics.delayed}</p>
              <p className="text-xs text-red-600 mt-2">Needs attention</p>
            </div>
            <Clock className="w-8 h-8 text-red-500 opacity-20" />
          </div>
        </Card>
      </div>

      {/* Department/WO Metrics */}
      {!showDepartmentView && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card
            className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
            onClick={() => setActiveModal('activeWO')}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">Active Work Orders</p>
                <p className="text-2xl font-bold text-slate-900 mt-2">{isLoading ? '—' : activeWOs.length}</p>
              </div>
              <CheckCircle2 className="w-6 h-6 text-blue-500 opacity-20" />
            </div>
          </Card>
          <Card
            className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
            onClick={() => setActiveModal('assembly')}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">Assemblies In Progress</p>
                <p className="text-2xl font-bold text-slate-900 mt-2">{isLoading ? '—' : (asmData?.kpis?.in_progress ?? 0)}</p>
              </div>
              <BarChart3 className="w-6 h-6 text-purple-500 opacity-20" />
            </div>
          </Card>
          <Card
            className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
            onClick={() => setActiveModal('dispatch')}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">Active Dispatches</p>
                <p className="text-2xl font-bold text-slate-900 mt-2">{isLoading ? '—' : liveDispatches.filter(d => !['Delivered', 'Cancelled', 'Closed'].includes(d.status ?? '')).length}</p>
              </div>
              <Package className="w-6 h-6 text-green-500 opacity-20" />
            </div>
          </Card>
          <Card
            className="p-6 cursor-pointer hover:shadow-md hover:border-slate-300 transition-shadow"
            onClick={() => setActiveModal('quality')}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">Quality Issues</p>
                <p className="text-2xl font-bold text-slate-900 mt-2">{qualityMetrics.open}</p>
              </div>
              <AlertCircle className="w-6 h-6 text-orange-500 opacity-20" />
            </div>
          </Card>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        {['overview', 'orders', 'stages'].map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 font-medium text-sm transition-colors border-b-2 ${
              activeTab === tab
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Status Distribution */}
          <Card className="p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Status Distribution</h3>
            <div className="space-y-3">
              {['in_progress', 'pending', 'completed', 'delayed', 'cancelled'].map(status => {
                const count = displayedOrders.filter(o => o.status === status as any).length
                const percentage = (count / displayedOrders.length) * 100 || 0
                return (
                  <div key={status}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium text-slate-700">{status.replace('_', ' ')}</span>
                      <span className="text-slate-500">{count}</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2">
                      <div 
                        className={`h-2 rounded-full transition-all ${
                          status === 'in_progress' ? 'bg-blue-500' :
                          status === 'completed' ? 'bg-green-500' :
                          status === 'pending' ? 'bg-yellow-500' :
                          status === 'delayed' ? 'bg-red-500' :
                          'bg-slate-500'
                        }`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>

          {/* Recent Activity */}
          <Card className="p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Recent Updates</h3>
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {displayedOrders.length === 0 && (
                <p className="text-sm text-slate-500 text-center py-4">{isLoading ? 'Loading…' : 'No orders yet'}</p>
              )}
              {displayedOrders.slice(0, 5).map(order => (
                <div key={order.id} className="pb-3 border-b last:border-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-slate-900 text-sm truncate">{order.order_number ?? order.orderNumber}</p>
                      <p className="text-xs text-slate-500">{order.customer_name ?? order.customerName}</p>
                    </div>
                    <StatusBadge status={order.status} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="space-y-4">
          <FilterBar onFilterChange={setFilters} />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {isLoading && displayedOrders.length === 0 && (
              <div className="col-span-3 text-center py-8 text-slate-400">Loading orders…</div>
            )}
            {displayedOrders.slice(0, 12).map(order => (
              <OrderCard
                key={order.id}
                orderNumber={order.order_number ?? order.orderNumber ?? '—'}
                customer={order.customer_name ?? order.customerName ?? '—'}
                product={order.project_name ?? order.productName ?? (order.line_items?.[0]?.product_name) ?? '—'}
                status={order.status}
                priority={order.delivery_priority ?? order.priority ?? 'normal'}
                stage={(order.current_stage ?? order.currentStage ?? '').replace(/_/g, ' ')}
                progress={0}
              />
            ))}
          </div>
          {displayedOrders.length === 0 && (
            <Card className="p-8 text-center">
              <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500">No orders match your filters</p>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'stages' && (
        <Card className="p-6">
          <h3 className="text-lg font-bold text-slate-900 mb-4">Orders by Stage</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {Object.entries(stageDistribution).map(([stage, count]) => (
              <div key={stage} className="text-center p-4 border rounded-lg">
                <p className="text-2xl font-bold text-blue-600">{count}</p>
                <p className="text-xs text-slate-600 mt-2 capitalize">{stage.replace(/_/g, ' ')}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Total Revenue Summary */}
      <Card className="p-6 bg-gradient-to-r from-blue-50 to-blue-100 border-blue-200">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-600">Total Order Value (Current View)</p>
            <p className="text-3xl font-bold text-slate-900 mt-2">
              ₹{displayedOrders.reduce((sum, o) => sum + (Number(o.po_value ?? o.totalValue) || 0), 0).toLocaleString('en-IN')}
            </p>
          </div>
          <BarChart3 className="w-12 h-12 text-blue-400 opacity-30" />
        </div>
      </Card>

      {/* Create Order Modal */}
      {showCreateOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-slate-900">Create New Order</h2>
                <button onClick={() => setShowCreateOrder(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name</label>
                  <input
                    type="text"
                    value={newOrderData.customerName}
                    onChange={(e) => setNewOrderData({ ...newOrderData, customerName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Enter customer name"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Product Code</label>
                  <input
                    type="text"
                    value={newOrderData.productCode}
                    onChange={(e) => setNewOrderData({ ...newOrderData, productCode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Enter product code"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Quantity</label>
                  <input
                    type="number"
                    value={newOrderData.quantity}
                    onChange={(e) => setNewOrderData({ ...newOrderData, quantity: parseInt(e.target.value) || 1 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Enter quantity"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Delivery Date</label>
                  <input
                    type="date"
                    value={newOrderData.deliveryDate.toISOString().split('T')[0]}
                    onChange={(e) => setNewOrderData({ ...newOrderData, deliveryDate: new Date(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                <div className="flex gap-2 pt-4">
                  <Button
                    onClick={() => {
                      console.log('[v0] Creating order:', newOrderData)
                      setShowCreateOrder(false)
                      setNewOrderData({
                        customerName: '',
                        productCode: '',
                        quantity: 1,
                        deliveryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                      })
                    }}
                    className="flex-1 bg-blue-600 hover:bg-blue-700"
                  >
                    Create Order
                  </Button>
                  <Button
                    onClick={() => setShowCreateOrder(false)}
                    variant="outline"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Metric Detail Modal */}
      <Dialog open={activeModal !== null} onOpenChange={(open) => { if (!open) setActiveModal(null) }}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {activeModal === 'critical' && 'Critical Issues'}
              {activeModal === 'total' && 'Total Orders'}
              {activeModal === 'active' && 'Active Orders'}
              {activeModal === 'completed' && 'Completed Orders'}
              {activeModal === 'delayed' && 'Delayed Orders'}
              {activeModal === 'activeWO' && 'Active Work Orders'}
              {activeModal === 'assembly' && 'Assemblies In Progress'}
              {activeModal === 'dispatch' && 'Active Dispatches'}
              {activeModal === 'quality' && 'Open Quality Issues'}
            </DialogTitle>
          </DialogHeader>

          {activeModal === 'critical' && (
            <div className="space-y-3">
              {overdueTasks.length === 0 && blockedTasks.length === 0 && delayedOrders.length === 0 && (
                <p className="text-sm text-slate-500 text-center py-4">No critical issues right now.</p>
              )}
              {overdueTasks.map(task => (
                <div key={`overdue-${task.id}`} className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm font-semibold text-red-800">{task.title}</p>
                  <p className="text-xs text-red-600 mt-1">Overdue — due {task.due_date ? new Date(task.due_date).toLocaleDateString('en-IN') : '—'}</p>
                </div>
              ))}
              {blockedTasks.map(task => (
                <div key={`blocked-${task.id}`} className="p-3 bg-orange-50 border border-orange-200 rounded-lg">
                  <p className="text-sm font-semibold text-orange-800">{task.title}</p>
                  <p className="text-xs text-orange-600 mt-1">Blocked — waiting for dependencies</p>
                </div>
              ))}
              {delayedOrders.map(order => (
                <div key={`delayed-${order.id}`} className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <p className="text-sm font-semibold text-yellow-800">{order.order_number ?? order.orderNumber}</p>
                  <p className="text-xs text-yellow-600 mt-1">Delayed order — {order.customer_name ?? order.customerName}</p>
                </div>
              ))}
            </div>
          )}

          {(activeModal === 'total' || activeModal === 'active' || activeModal === 'completed' || activeModal === 'delayed') && (
            <div className="space-y-2">
              {(() => {
                const list =
                  activeModal === 'total' ? liveOrders :
                  activeModal === 'active' ? activeOrdersList :
                  activeModal === 'completed' ? completedOrdersList :
                  delayedOrders
                if (list.length === 0) return <p className="text-sm text-slate-500 text-center py-4">No orders found.</p>
                return list.map((order: any) => (
                  <div key={order.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{order.order_number ?? order.orderNumber}</p>
                      <p className="text-xs text-slate-500">{order.customer_name ?? order.customerName}</p>
                    </div>
                    <StatusBadge status={order.status} />
                  </div>
                ))
              })()}
            </div>
          )}

          {activeModal === 'activeWO' && (
            <div className="space-y-2">
              {activeWOs.length === 0 && <p className="text-sm text-slate-500 text-center py-4">No active work orders.</p>}
              {activeWOs.map((wo: any) => (
                <div key={wo.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{wo.wo_number}</p>
                    <p className="text-xs text-slate-500">{wo.component_name ?? '—'}</p>
                  </div>
                  <StatusBadge status={wo.status} />
                </div>
              ))}
            </div>
          )}

          {activeModal === 'assembly' && (
            <div className="space-y-2">
              {activeAssemblies.length === 0 && <p className="text-sm text-slate-500 text-center py-4">No assemblies in progress.</p>}
              {activeAssemblies.map((a: any) => (
                <div key={a.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{a.asm_number ?? a.wo_number}</p>
                    <p className="text-xs text-slate-500">{a.component_name ?? a.customer_name ?? '—'}</p>
                  </div>
                  <span className="text-xs font-semibold text-purple-600">{a.completion_pct ?? 0}%</span>
                </div>
              ))}
            </div>
          )}

          {activeModal === 'dispatch' && (
            <div className="space-y-2">
              {activeDispatchesList.length === 0 && <p className="text-sm text-slate-500 text-center py-4">No active dispatches.</p>}
              {activeDispatchesList.map((d: any) => (
                <div key={d.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{d.wo_number ?? d.dispatch_number ?? '—'}</p>
                    <p className="text-xs text-slate-500">{d.customer_name ?? '—'}</p>
                  </div>
                  <StatusBadge status={d.status} />
                </div>
              ))}
            </div>
          )}

          {activeModal === 'quality' && (
            <div className="space-y-2">
              {openQualityIssues.length === 0 && <p className="text-sm text-slate-500 text-center py-4">No open quality issues.</p>}
              {openQualityIssues.map((q: any) => (
                <div key={q.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{q.recordNumber}</p>
                    <p className="text-xs text-slate-500">{q.description}</p>
                  </div>
                  <span className={`text-xs px-1.5 py-0.5 rounded font-semibold ${
                    q.severity === 'critical' ? 'bg-red-100 text-red-700' :
                    q.severity === 'high' ? 'bg-orange-100 text-orange-700' :
                    'bg-yellow-100 text-yellow-700'
                  }`}>
                    {q.severity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
