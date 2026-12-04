'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ChevronRight, ChevronLeft, Copy, Check, ExternalLink, CheckCircle } from 'lucide-react'

const stages = [
  {
    id: 'sales',
    name: 'Sales',
    description: 'Customer inquiry, quotation, and order creation',
    icon: '📧',
    actions: ['Create order', 'Send quotation', 'Get PO from customer'],
    kpis: { orders: 150, value: '$2.5M', conversion: '78%' },
    link: '/dashboard/phase1/sales-check'
  },
  {
    id: 'finance',
    name: 'Finance',
    description: 'Credit approval, payment terms, and financial checks',
    icon: '💰',
    actions: ['Verify credit limits', 'Approve payment terms', 'Issue invoice'],
    kpis: { approved: 147, rejected: 3, avgTime: '2 days' },
    link: '/dashboard/phase1/finance-check'
  },
  {
    id: 'engineering',
    name: 'Engineering',
    description: 'Design review, BOM creation, and technical planning',
    icon: '📐',
    actions: ['Review design', 'Create BOM', 'Validate specifications'],
    kpis: { designs: 145, iterations: '1.2x avg', rework: '4%' },
    link: '/dashboard/phase1/engineering'
  },
  {
    id: 'planning',
    name: 'Planning',
    description: 'Production planning, routing, and scheduling',
    icon: '📅',
    actions: ['Create routing', 'Schedule production', 'Allocate resources'],
    kpis: { planned: 142, capacity: '85%', schedule_variance: '-2%' },
    link: '/dashboard/phase1/planning'
  },
  {
    id: 'stores',
    name: 'Stores',
    description: 'Inventory management and material allocation',
    icon: '📦',
    actions: ['Check stock', 'Allocate materials', 'Reserve inventory'],
    kpis: { items: 1250, allocated: '98%', shortage: '2%' },
    link: '/dashboard/phase1'
  },
  {
    id: 'purchase',
    name: 'Purchase',
    description: 'PO issuance, vendor management, and procurement',
    icon: '🛒',
    actions: ['Create PO', 'Send to vendor', 'Track delivery'],
    kpis: { pos: 45, value: '$320K', onTime: '94%' },
    link: '/dashboard/phase1'
  },
  {
    id: 'grn',
    name: 'GRN',
    description: 'Goods received, inspection, and acceptance',
    icon: '📥',
    actions: ['Receive goods', 'Inspect quality', 'Accept/reject'],
    kpis: { received: 156, accepted: '98%', rejected: '2%' },
    link: '/dashboard/phase1'
  },
  {
    id: 'incoming_qc',
    name: 'Incoming QC',
    description: 'Material quality inspection and testing',
    icon: '✓',
    actions: ['Inspect materials', 'Run tests', 'Certify quality'],
    kpis: { inspected: 156, passed: '97%', defects: '3%' },
    link: '/dashboard/phase1'
  },
  {
    id: 'work_order',
    name: 'Work Order / Assembly',
    description: 'Manufacturing execution, assembly, and production',
    icon: '🏭',
    actions: ['Release WO', 'Execute assembly', 'Complete operations'],
    kpis: { wos: 142, completed: '89%', efficiency: '96%' },
    link: '/dashboard/phase1'
  },
  {
    id: 'final_qc',
    name: 'Final QC',
    description: 'Final product inspection, testing, and certification',
    icon: '🔍',
    actions: ['Final inspection', 'Run tests', 'Issue certification'],
    kpis: { inspected: 126, passed: '99%', rejected: '1%' },
    link: '/dashboard/phase1'
  },
  {
    id: 'dispatch',
    name: 'Dispatch',
    description: 'Packaging, shipping, and customer delivery',
    icon: '📫',
    actions: ['Pack order', 'Arrange shipping', 'Track delivery'],
    kpis: { shipped: 125, onTime: '100%', delivered: '124' },
    link: '/dashboard/phase1'
  }
]

export default function WorkflowDemoPage() {
  const router = useRouter()
  const [currentStage, setCurrentStage] = useState(0)
  const [copied, setCopied] = useState(false)
  const stage = stages[currentStage]

  const handleCopy = () => {
    const text = `Stage: ${stage.name}\n${stage.description}`
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleNext = () => {
    if (currentStage < stages.length - 1) setCurrentStage(currentStage + 1)
  }

  const handlePrev = () => {
    if (currentStage > 0) setCurrentStage(currentStage - 1)
  }

  const handleOpenStage = () => {
    router.push(stage.link)
  }

  const progress = ((currentStage + 1) / stages.length) * 100

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Manufacturing Workflow</h1>
        <p className="text-slate-600 mt-2">End-to-end order processing from sales through dispatch</p>
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-slate-600">Stage {currentStage + 1} of {stages.length}</span>
          <span className="font-semibold text-slate-900">{Math.round(progress)}%</span>
        </div>
        <div className="h-3 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Current Stage Details */}
      <Card className="p-8 border-l-4 border-l-blue-600">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Stage Info */}
          <div className="lg:col-span-2">
            <div className="text-5xl mb-4">{stage.icon}</div>
            <h2 className="text-3xl font-bold text-slate-900 mb-2">{stage.name}</h2>
            <p className="text-lg text-slate-600 mb-6">{stage.description}</p>

            <div>
              <h3 className="font-semibold text-slate-900 mb-3">Key Actions:</h3>
              <ul className="space-y-2">
                {stage.actions.map((action, i) => (
                  <li key={i} className="flex items-center gap-2 text-slate-700">
                    <ChevronRight className="w-4 h-4 text-blue-600" />
                    {action}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* KPIs */}
          <div className="bg-slate-50 p-6 rounded-lg">
            <h3 className="font-semibold text-slate-900 mb-4">Stage Metrics</h3>
            <div className="space-y-4">
              {Object.entries(stage.kpis).map(([key, value]) => (
                <div key={key}>
                  <p className="text-sm text-slate-600 capitalize">{key.replace(/_/g, ' ')}</p>
                  <p className="text-xl font-bold text-slate-900">{value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div className="mt-6 pt-6 border-t border-slate-200 flex gap-3">
          <Button
            onClick={handleOpenStage}
            className="gap-2"
          >
            <ExternalLink className="w-4 h-4" />
            Open Stage Page
          </Button>
          <Button
            onClick={handleCopy}
            variant="outline"
            className="gap-2"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-green-600" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy Details
              </>
            )}
          </Button>
        </div>
      </Card>

      {/* Navigation */}
      <div className="flex justify-between items-center">
        <Button
          onClick={handlePrev}
          disabled={currentStage === 0}
          variant="outline"
          className="gap-2"
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </Button>

        <div className="flex gap-2 flex-wrap justify-center">
          {stages.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setCurrentStage(i)}
              className={`
                w-10 h-10 rounded-full font-semibold text-sm transition-all
                ${i === currentStage
                  ? 'bg-blue-600 text-white ring-2 ring-blue-400'
                  : i < currentStage
                  ? 'bg-green-100 text-green-700 hover:bg-green-200'
                  : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                }
              `}
              title={s.name}
            >
              {i + 1}
            </button>
          ))}
        </div>

        <Button
          onClick={handleNext}
          disabled={currentStage === stages.length - 1}
          className="gap-2"
        >
          Next
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {/* Stage Overview Timeline */}
      <Card className="p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-6">Complete Workflow Timeline</h3>
        <div className="space-y-3">
          {stages.map((s, i) => (
            <div
              key={s.id}
              className={`
                w-full p-4 rounded-lg border-2 transition-all group cursor-pointer
                ${i === currentStage
                  ? 'border-blue-600 bg-blue-50'
                  : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }
              `}
              onClick={() => setCurrentStage(i)}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <span className="text-2xl flex-shrink-0">{s.icon}</span>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{s.name}</p>
                    <p className="text-sm text-slate-600 truncate">{s.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                  {i < currentStage && <CheckCircle className="w-5 h-5 text-green-600" />}
                  <Button
                    onClick={(e) => {
                      e.stopPropagation()
                      router.push(s.link)
                    }}
                    size="sm"
                    variant="ghost"
                    className="gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Open
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Summary */}
      <Card className="p-6 bg-gradient-to-r from-blue-50 to-blue-100 border-blue-200">
        <h3 className="text-lg font-bold text-slate-900 mb-2">Workflow Overview</h3>
        <p className="text-slate-700">
          This workflow demonstrates the complete journey of a manufacturing order from initial customer inquiry through final delivery. Each stage has specific actions, quality checks, and metrics that ensure on-time, high-quality delivery. Currently viewing stage <span className="font-semibold">{currentStage + 1} of {stages.length}</span>: <span className="font-semibold">{stage.name}</span>.
        </p>
      </Card>
    </div>
  )
}
