'use client'

import React, { useState } from 'react'
import { CheckCircle2, AlertCircle, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ChecklistComponent } from '@/components/shared/ChecklistComponent'

export function OperationExecutionScreen() {
  const [workOrder, setWorkOrder] = useState({
    wo_number: 'WO-003',
    order_number: 'VT-03',
    product: 'Coupling Assembly',
    operation_seq: 2,
    total_operations: 6,
    operation_name: 'TURNING',
    work_centre: 'Centre 2',
    std_time: 2.0,
    input_qty: 100,
    reserved_material: 100,
    available_material: 150,
  })

  const [execution, setExecution] = useState({
    started_at: new Date().toISOString(),
    operator: '',
    completed_qty: 0,
    rejected_qty: 0,
    rework_qty: 0,
    scrap_qty: 0,
    rejection_reason: '',
    quality_notes: '',
    next_work_centre: 'Centre 3',
  })

  const [timeElapsed, setTimeElapsed] = useState('0m')
  const [executionStarted, setExecutionStarted] = useState(false)

  const total = execution.completed_qty + execution.rejected_qty + execution.rework_qty + execution.scrap_qty
  const isValid = total === workOrder.input_qty && total > 0

  return (
    <div className="space-y-6">
      {/* Operation Header */}
      <Card className="bg-gradient-to-r from-blue-600 to-blue-700 text-white p-6">
        <div className="grid grid-cols-5 gap-4">
          <div>
            <p className="text-sm opacity-90">Work Order</p>
            <p className="font-mono font-bold text-lg">{workOrder.wo_number}</p>
          </div>
          <div>
            <p className="text-sm opacity-90">Order</p>
            <p className="font-mono font-bold text-lg">{workOrder.order_number}</p>
          </div>
          <div>
            <p className="text-sm opacity-90">Operation</p>
            <p className="font-bold text-lg">
              {workOrder.operation_seq} of {workOrder.total_operations}
            </p>
          </div>
          <div>
            <p className="text-sm opacity-90">Work Centre</p>
            <p className="font-bold text-lg">{workOrder.work_centre}</p>
          </div>
          <div>
            <p className="text-sm opacity-90">Std Time</p>
            <p className="font-bold text-lg">{workOrder.std_time} hrs</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-4 pt-4 border-t border-blue-400">
          <div>
            <p className="text-sm opacity-90">{workOrder.operation_name}</p>
          </div>
          <div>
            <p className="text-sm opacity-90">Planned: {new Date(workOrder.started_at || '').toLocaleDateString()}</p>
          </div>
          <div className="text-right">
            {executionStarted && <p className="font-bold">Elapsed: {timeElapsed}</p>}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-6">
        {/* Left: Material & Input */}
        <div className="space-y-4">
          <Card className="p-4 bg-blue-50 border-blue-200">
            <h3 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
              <span className="w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold">
                1
              </span>
              Material Input
            </h3>

            <div className="space-y-3 text-sm">
              <div>
                <p className="text-slate-600">In Stock</p>
                <p className="font-bold text-lg text-slate-900">{workOrder.available_material} units</p>
              </div>
              <div>
                <p className="text-slate-600">Reserved</p>
                <p className="font-bold text-lg text-green-600">{workOrder.reserved_material} units</p>
              </div>
              <div className="border-t pt-3">
                <label className="text-slate-700 font-medium">Operator</label>
                <select
                  value={execution.operator}
                  onChange={(e) => setExecution({ ...execution, operator: e.target.value })}
                  className="w-full mt-1 px-2 py-2 border border-slate-300 rounded text-sm"
                >
                  <option>Select Operator</option>
                  <option>Operator A</option>
                  <option>Operator B</option>
                  <option>Operator C</option>
                </select>
              </div>

              <div>
                <label className="text-slate-700 font-medium">Input Quantity</label>
                <div className="mt-1 px-3 py-2 bg-white border border-slate-300 rounded font-bold text-slate-900">
                  {workOrder.input_qty} units
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={() => setExecutionStarted(true)}
                  disabled={executionStarted || !execution.operator}
                  className="flex-1 bg-green-600 hover:bg-green-700"
                >
                  Start Operation
                </Button>
              </div>
            </div>
          </Card>
        </div>

        {/* Center: Execution Progress */}
        <div className="space-y-4">
          <Card className="p-4 bg-amber-50 border-amber-200">
            <h3 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
              <span className="w-6 h-6 bg-amber-600 text-white rounded-full flex items-center justify-center text-xs font-bold">
                2
              </span>
              Production Progress
            </h3>

            {executionStarted ? (
              <div className="space-y-3 text-sm">
                <div className="bg-white p-3 rounded border border-amber-200">
                  <p className="text-slate-600 text-xs">Status</p>
                  <p className="font-bold text-lg text-green-600 flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5" />
                    In Progress
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Progress</span>
                    <span className="font-bold">62.5%</span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-2">
                    <div className="bg-green-500 h-2 rounded-full" style={{ width: '62.5%' }} />
                  </div>
                </div>

                <div className="pt-2 border-t">
                  <p className="text-slate-600 text-xs">Started At</p>
                  <p className="font-mono font-bold">
                    {new Date().toLocaleTimeString()}
                  </p>
                </div>

                <Button className="w-full bg-orange-600 hover:bg-orange-700">
                  Pause Operation
                </Button>
              </div>
            ) : (
              <div className="py-8 text-center">
                <AlertCircle className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-slate-600 font-medium">Waiting to Start</p>
                <p className="text-xs text-slate-500 mt-1">Select operator and click "Start Operation"</p>
              </div>
            )}
          </Card>
        </div>

        {/* Right: Output Recording */}
        <div className="space-y-4">
          <Card className="p-4 bg-green-50 border-green-200">
            <h3 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
              <span className="w-6 h-6 bg-green-600 text-white rounded-full flex items-center justify-center text-xs font-bold">
                3
              </span>
              Record Output
            </h3>

            <div className="space-y-3 text-sm">
              <div>
                <label className="text-slate-700 font-medium text-sm">Completed Qty</label>
                <input
                  type="number"
                  value={execution.completed_qty}
                  onChange={(e) =>
                    setExecution({ ...execution, completed_qty: parseInt(e.target.value) || 0 })
                  }
                  className="w-full mt-1 px-2 py-2 border border-slate-300 rounded font-bold text-lg"
                />
              </div>

              <div>
                <label className="text-slate-700 font-medium text-sm">Rejected Qty</label>
                <input
                  type="number"
                  value={execution.rejected_qty}
                  onChange={(e) =>
                    setExecution({ ...execution, rejected_qty: parseInt(e.target.value) || 0 })
                  }
                  className="w-full mt-1 px-2 py-2 border border-slate-300 rounded font-bold text-lg"
                />
              </div>

              {execution.rejected_qty > 0 && (
                <div>
                  <label className="text-slate-700 font-medium text-sm">Rejection Reason</label>
                  <select
                    value={execution.rejection_reason}
                    onChange={(e) => setExecution({ ...execution, rejection_reason: e.target.value })}
                    className="w-full mt-1 px-2 py-1 border border-slate-300 rounded text-sm"
                  >
                    <option>Select Reason</option>
                    <option>Dimension Out</option>
                    <option>Surface Finish</option>
                    <option>Material Defect</option>
                    <option>Tool Breakage</option>
                    <option>Other</option>
                  </select>
                </div>
              )}

              <div>
                <label className="text-slate-700 font-medium text-sm">Rework Qty</label>
                <input
                  type="number"
                  value={execution.rework_qty}
                  onChange={(e) =>
                    setExecution({ ...execution, rework_qty: parseInt(e.target.value) || 0 })
                  }
                  className="w-full mt-1 px-2 py-2 border border-slate-300 rounded font-bold text-lg"
                />
              </div>

              <div className="pt-2 border-t">
                <div className="flex justify-between mb-2">
                  <span className="font-semibold text-slate-900">Total:</span>
                  <span className={`font-bold text-lg ${isValid ? 'text-green-600' : 'text-red-600'}`}>
                    {total} / {workOrder.input_qty}
                  </span>
                </div>
                {!isValid && total > 0 && (
                  <p className="text-xs text-red-600 font-medium">
                    Total must equal input quantity ({workOrder.input_qty})
                  </p>
                )}
              </div>

              <Button
                disabled={!isValid || !executionStarted}
                className="w-full bg-blue-600 hover:bg-blue-700"
              >
                Complete Operation
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Production Checklist */}
      <Card className="p-4">
        <ChecklistComponent department="production" readOnly={false} />
      </Card>
    </div>
  )
}
