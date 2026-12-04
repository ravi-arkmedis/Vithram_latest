'use client'

import React from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useUser } from '@/context/UserContext'
import { useTasks } from '@/lib/hooks'
import {
  LayoutDashboard,
  Package,
  Settings,
  Users,
  CheckSquare,
  Zap,
  Menu,
  X,
  ListTodo,
  MessageSquareWarning,
  Factory,
  GitBranch,
  MonitorPlay,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Warehouse,
  Archive,
  Layers,
  Link2,
  ShoppingCart,
  Bell,
  ClipboardList,
  Cpu,
  Network,
  ShieldCheck,
  Truck,
  PackageCheck,
  ArrowLeftRight,
  Settings2,
  PackageOpen,
  Activity,
  FlaskConical,
  FileText,
  Gauge,
  FileWarning,
  FileEdit,
  FileStack,
  Rows3,
  Handshake,
  Boxes,
  FileSpreadsheet,
  Receipt,
} from 'lucide-react'
import { DepartmentType } from '@/lib/types'
import { FlashNotificationBell } from '@/components/screens/flash-reports/FlashNotificationBell'

function MinMaxActiveBadge() {
  const { data } = useSWR<{activeCount:number}>('/api/min-max-alerts', async (url: string) => {const res = await fetch(url); if (!res.ok) throw new Error('Min Max unavailable'); return res.json()}, {refreshInterval: 60000})
  return typeof data?.activeCount === 'number' ? <span title="Active Min Max Items" className="ml-auto rounded-full bg-orange-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">{data.activeCount}</span> : null
}

const FALLBACK_DEPARTMENTS: Array<{ id: string; name: string; icon: string }> = [
  { id: 'sales', name: 'Sales / OC', icon: '📋' },
  { id: 'finance', name: 'Finance', icon: '💰' },
  { id: 'engineering', name: 'Engineering', icon: '🔧' },
  { id: 'planning', name: 'Planning', icon: '📅' },
  { id: 'stores', name: 'Stores', icon: '📦' },
  { id: 'purchase', name: 'Purchase', icon: '🛒' },
  { id: 'grn', name: 'GRN', icon: '📍' },
  { id: 'incoming_qc', name: 'Incoming QC', icon: '✓' },
  { id: 'work_order', name: 'Work Order', icon: '📝' },
  { id: 'assembly', name: 'Assembly', icon: '⚙️' },
  { id: 'testing', name: 'Testing', icon: '🧪' },
  { id: 'final_qc', name: 'Final QC', icon: '🎯' },
  { id: 'dispatch', name: 'Dispatch', icon: '🚚' },
  { id: 'accounts', name: 'Accounts', icon: '📊' },
  { id: 'qms', name: 'QMS', icon: '📋' },
]

interface NavItem {
  label: string
  href: string
  icon: React.ReactNode
  badge?: number
  roles?: string[]
}

const navItems: NavItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: <LayoutDashboard className="w-5 h-5" />,
    roles: ['owner']
  },
  {
    label: 'Orders',
    href: '/dashboard/orders',
    icon: <Package className="w-5 h-5" />,
    roles: ['owner', 'sales', 'finance', 'engineering', 'planning']
  },
  {
    label: 'Orders List',
    href: '/dashboard/orders/oc-list',
    icon: <FileSpreadsheet className="w-5 h-5" />,
    roles: ['owner', 'sales', 'finance', 'engineering', 'planning']
  },
  {
    label: 'Invoices',
    href: '/dashboard/invoices',
    icon: <Receipt className="w-5 h-5" />,
    roles: ['owner', 'sales', 'finance']
  },
  {
    label: 'Sales Quotation',
    href: '/dashboard/sales-quotation',
    icon: <FileSpreadsheet className="w-5 h-5" />,
    roles: ['owner', 'sales', 'finance', 'engineering', 'planning']
  },
  {
    label: 'CRM',
    href: '/dashboard/crm',
    icon: <Handshake className="w-5 h-5" />,
    roles: ['owner', 'sales', 'finance']
  },
  {
    label: 'Gauge and Equipment',
    href: '/dashboard/gauge-equipment-master',
    icon: <CheckSquare className="w-5 h-5" />,
    roles: ['owner', 'sales', 'finance', 'engineering', 'planning']
  },
  {
    label: 'Departments',
    href: '/dashboard/departments',
    icon: <Users className="w-5 h-5" />,
    roles: ['owner']
  },
  {
    label: 'Work Orders',
    href: '/dashboard/work-orders',
    icon: <CheckSquare className="w-5 h-5" />,
    roles: ['owner', 'assembly', 'engineering', 'planning']
  },
  // {
  //   label: 'Production',
  //   href: '/dashboard/production/work-orders',
  //   icon: <Package className="w-5 h-5" />,
  //   roles: ['owner', 'planning', 'production']
  // },
  // {
  //   label: 'Quality (QMS)',
  //   href: '/dashboard/quality',
  //   icon: <Zap className="w-5 h-5" />,
  //   roles: ['owner', 'incoming_qc', 'final_qc']
  // },
  // {
  //   label: 'Capacity',
  //   href: '/dashboard/capacity',
  //   icon: <Zap className="w-5 h-5" />,
  //   roles: ['owner', 'planning']
  // },
  // {
  //   label: 'Routing Master',
  //   href: '/dashboard/routing',
  //   icon: <CheckSquare className="w-5 h-5" />,
  //   roles: ['owner', 'engineering', 'planning']
  // },
  {
    label: 'Customer Complaints',
    href: '/dashboard/customer-complaints',
    icon: <MessageSquareWarning className="w-5 h-5" />,
    roles: ['owner', 'incoming_qc', 'final_qc', 'assembly', 'production']
  },
  {
    label: 'Flash Reports',
    href: '/dashboard/flash-reports',
    icon: <FileWarning className="w-5 h-5" />,
    roles: ['owner', 'incoming_qc', 'final_qc', 'assembly', 'production']
  },
  {
    label: 'Engineering Change Requests',
    href: '/dashboard/ecr',
    icon: <FileEdit className="w-5 h-5" />,
    roles: ['owner', 'engineering', 'planning']
  },
  {
    label: 'Engineering Change Notes',
    href: '/dashboard/ecn',
    icon: <FileStack className="w-5 h-5" />,
    roles: ['owner', 'engineering', 'planning']
  },
  {
    label: 'List of Drawings',
    href: '/dashboard/drawing-lists',
    icon: <Rows3 className="w-5 h-5" />,
    roles: ['owner', 'engineering', 'planning']
  },
  {
    label: 'STOP Meetings',
    href: '/dashboard/stop-meetings',
    icon: <Handshake className="w-5 h-5" />,
    // Defaults to owner only. Grant specific facilitators access via
    // Settings > Admin > Screen Access (per-user, additive — does not
    // change this default for anyone else).
    roles: ['owner']
  },
  {
    label: 'Documents Hub',
    href: '/dashboard/documents',
    icon: <FileText className="w-5 h-5" />,
    roles: ['owner', 'sales', 'finance', 'engineering']
  },
  // {
  //   label: 'Workflow Demo',
  //   href: '/dashboard/workflow-demo',
  //   icon: <Activity className="w-5 h-5" />,
  //   roles: ['owner', 'sales', 'finance', 'engineering', 'planning']
  // },
  {
    label: 'Master Data',
    href: '/dashboard/master-data',
    icon: <Archive className="w-5 h-5" />,
    roles: ['owner']
  },
  {
    label: 'Debit Notes',
    href: '/dashboard/accounts/debit-notes',
    icon: <Receipt className="w-5 h-5" />,
    roles: ['owner', 'accounts']
  },
  {
    label: 'Settings',
    href: '/dashboard/settings',
    icon: <Settings className="w-5 h-5" />,
    roles: ['owner']
  }
]

interface SidebarProps {
  isOpen?: boolean
  onClose?: () => void
  onToggle?: () => void
}

export function Sidebar({ isOpen = true, onClose, onToggle }: SidebarProps) {
  const { currentUser, isUserLoading } = useUser()
  const { tasks } = useTasks()
  const pathname = usePathname()
  const [expanded, setExpanded] = React.useState(isOpen)
  // Keep local state in sync when parent changes isOpen
  React.useEffect(() => { setExpanded(isOpen) }, [isOpen])
  const [departments, setDepartments] = React.useState(FALLBACK_DEPARTMENTS)
  const [productionOpen, setProductionOpen] = React.useState(false)
  const [inventoryOpen, setInventoryOpen] = React.useState(false)
  const [assemblyOpen, setAssemblyOpen] = React.useState(false)
  // Screens explicitly assigned to the current user (set by an owner in
  // /dashboard/settings/admin). `null` = not loaded yet. An empty array means
  // no assignment exists, in which case we fall back to normal role-based
  // access so nothing changes for users who haven't been assigned screens.
  const [assignedScreens, setAssignedScreens] = React.useState<string[] | null>(null)
  // True once the /api/screen-access request below has settled (success or
  // failure). Combined with isUserLoading from UserContext, this only
  // controls the brief loading skeleton shown before nav links render — it
  // does not change what is ultimately shown or any access logic.
  const [accessSettled, setAccessSettled] = React.useState(false)

  // Helper: returns true when the given href is active for the current path
  function isActive(href: string) {
    if (href === '/dashboard') return pathname === '/dashboard'
    return pathname === href || pathname.startsWith(href + '/')
  }

  // Fetch real departments from DB; fall back silently to hardcoded list
  React.useEffect(() => {
    fetch('/api/admin/departments')
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (json?.departments && json.departments.length > 0) {
          setDepartments(
            json.departments
              .sort((a: any, b: any) => (a.sequence ?? 0) - (b.sequence ?? 0))
              .map((d: any) => ({ id: d.name, name: d.display_name, icon: d.icon || '📂' }))
          )
        }
      })
      .catch(() => { /* silently use fallback */ })
  }, [])

  // Fetch screens explicitly assigned to this user; silently keep default
  // (unrestricted) access if the request fails or nothing is assigned.
  React.useEffect(() => {
    fetch('/api/screen-access')
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (json?.screens) setAssignedScreens(json.screens)
      })
      .catch(() => { /* silently keep default role-based access */ })
      .finally(() => setAccessSettled(true))
  }, [])

  // Owners keep full access regardless of any assignment, so they can never
  // lock themselves out of the admin screen. Everyone else is restricted
  // to their assigned screens ONLY if at least one screen has been assigned.
  const hasScreenRestriction =
    currentUser.role !== 'owner' && !!assignedScreens && assignedScreens.length > 0
  const isScreenAllowed = (href: string) =>
    !hasScreenRestriction || assignedScreens!.includes(href)

  // Get user's tasks count
  const myTasksCount = tasks.filter(t => t.assignedTo === currentUser.name).length
  const myInProgressCount = tasks.filter(t => t.assignedTo === currentUser.name && t.status === 'in_progress').length

  // Filter nav items based on user role, then further narrow by any
  // per-user screen assignment. When a user HAS an explicit screen
  // assignment (hasScreenRestriction), that assignment is authoritative for
  // these items — an owner deliberately granted access to e.g. "Departments"
  // or "Settings" for this user, so the hardcoded `roles` allowlist below
  // (meant only as the default when nothing has been explicitly assigned)
  // must not override it. Without an explicit assignment, behavior is
  // unchanged: items are shown purely based on the `roles` allowlist.
  const visibleItems = navItems
    .filter(item => hasScreenRestriction
      ? isScreenAllowed(item.href)
      : (!item.roles || item.roles.includes(currentUser.role)))

  // Nav content only renders once both the real user role (from
  // UserContext) and this user's screen assignment have resolved, so the
  // sidebar never flashes the full unrestricted list before narrowing it
  // down on refresh. Cosmetic only — does not change what ends up visible.
  const navReady = !isUserLoading && accessSettled

  const toggleSidebar = () => {
    setExpanded(!expanded)
    onClose?.()
  }

  return (
    <>
      {/* Mobile overlay */}
      {expanded && (
        <div
          className="fixed inset-0 bg-black/50 lg:hidden z-40"
          onClick={toggleSidebar}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-screen bg-slate-900 text-white transition-all duration-300 z-50 flex flex-col border-r border-slate-800 ${expanded ? 'w-64' : 'w-20'
          } lg:relative lg:z-auto`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 min-h-[60px]">
          {expanded ? (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center font-bold flex-shrink-0">V</div>
              <span className="text-lg font-bold">Vithram</span>
            </div>
          ) : (
            <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center font-bold mx-auto">V</div>
          )}
          {/* Mobile close button */}
          <button
            onClick={toggleSidebar}
            className="lg:hidden p-1 hover:bg-slate-800 rounded ml-auto"
          >
            {expanded ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          {/* Desktop collapse/expand button */}
          <button
            onClick={() => { setExpanded(e => !e); onToggle?.() }}
            className="hidden lg:flex p-1 hover:bg-slate-800 rounded ml-auto"
            title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            {expanded ? <ChevronLeft className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-2">
          {!navReady ? (
            // Brief skeleton while the user's role and screen assignment are
            // still resolving, so we never flash the full unrestricted link
            // list before narrowing it down. Purely cosmetic — access logic
            // below is unchanged and renders exactly as before once ready.
            <div className="space-y-2 animate-pulse" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-3 py-2">
                  <div className="w-5 h-5 rounded bg-slate-800 flex-shrink-0" />
                  {expanded && <div className="h-3 flex-1 rounded bg-slate-800" />}
                </div>
              ))}
            </div>
          ) : (
            <>
              {/* My Tasks - Always visible at top */}
              <Link
                href="/dashboard/my-tasks"
                className={`flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-slate-800 transition-colors group text-sm ${isActive('/dashboard/my-tasks') ? 'bg-slate-800 border border-slate-700' : ''}`}
              >
                <span className={`${isActive('/dashboard/my-tasks') ? 'text-white' : 'text-slate-400'} group-hover:text-white`}><ListTodo className="w-5 h-5" /></span>
                {expanded && (
                  <>
                    <span className="font-semibold">My Tasks</span>
                    {myTasksCount > 0 && (
                      <span className="ml-auto bg-blue-500 text-white text-xs px-2 py-0.5 rounded-full font-semibold">
                        {myInProgressCount > 0 ? myInProgressCount : myTasksCount}
                      </span>
                    )}
                  </>
                )}
              </Link>

              {visibleItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-slate-800 transition-colors group text-sm ${isActive(item.href) ? 'bg-slate-800 border border-slate-700' : ''}`}
                >
                  <span className={`${isActive(item.href) ? 'text-white' : 'text-slate-400'} group-hover:text-white`}>{item.icon}</span>
                  {expanded && (
                    <>
                      <span className={isActive(item.href) ? 'text-white font-semibold' : ''}>{item.label}</span>
                      {item.badge && (
                        <span className="ml-auto bg-red-500 text-white text-xs px-2 py-0.5 rounded-full">
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </Link>
              ))}

              {/* Production Section */}
              {expanded && (() => {
                const productionLinks = [
                  { href: '/dashboard/routing-master', icon: <GitBranch className="w-4 h-4 flex-shrink-0" />, label: 'Routing Master' },
                  { href: '/dashboard/component-routing-master', icon: <Boxes className="w-4 h-4 flex-shrink-0" />, label: 'Component Routing Master' },
                  { href: '/dashboard/work-center-master', icon: <Factory className="w-4 h-4 flex-shrink-0" />, label: 'Work Center Master' },
                  { href: '/dashboard/gauge-equipment-master', icon: <Gauge className="w-4 h-4 flex-shrink-0" />, label: 'Gauge & Equipment Master' },
                  // { href: '/dashboard/operation-execution', icon: <MonitorPlay className="w-4 h-4 flex-shrink-0" />, label: 'Operation Execution' },
                  { href: '/dashboard/work-order-operations', icon: <ClipboardList className="w-4 h-4 flex-shrink-0" />, label: 'Work Order Operations' },
                  { href: '/dashboard/wip', icon: <Cpu className="w-4 h-4 flex-shrink-0" />, label: 'WIP / Production' },
                  { href: '/dashboard/quality-inspection', icon: <ShieldCheck className="w-4 h-4 flex-shrink-0" />, label: 'QC Inspection' },
                  { href: '/dashboard/raw-material-testing', icon: <FlaskConical className="w-4 h-4 flex-shrink-0" />, label: 'Raw Material Testing' },
                  { href: '/dashboard/linkage', icon: <Network className="w-4 h-4 flex-shrink-0" />, label: 'Fulfillment & Traceability' },
                  { href: '/dashboard/work-orders/create', icon: <CheckSquare className="w-4 h-4 flex-shrink-0" />, label: 'Create Work Order' },
                  { href: '/dashboard/job-order', icon: <Link2 className="w-4 h-4 flex-shrink-0" />, label: 'Job Order' },
                  { href: '/dashboard/purchase-order', icon: <ShoppingCart className="w-4 h-4 flex-shrink-0" />, label: 'Purchase Order' },
                  { href: '/dashboard/grn', icon: <Truck className="w-4 h-4 flex-shrink-0" />, label: 'Goods Receipt (GRN)' },
                  // { href: '/dashboard/jo-material-issue', icon: <ArrowLeftRight className="w-4 h-4 flex-shrink-0" />, label: 'JO Material Issue' },
                  { href: '/dashboard/stores', icon: <PackageCheck className="w-4 h-4 flex-shrink-0" />, label: 'Stores' },
                  { href: '/dashboard/dispatch', icon: <PackageOpen className="w-4 h-4 flex-shrink-0" />, label: 'Dispatch' },
                ].filter(({ href }) => isScreenAllowed(href))

                // Hide the whole section when restricted and nothing in it is assigned.
                if (hasScreenRestriction && productionLinks.length === 0) return null

                return (
                  <div className="border-t border-slate-800 pt-4 mt-4">
                    <button
                      onClick={() => setProductionOpen(o => !o)}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider hover:text-slate-200 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Factory className="w-4 h-4" />
                        <span>Production</span>
                      </div>
                      {productionOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                    {productionOpen && (
                      <div className="space-y-1 mt-1">
                        {productionLinks.map(({ href, icon, label }) => (
                          <Link
                            key={href}
                            href={href}
                            className={`flex items-center gap-2 px-3 py-2 rounded text-xs transition-colors ${isActive(href) ? 'bg-slate-700 text-white font-semibold' : 'text-slate-300 hover:bg-slate-700 hover:text-white'}`}
                          >
                            {icon}
                            <span>{label}</span>
                            {href === '/dashboard/min-max-alert' && <MinMaxActiveBadge />}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Assembly Section */}
              {expanded && (() => {
                const assemblyLinks = [
                  { href: '/dashboard/assembly/control-tower', icon: <LayoutDashboard className="w-4 h-4 flex-shrink-0" />, label: 'Assembly Control Tower' },
                  { href: '/dashboard/assembly/assembly-orders', icon: <ClipboardList className="w-4 h-4 flex-shrink-0" />, label: 'Assembly Orders' },
                  { href: '/dashboard/assembly/product-testing', icon: <FlaskConical className="w-4 h-4 flex-shrink-0" />, label: 'Product Testing' },
                  // { href: '/dashboard/assembly/material-issue', icon: <ArrowLeftRight className="w-4 h-4 flex-shrink-0" />, label: 'Material Issue' },
                  // { href: '/dashboard/assembly/assembly-progress', icon: <Activity className="w-4 h-4 flex-shrink-0" />, label: 'Assembly Progress' },
                  // { href: '/dashboard/assembly/assembly-completion', icon: <CheckSquare className="w-4 h-4 flex-shrink-0" />, label: 'Assembly Completion' },
                  { href: '/dashboard/testing-qc', icon: <FlaskConical className="w-4 h-4 flex-shrink-0" />, label: 'Testing & QC' },
                ].filter(({ href }) => isScreenAllowed(href))

                if (hasScreenRestriction && assemblyLinks.length === 0) return null

                return (
                  <div className="border-t border-slate-800 pt-4 mt-4">
                    <button
                      onClick={() => setAssemblyOpen(o => !o)}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider hover:text-slate-200 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Settings2 className="w-4 h-4" />
                        <span>Assembly</span>
                      </div>
                      {assemblyOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                    {assemblyOpen && (
                      <div className="space-y-1 mt-1">
                        {assemblyLinks.map(({ href, icon, label }) => (
                          <Link
                            key={href}
                            href={href}
                            className={`flex items-center gap-2 px-3 py-2 rounded text-xs transition-colors ${isActive(href) ? 'bg-slate-700 text-white font-semibold' : 'text-slate-300 hover:bg-slate-700 hover:text-white'}`}
                          >
                            {icon}
                            <span>{label}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Inventory Section */}
              {expanded && (() => {
                const inventoryLinks = [
                  { href: '/dashboard/inventory-master', icon: <Archive className="w-4 h-4 flex-shrink-0" />, label: 'Inventory Master' },
                  { href: '/dashboard/bom-master', icon: <FileSpreadsheet className="w-4 h-4 flex-shrink-0" />, label: 'BOM Master' },
                  { href: '/dashboard/bom-explosion', icon: <Layers className="w-4 h-4 flex-shrink-0" />, label: 'BOM Explosion' },
                  { href: '/dashboard/min-max-alert', icon: <Bell className="w-4 h-4 flex-shrink-0" />, label: 'Min Max Alerts' },
                ].filter(({ href }) => isScreenAllowed(href))

                if (hasScreenRestriction && inventoryLinks.length === 0) return null

                return (
                  <div className="border-t border-slate-800 pt-4 mt-4">
                    <button
                      onClick={() => setInventoryOpen(o => !o)}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider hover:text-slate-200 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Warehouse className="w-4 h-4" />
                        <span>Inventory</span>
                      </div>
                      {inventoryOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                    {inventoryOpen && (
                      <div className="space-y-1 mt-1">
                        {inventoryLinks.map(({ href, icon, label }) => (
                          <Link
                            key={href}
                            href={href}
                            className={`flex items-center gap-2 px-3 py-2 rounded text-xs transition-colors ${isActive(href) ? 'bg-slate-700 text-white font-semibold' : 'text-slate-300 hover:bg-slate-700 hover:text-white'}`}
                          >
                            {icon}
                            <span>{label}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Departments Section — tied to the "Departments" screen assignment,
              same as the main "Departments" nav item above. Individual
              departments can additionally be restricted per-user from the
              admin Screen Access modal. To avoid changing behavior for users
              who were set up before that per-department option existed, the
              extra filter only kicks in once at least one department-specific
              key is present in their assignment — otherwise every department
              still shows, exactly as before. */}
              {expanded && (
                isScreenAllowed('/dashboard/departments') ||
                // Also show the section if the admin assigned specific
                // department(s) directly, without separately checking the
                // parent "Departments" screen box.
                (hasScreenRestriction && assignedScreens!.some((s) => s.startsWith('/dashboard/departments/')))
              ) && (() => {
                const hasDeptSpecificRestriction =
                  hasScreenRestriction &&
                  assignedScreens!.some((s) => s.startsWith('/dashboard/departments/'))
                const visibleDepartments = hasDeptSpecificRestriction
                  ? departments.filter((dept) =>
                    assignedScreens!.includes(`/dashboard/departments/${dept.id}`)
                  )
                  : departments

                return (
                  <div className="border-t border-slate-800 pt-4 mt-4">
                    <h3 className="px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">Departments</h3>
                    <div className="space-y-1 max-h-64 overflow-y-auto">
                      {visibleDepartments.map((dept) => {
                        const deptHref = `/dashboard/departments/${dept.id}`
                        return (
                          <Link
                            key={dept.id}
                            href={deptHref}
                            className={`flex items-center gap-2 px-3 py-2 rounded text-xs transition-colors truncate ${isActive(deptHref) ? 'bg-slate-700 text-white font-semibold' : 'text-slate-300 hover:bg-slate-700 hover:text-white'}`}
                          >
                            <span>{dept.icon}</span>
                            <span className="truncate">{dept.name}</span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
            </>
          )}

        </nav>

        {/* Flash in-app alerts (screen grants enforced by the API). */}
        {expanded && <FlashNotificationBell />}

        {/* Footer */}
        <div className="border-t border-slate-800 p-4">
          <div className={`flex items-center gap-2 ${!expanded && 'justify-center'}`}>
            <div className="w-8 h-8 bg-slate-600 rounded-full flex items-center justify-center text-xs font-bold">
              {currentUser.name.split(' ').map(n => n[0]).join('')}
            </div>
            {expanded && (
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{currentUser.name}</p>
                <p className="text-xs text-slate-400 truncate">{currentUser.department}</p>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}
