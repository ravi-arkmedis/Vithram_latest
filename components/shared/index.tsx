'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, TrendingUp, CheckCircle2, Clock } from 'lucide-react'

interface MetricCardProps {
  title: string
  value: string | number
  change?: number
  icon: React.ReactNode
  trend?: 'up' | 'down'
}

export function MetricCard({ title, value, change, icon, trend }: MetricCardProps) {
  return (
    <Card className="p-6">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm font-medium text-slate-600">{title}</p>
          <p className="text-2xl font-bold text-slate-900 mt-2">{value}</p>
          {change !== undefined && (
            <p className={`text-xs mt-2 ${trend === 'up' ? 'text-green-600' : 'text-red-600'}`}>
              {trend === 'up' ? '↑' : '↓'} {Math.abs(change)}% from last month
            </p>
          )}
        </div>
        <div className="text-slate-400">{icon}</div>
      </div>
    </Card>
  )
}

interface StatusBadgeProps {
  status: string
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
}

export function StatusBadge({ status, variant = 'default' }: StatusBadgeProps) {
  const variants: Record<string, { bg: string; text: string }> = {
    default: { bg: 'bg-slate-100', text: 'text-slate-800' },
    success: { bg: 'bg-green-100', text: 'text-green-800' },
    warning: { bg: 'bg-yellow-100', text: 'text-yellow-800' },
    danger: { bg: 'bg-red-100', text: 'text-red-800' },
    info: { bg: 'bg-blue-100', text: 'text-blue-800' }
  }
  
  const colors = variants[variant]
  return (
    <Badge className={`${colors.bg} ${colors.text} border-0`}>
      {status}
    </Badge>
  )
}

interface OrderCardProps {
  orderNumber: string
  customer: string
  product: string
  status: string
  priority: 'low' | 'medium' | 'high' | 'critical'
  stage: string
  progress: number
}

export function OrderCard({ orderNumber, customer, product, status, priority, stage, progress }: OrderCardProps) {
  const priorityColors: Record<string, string> = {
    low: 'bg-blue-100 text-blue-800',
    medium: 'bg-yellow-100 text-yellow-800',
    high: 'bg-orange-100 text-orange-800',
    critical: 'bg-red-100 text-red-800'
  }

  const statusVariants: Record<string, 'success' | 'warning' | 'danger' | 'info'> = {
    'completed': 'success',
    'in_progress': 'info',
    'pending': 'warning',
    'delayed': 'danger'
  }

  return (
    <Card className="p-4 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">{orderNumber}</p>
          <p className="text-xs text-slate-500">{customer}</p>
        </div>
        <Badge className={`text-xs ${priorityColors[priority]}`}>
          {priority.charAt(0).toUpperCase() + priority.slice(1)}
        </Badge>
      </div>

      <p className="text-xs text-slate-600 mb-3">{product}</p>

      <div className="space-y-2 mb-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">{stage}</span>
          <span className="text-slate-700 font-medium">{progress}%</span>
        </div>
        <div className="w-full bg-slate-200 rounded-full h-1.5">
          <div 
            className="bg-blue-500 h-1.5 rounded-full transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between">
        <StatusBadge status={status} variant={statusVariants[status] || 'default'} />
        <Button size="sm" variant="outline" className="text-xs">
          View Details
        </Button>
      </div>
    </Card>
  )
}

interface StageTrackerProps {
  stages: { stage: string; status: 'completed' | 'current' | 'pending' }[]
  showLabels?: boolean
}

export function StageTracker({ stages, showLabels = true }: StageTrackerProps) {
  return (
    <div className="w-full">
      <div className="flex items-center justify-between">
        {stages.map((stage, index) => (
          <div key={stage.stage} className="flex flex-col items-center flex-1">
            {/* Circle */}
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold mb-2 ${
              stage.status === 'completed' ? 'bg-green-500 text-white' :
              stage.status === 'current' ? 'bg-blue-500 text-white' :
              'bg-slate-200 text-slate-600'
            }`}>
              {stage.status === 'completed' ? '✓' : index + 1}
            </div>

            {/* Connector Line */}
            {index < stages.length - 1 && (
              <div className={`w-full h-1 mb-2 ${
                stage.status === 'completed' ? 'bg-green-500' : 'bg-slate-200'
              }`} />
            )}

            {/* Label */}
            {showLabels && (
              <p className={`text-xs text-center font-medium max-w-[60px] ${
                stage.status === 'completed' ? 'text-green-600' :
                stage.status === 'current' ? 'text-blue-600' :
                'text-slate-500'
              }`}>
                {stage.stage}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

interface AlertProps {
  type: 'info' | 'warning' | 'error' | 'success'
  title: string
  message: string
  action?: {
    label: string
    onClick: () => void
  }
}

export function Alert({ type, title, message, action }: AlertProps) {
  const colors = {
    info: 'bg-blue-50 border-blue-200 text-blue-900',
    warning: 'bg-yellow-50 border-yellow-200 text-yellow-900',
    error: 'bg-red-50 border-red-200 text-red-900',
    success: 'bg-green-50 border-green-200 text-green-900'
  }

  const icons = {
    info: '💡',
    warning: '⚠️',
    error: '❌',
    success: '✅'
  }

  return (
    <div className={`border rounded-lg p-4 ${colors[type]}`}>
      <div className="flex items-start gap-3">
        <span className="text-lg">{icons[type]}</span>
        <div className="flex-1">
          <h4 className="font-semibold text-sm">{title}</h4>
          <p className="text-sm mt-1">{message}</p>
          {action && (
            <button 
              onClick={action.onClick}
              className="text-sm font-medium mt-2 hover:underline"
            >
              {action.label}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

interface FilterBarProps {
  onFilterChange?: (filters: Record<string, string>) => void
}

export function FilterBar({ onFilterChange }: FilterBarProps) {
  const [filters, setFilters] = React.useState({ status: '', department: '', priority: '' })

  const handleChange = (key: string, value: string) => {
    const newFilters = { ...filters, [key]: value }
    setFilters(newFilters)
    onFilterChange?.(newFilters)
  }

  return (
    <div className="flex gap-3 flex-wrap">
      <select 
        value={filters.status}
        onChange={(e) => handleChange('status', e.target.value)}
        className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        <option value="">All Statuses</option>
        <option value="completed">Completed</option>
        <option value="in_progress">In Progress</option>
        <option value="pending">Pending</option>
        <option value="delayed">Delayed</option>
      </select>

      <select 
        value={filters.priority}
        onChange={(e) => handleChange('priority', e.target.value)}
        className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        <option value="">All Priorities</option>
        <option value="critical">Critical</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>

      {(filters.status || filters.priority) && (
        <Button 
          variant="outline" 
          size="sm"
          onClick={() => {
            setFilters({ status: '', department: '', priority: '' })
            onFilterChange?.({ status: '', department: '', priority: '' })
          }}
        >
          Clear Filters
        </Button>
      )}
    </div>
  )
}
