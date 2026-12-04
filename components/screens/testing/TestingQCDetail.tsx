'use client'

import React, { useState, useCallback } from 'react'
import useSWR from 'swr'
import {
  ClipboardList, CheckCircle2, XCircle, Clock, Circle,
  Download, Plus, FileText, Printer, Eye,
  Paperclip, Wrench, AlertTriangle, ThumbsUp,
  ChevronRight, RotateCcw, Play,
} from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

function fmt(d?: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
function fmtDate(d?: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

// ── Result donut (pure SVG) ───────────────────────────────────────────────────
function DonutChart({ passed, failed, pending, total }: { passed: number; failed: number; pending: number; total: number }) {
  const r = 54
  const cx = 70
  const cy = 70
  const circ = 2 * Math.PI * r

  const passedPct  = total > 0 ? passed  / total : 0
  const failedPct  = total > 0 ? failed  / total : 0
  const pendingPct = total > 0 ? pending / total : 0
  const completedPct = total > 0 ? (passed + failed) / total : 0

  // segments: passed=green, failed=red, pending=orange, rest=gray
  function segment(pct: number, offset: number, color: string) {
    const dash = pct * circ
    const gap  = circ - dash
    return (
      <circle
        cx={cx} cy={cy} r={r}
        fill="none" stroke={color} strokeWidth={14}
        strokeDasharray={`${dash} ${gap}`}
        strokeDashoffset={-offset * circ}
        transform={`rotate(-90 ${cx} ${cy})`}
      />
    )
  }

  return (
    <svg width={140} height={140} viewBox="0 0 140 140">
      {/* base track */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e5e7eb" strokeWidth={14} />
      {segment(pendingPct,  passedPct + failedPct, '#f97316')}
      {segment(failedPct,   passedPct,             '#ef4444')}
      {segment(passedPct,   0,                     '#22c55e')}
      <text x={cx} y={cy - 6} textAnchor="middle" className="text-sm font-bold" fill="#111827" fontSize={18} fontWeight={700}>
        {Math.round(completedPct * 100)}%
      </text>
      <text x={cx} y={cy + 14} textAnchor="middle" fill="#6b7280" fontSize={11}>
        Completed
      </text>
    </svg>
  )
}

// ── Status chip ───────────────────────────────────────────────────────────────
function Chip({ label }: { label: string }) {
  const map: Record<string, string> = {
    'High':                'bg-red-100 text-red-700 border border-red-200',
    'Critical':            'bg-red-100 text-red-700 border border-red-200',
    'Medium':              'bg-yellow-100 text-yellow-700 border border-yellow-200',
    'Low':                 'bg-green-100 text-green-700 border border-green-200',
    'QC Pending':          'bg-blue-100 text-blue-700 border border-blue-200',
    'QC Approved':         'bg-green-100 text-green-700 border border-green-200',
    'Testing Pending':     'bg-gray-100 text-gray-600 border border-gray-200',
    'Testing In Progress': 'bg-blue-100 text-blue-700 border border-blue-200',
    'Ready for Dispatch':  'bg-teal-100 text-teal-700 border border-teal-200',
    'Passed':              'bg-green-100 text-green-700',
    'Failed':              'bg-red-100 text-red-700',
    'Pending':             'bg-orange-100 text-orange-700',
    'In Progress':         'bg-blue-100 text-blue-700',
    'Not Executed':        'bg-gray-100 text-gray-500',
  }
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold ${map[label] ?? 'bg-gray-100 text-gray-600'}`}>
      {label}
    </span>
  )
}

// ── 5-step status stepper ─────────────────────────────────────────────────────
const STEPS = [
  { label: 'Testing Pending',     short: 'Testing\nPending'     },
  { label: 'Testing In Progress', short: 'Testing\nIn Progress' },
  { label: 'QC Pending',          short: 'QC\nPending'          },
  { label: 'QC Approved',         short: 'QC\nApproved'         },
  { label: 'Ready for Dispatch',  short: 'Ready for\nDispatch'  },
]
function statusStep(status?: string) {
  const idx = STEPS.findIndex(s => s.label === status)
  return idx >= 0 ? idx : 0
}
function StatusStepper({ status, dates }: { status?: string; dates: (string | null | undefined)[] }) {
  const active = statusStep(status)
  return (
    <div className="flex items-start gap-0">
      {STEPS.map((s, i) => {
        const done    = i < active
        const current = i === active
        return (
          <React.Fragment key={s.label}>
            <div className="flex flex-col items-center" style={{ minWidth: 72 }}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 text-xs font-bold transition-colors
                ${done    ? 'bg-blue-600 border-blue-600 text-white'
                : current ? 'bg-white border-blue-600 text-blue-600'
                : 'bg-white border-gray-300 text-gray-400'}`}
              >
                {done ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
              </div>
              <div className="mt-1.5 text-center">
                {s.short.split('\n').map((line, li) => (
                  <div key={li} className={`text-[10px] leading-tight ${current ? 'text-blue-600 font-semibold' : done ? 'text-blue-500' : 'text-gray-400'}`}>
                    {line}
                  </div>
                ))}
                {dates[i] && (
                  <div className="text-[9px] text-gray-400 mt-0.5">{fmtDate(dates[i])}</div>
                )}
              </div>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-0.5 mt-4 ${done ? 'bg-blue-600' : 'bg-gray-200'}`} />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

// ── Result icon ───────────────────────────────────────────────────────────────
function ResultIcon({ result }: { result?: string }) {
  if (result === 'Passed')   return <CheckCircle2 className="w-4 h-4 text-green-500" />
  if (result === 'Failed')   return <XCircle className="w-4 h-4 text-red-500" />
  if (result === 'Pending')  return <Clock className="w-4 h-4 text-orange-400" />
  return <Circle className="w-4 h-4 text-gray-300" />
}

// ── Add Reading modal ─────────────────────────────────────────────────────────
function AddReadingModal({
  params,
  orderId,
  onClose,
  onSaved,
}: {
  params: any[]
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [paramId,   setParamId]   = useState(params[0]?.id ?? '')
  const [actual,    setActual]    = useState('')
  const [result,    setResult]    = useState<'Passed' | 'Failed' | 'Pending'>('Pending')
  const [remarks,   setRemarks]   = useState('')
  const [testedBy,  setTestedBy]  = useState('')
  const [saving,    setSaving]    = useState(false)
  const [saveError, setSaveError] = useState('')

  const selectedParam = params.find(p => p.id === paramId)

  async function handleSave() {
    setSaveError('')
    if (!paramId || !actual.trim() || !testedBy.trim()) {
      setSaveError('Select a parameter and enter the actual value and tester.');
      return
    }
    setSaving(true)
    try {
      const response = await fetch(`/api/testing-qc/${orderId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type:           'reading',
          parameter_id:   paramId,
          parameter_name: selectedParam?.parameter_name ?? '',
          required_value: selectedParam?.required_value ?? '',
          actual_value:   actual,
          uom:            selectedParam?.uom ?? '',
          result,
          remarks,
          tested_by:      testedBy,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Unable to save test reading')
      onSaved()
      onClose()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save test reading')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
        <h3 className="text-sm font-bold text-gray-800 mb-4">Add Test Reading</h3>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Parameter</label>
            <select value={paramId} onChange={e => setParamId(e.target.value)}
              className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs">
              {params.map(p => <option key={p.id} value={p.id}>{p.parameter_name}</option>)}
            </select>
          </div>
          {selectedParam && (
            <div className="bg-blue-50 rounded px-3 py-2 text-xs text-blue-700">
              Required: <strong>{selectedParam.required_value} {selectedParam.uom}</strong> &nbsp;|&nbsp; Method: {selectedParam.test_method}
            </div>
          )}
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="text-xs font-medium text-gray-600 block mb-1">Actual Value</label>
              <input value={actual} onChange={e => setActual(e.target.value)}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs" placeholder="e.g. 10.2" />
            </div>
            <div className="w-28">
              <label className="text-xs font-medium text-gray-600 block mb-1">Result</label>
              <select value={result} onChange={e => setResult(e.target.value as any)}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs">
                <option value="Passed">Passed</option>
                <option value="Failed">Failed</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Tested By</label>
            <input value={testedBy} onChange={e => setTestedBy(e.target.value)}
              className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs" placeholder="Operator name" />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Remarks</label>
            <textarea value={remarks} onChange={e => setRemarks(e.target.value)}
              className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs" rows={2} />
          </div>
        </div>
        {saveError && <p role="alert" className="mt-3 text-xs text-red-700">{saveError}</p>}
        <div className="flex gap-2 mt-4 justify-end">
          <button onClick={onClose} className="px-4 py-1.5 text-xs border border-gray-200 rounded text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-4 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Reading'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
interface Props {
  orderId: string
  onBack?: () => void
}

const TABS = [
  { id: 'test-plan',    label: 'Test Plan',      icon: <ClipboardList className="w-3.5 h-3.5" /> },
  { id: 'execution',    label: 'Test Execution',  icon: <Play className="w-3.5 h-3.5" /> },
  { id: 'qc-checklist', label: 'QC Checklist',   icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  { id: 'defects',      label: 'Defects / Rework', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  { id: 'documents',    label: 'Documents',       icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'approval',     label: 'Approval',        icon: <ThumbsUp className="w-3.5 h-3.5" /> },
  { id: 'history',      label: 'History',         icon: <RotateCcw className="w-3.5 h-3.5" /> },
]

export default function TestingQCDetail({ orderId, onBack }: Props) {
  const [tab,            setTab]            = useState('test-plan')
  const [showReadingDlg, setShowReadingDlg] = useState(false)
  const [advancing,      setAdvancing]      = useState(false)
  const [showParameterForm, setShowParameterForm] = useState(false)
  const [parameterName, setParameterName] = useState('')
  const [requiredValue, setRequiredValue] = useState('')
  const [parameterUom, setParameterUom] = useState('')
  const [testMethod, setTestMethod] = useState('')
  const [specRange, setSpecRange] = useState('')
  const [parameterMandatory, setParameterMandatory] = useState(true)
  const [savingParameter, setSavingParameter] = useState(false)
  const [parameterError, setParameterError] = useState('')
  const [readingNotice, setReadingNotice] = useState('')

  const { data, error, isLoading, mutate } = useSWR(
    `/api/testing-qc/${orderId}`,
    fetcher,
    { refreshInterval: 30000 }
  )

  async function saveParameter() {
    setParameterError('')
    if (!parameterName.trim() || !requiredValue.trim()) {
      setParameterError('Test parameter and required value are mandatory.')
      return
    }
    setSavingParameter(true)
    try {
      const response = await fetch(`/api/testing-qc/${orderId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'parameter', parameter_name: parameterName.trim(),
          required_value: requiredValue.trim(), uom: parameterUom.trim(),
          specification_range: specRange.trim(), test_method: testMethod.trim(),
          is_mandatory: parameterMandatory,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Unable to save test parameter')
      await mutate()
      setParameterName(''); setRequiredValue(''); setParameterUom('')
      setTestMethod(''); setSpecRange(''); setShowParameterForm(false)
      setReadingNotice('Test parameter saved. You can now add its reading.')
    } catch (error) {
      setParameterError(error instanceof Error ? error.message : 'Unable to save test parameter')
    } finally { setSavingParameter(false) }
  }

  function openAddReading() {
    if (parameters.length === 0) {
      setTab('test-plan')
      setShowParameterForm(true)
      setReadingNotice('Add at least one approved test parameter before recording a reading.')
      return
    }
    setReadingNotice('')
    setShowReadingDlg(true)
  }

  const handleAction = useCallback(async (action: string) => {
    setAdvancing(true)
    try {
      await fetch('/api/testing-qc', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: orderId, action }),
      })
      mutate()
    } finally {
      setAdvancing(false)
    }
  }, [orderId, mutate])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-400">
        Loading testing order...
      </div>
    )
  }
  if (error || !data?.order) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-red-500">
        Failed to load testing order. Run SQL migration 041_testing_qc.sql first.
      </div>
    )
  }

  const order:      any   = data.order
  const parameters: any[] = data.parameters ?? []
  const readings:   any[] = data.readings   ?? []
  const qcItems:    any[] = data.qc_items   ?? []
  const defects:    any[] = data.defects    ?? []

  const totalParams  = parameters.length
  const passedParams = parameters.filter(p => p.status === 'Passed').length
  const failedParams = parameters.filter(p => p.status === 'Failed').length
  const pendingParams = totalParams - passedParams - failedParams

  const stepDates = [
    order.created_at,
    order.testing_started_on,
    order.testing_completed_on,
    order.qc_approved_on,
    null,
  ]

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* ── Top header bar ── */}
      <div className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBack && (
            <button onClick={onBack} className="text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1">
              <ChevronRight className="w-3.5 h-3.5 rotate-180" /> Back
            </button>
          )}
          <h1 className="text-sm font-bold text-gray-800">Testing &amp; QC</h1>
          <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
          <span className="text-sm text-blue-600 font-semibold">{order.testing_order_no}</span>
        </div>
        <div className="flex items-center gap-2">
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded text-xs text-gray-600 hover:bg-gray-50">
            <Printer className="w-3.5 h-3.5" /> Print Report
          </button>
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded text-xs text-gray-600 hover:bg-gray-50">
            <Eye className="w-3.5 h-3.5" /> View Assembly
          </button>
        </div>
      </div>

      <div className="px-6 py-4 max-w-[1600px] mx-auto">
        {/* ── Order Information card ── */}
        <div className="bg-white border border-gray-200 rounded-lg p-5 mb-4">
          <h2 className="text-sm font-bold text-gray-800 mb-4">Order Information</h2>
          <div className="flex gap-6">
            {/* Left: order fields grid */}
            <div className="flex-1 grid grid-cols-4 gap-x-8 gap-y-3 text-xs">
              <div>
                <div className="text-gray-500 mb-0.5">Testing Order No</div>
                <div className="text-blue-600 font-semibold">{order.testing_order_no ?? '—'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Customer Order No</div>
                <div className="text-blue-600 font-semibold">{order.customer_order_no ?? '—'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Quantity</div>
                <div className="text-gray-800 font-medium">{order.test_qty ?? 0} {order.uom ?? 'Nos'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Assembly Completed On</div>
                <div className="text-gray-800">{fmt(order.assembly_completed_on)}</div>
              </div>

              <div>
                <div className="text-gray-500 mb-0.5">Assembly Order No</div>
                <div className="text-blue-600 font-semibold">{order.asm_number ?? '—'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Product / Pump Model</div>
                <div className="text-gray-800 font-medium">{order.pump_model ?? order.component_name ?? '—'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Test Type</div>
                <div className="text-gray-800 font-medium">{order.test_type ?? 'Hydro + Performance'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Testing Started On</div>
                <div className="text-gray-800">{fmt(order.testing_started_on)}</div>
              </div>

              <div>
                <div className="text-gray-500 mb-0.5">Customer</div>
                <div className="text-gray-800 font-medium">{order.customer_name ?? '—'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Serial No</div>
                <div className="text-gray-800 font-medium">{order.serial_no ?? '—'}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">Priority</div>
                <Chip label={order.priority ?? 'Medium'} />
              </div>
              <div>
                <div className="text-gray-500 mb-0.5">QC Status</div>
                <Chip label={order.qc_status ?? 'QC Pending'} />
              </div>
            </div>
            {/* Right: pump image placeholder */}
            <div className="w-28 h-20 bg-gray-100 rounded-lg border border-gray-200 flex items-center justify-center flex-shrink-0">
              <span className="text-xs text-gray-400 text-center leading-tight">Pump<br/>Image</span>
            </div>
          </div>
        </div>

        {/* ── Main content + right sidebar ── */}
        <div className="flex gap-4">
          {/* ── Left: tabs + tab content ── */}
          <div className="flex-1 min-w-0">
            {/* Tabs */}
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden mb-4">
              <div className="flex border-b border-gray-200 overflow-x-auto">
                {TABS.map(t => (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`flex items-center gap-1.5 px-4 py-3 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                      tab === t.id
                        ? 'border-blue-600 text-blue-600 bg-blue-50/50'
                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {t.icon}{t.label}
                  </button>
                ))}
              </div>

              {/* ─ Test Plan tab ─ */}
              {tab === 'test-plan' && (
                <div className="p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-gray-800">Test Plan / Parameters</h3>
                    <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded text-xs text-gray-600 hover:bg-gray-50">
                      <Download className="w-3.5 h-3.5" /> Download Test Plan
                    </button>
                  </div>
                  <div className="mb-4">
                    <button onClick={() => { setShowParameterForm(v => !v); setParameterError('') }}
                      className="px-3 py-2 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">
                      + Add Test Parameter
                    </button>
                    {readingNotice && <p role="status" className="mt-2 text-xs text-blue-700">{readingNotice}</p>}
                    {showParameterForm && (
                      <div className="mt-3 p-4 border rounded-lg bg-blue-50/40 space-y-3">
                        <p className="text-xs font-semibold text-gray-800">Define an actual test requirement before entering results</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="text-xs">Parameter name *<input value={parameterName} onChange={e => setParameterName(e.target.value)} className="mt-1 block w-full border rounded p-2" placeholder="e.g. Pressure test" /></label>
                          <label className="text-xs">Required value *<input value={requiredValue} onChange={e => setRequiredValue(e.target.value)} className="mt-1 block w-full border rounded p-2" placeholder="Approved specification" /></label>
                          <label className="text-xs">Specification / range<input value={specRange} onChange={e => setSpecRange(e.target.value)} className="mt-1 block w-full border rounded p-2" /></label>
                          <label className="text-xs">Test method<input value={testMethod} onChange={e => setTestMethod(e.target.value)} className="mt-1 block w-full border rounded p-2" /></label>
                          <label className="text-xs">Unit of measure<input value={parameterUom} onChange={e => setParameterUom(e.target.value)} className="mt-1 block w-full border rounded p-2" /></label>
                        </div>
                        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={parameterMandatory} onChange={e => setParameterMandatory(e.target.checked)} />Mandatory test</label>
                        {parameterError && <p role="alert" className="text-xs text-red-700">{parameterError}</p>}
                        <div className="flex gap-2">
                          <button onClick={saveParameter} disabled={savingParameter} className="px-3 py-2 bg-blue-600 text-white rounded text-xs disabled:opacity-50">{savingParameter ? 'Saving...' : 'Save Parameter'}</button>
                          <button onClick={() => setShowParameterForm(false)} className="px-3 py-2 border rounded text-xs">Cancel</button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600 w-8">#</th>
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Test Parameter</th>
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Specification / Range</th>
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Test Method</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Required Value</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">UOM</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Mandatory</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parameters.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-3 py-8 text-center text-gray-400">
                              No test parameters defined. Parameters are seeded from the test plan for this order.
                            </td>
                          </tr>
                        ) : (
                          parameters.map((p: any, i: number) => (
                            <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50">
                              <td className="px-3 py-2.5 text-gray-500">{p.seq_no ?? i + 1}</td>
                              <td className="px-3 py-2.5 text-gray-800 font-medium">{p.parameter_name}</td>
                              <td className="px-3 py-2.5 text-gray-600">{p.specification_range ?? '—'}</td>
                              <td className="px-3 py-2.5 text-gray-600">{p.test_method ?? '—'}</td>
                              <td className="px-3 py-2.5 text-center text-gray-800">{p.required_value ?? '—'}</td>
                              <td className="px-3 py-2.5 text-center text-gray-600">{p.uom ?? '—'}</td>
                              <td className="px-3 py-2.5 text-center">
                                {p.is_mandatory ? <CheckCircle2 className="w-4 h-4 text-green-500 mx-auto" /> : <Circle className="w-4 h-4 text-gray-300 mx-auto" />}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  {parameters.length > 0 && (
                    <p className="text-xs text-gray-400 mt-2">Total Parameters: {totalParams}</p>
                  )}

                  {/* Test Progress */}
                  <div className="mt-6 grid grid-cols-2 gap-6">
                    <div>
                      <h3 className="text-sm font-bold text-gray-800 mb-4">Test Progress</h3>
                      <div className="flex items-center gap-6">
                        <DonutChart passed={passedParams} failed={failedParams} pending={pendingParams} total={totalParams || 1} />
                        <div className="space-y-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full bg-green-500 flex-shrink-0" />
                            <span className="text-gray-600">Passed</span>
                            <span className="ml-auto font-semibold text-gray-800">{passedParams} ({totalParams > 0 ? Math.round(passedParams/totalParams*100) : 0}%)</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full bg-red-500 flex-shrink-0" />
                            <span className="text-gray-600">Failed</span>
                            <span className="ml-auto font-semibold text-gray-800">{failedParams} ({totalParams > 0 ? Math.round(failedParams/totalParams*100) : 0}%)</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full bg-orange-400 flex-shrink-0" />
                            <span className="text-gray-600">Pending</span>
                            <span className="ml-auto font-semibold text-gray-800">{pendingParams} ({totalParams > 0 ? Math.round(pendingParams/totalParams*100) : 0}%)</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full bg-gray-300 flex-shrink-0" />
                            <span className="text-gray-600">Not Executed</span>
                            <span className="ml-auto font-semibold text-gray-800">0 (0%)</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Overall Remarks */}
                    <div>
                      <h3 className="text-sm font-bold text-gray-800 mb-3">Overall Remarks</h3>
                      <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 min-h-[60px] text-xs text-gray-700 mb-3">
                        {order.overall_remarks || 'No remarks added yet.'}
                      </div>
                      <div className="flex gap-6 text-xs text-gray-500">
                        <div>
                          <div className="font-medium text-gray-700">Tested By</div>
                          <div>{order.tested_by ?? '—'}</div>
                        </div>
                        <div>
                          <div className="font-medium text-gray-700">Last Updated</div>
                          <div>{fmt(order.updated_at)}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Recent Test Readings */}
                  {readings.length > 0 && (
                    <div className="mt-6">
                      <h3 className="text-sm font-bold text-gray-800 mb-3">Recent Test Readings</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-gray-100">
                              <th className="px-2 py-2 text-left font-semibold text-gray-600">Parameter</th>
                              <th className="px-2 py-2 text-center font-semibold text-gray-600">Required Value</th>
                              <th className="px-2 py-2 text-center font-semibold text-gray-600">Actual Value</th>
                              <th className="px-2 py-2 text-center font-semibold text-gray-600">UOM</th>
                              <th className="px-2 py-2 text-center font-semibold text-gray-600">Result</th>
                              <th className="px-2 py-2 text-center font-semibold text-gray-600">Tested By</th>
                              <th className="px-2 py-2 text-center font-semibold text-gray-600">Tested On</th>
                            </tr>
                          </thead>
                          <tbody>
                            {readings.slice(0, 5).map((r: any) => (
                              <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50">
                                <td className="px-2 py-2 text-gray-700">{r.parameter_name}</td>
                                <td className="px-2 py-2 text-center text-gray-600">{r.required_value ?? '—'}</td>
                                <td className="px-2 py-2 text-center text-gray-800 font-medium">{r.actual_value ?? '—'}</td>
                                <td className="px-2 py-2 text-center text-gray-500">{r.uom ?? '—'}</td>
                                <td className="px-2 py-2 text-center">
                                  <Chip label={r.result ?? 'Pending'} />
                                </td>
                                <td className="px-2 py-2 text-center text-gray-600">{r.tested_by ?? '—'}</td>
                                <td className="px-2 py-2 text-center text-gray-500">{fmt(r.tested_on)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {readings.length > 5 && (
                        <button onClick={() => setTab('execution')} className="text-xs text-blue-600 hover:underline mt-2">
                          View all readings &rarr;
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ─ Test Execution tab ─ */}
              {tab === 'execution' && (
                <div className="p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-gray-800">Test Execution — All Readings</h3>
                    <button
                      onClick={openAddReading}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded text-xs hover:bg-blue-700"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Reading
                    </button>
                  </div>
                  {readings.length === 0 ? (
                    <div className="py-12 text-center text-gray-400 text-xs">No readings recorded yet. Click "Add Reading" to log a test result.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Parameter</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Required</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Actual</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">UOM</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Result</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Tested By</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Tested On</th>
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {readings.map((r: any) => (
                          <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50">
                            <td className="px-3 py-2.5 text-gray-800">{r.parameter_name}</td>
                            <td className="px-3 py-2.5 text-center text-gray-600">{r.required_value ?? '—'}</td>
                            <td className="px-3 py-2.5 text-center font-medium text-gray-800">{r.actual_value ?? '—'}</td>
                            <td className="px-3 py-2.5 text-center text-gray-500">{r.uom ?? '—'}</td>
                            <td className="px-3 py-2.5 text-center"><Chip label={r.result ?? 'Pending'} /></td>
                            <td className="px-3 py-2.5 text-center text-gray-600">{r.tested_by ?? '—'}</td>
                            <td className="px-3 py-2.5 text-center text-gray-500">{fmt(r.tested_on)}</td>
                            <td className="px-3 py-2.5 text-gray-500 truncate max-w-[120px]">{r.remarks ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* ─ QC Checklist tab ─ */}
              {tab === 'qc-checklist' && (
                <div className="p-5">
                  <h3 className="text-sm font-bold text-gray-800 mb-4">QC Checklist Summary</h3>
                  {qcItems.length === 0 ? (
                    <div className="py-12 text-center text-gray-400 text-xs">No QC checklist items. Items are created when the order moves to QC Pending.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">QC Checkpoint</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Total</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Checked</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Passed</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Failed</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {qcItems.map((q: any) => (
                          <tr key={q.id} className="border-b border-gray-50 hover:bg-gray-50">
                            <td className="px-3 py-2.5 text-gray-800 font-medium">{q.checkpoint_name}</td>
                            <td className="px-3 py-2.5 text-center text-gray-600">{q.total_points}</td>
                            <td className="px-3 py-2.5 text-center text-gray-600">{q.checked_points}</td>
                            <td className="px-3 py-2.5 text-center text-green-600 font-semibold">{q.passed_points}</td>
                            <td className="px-3 py-2.5 text-center text-red-500">{q.failed_points}</td>
                            <td className="px-3 py-2.5 text-center"><Chip label={q.status ?? 'Pending'} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* ─ Defects / Rework tab ─ */}
              {tab === 'defects' && (
                <div className="p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-gray-800">Defects &amp; Rework</h3>
                    <button
                      onClick={() => {/* future: add defect dialog */}}
                      className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded text-xs text-gray-600 hover:bg-gray-50"
                    >
                      <Plus className="w-3.5 h-3.5" /> Raise Rework
                    </button>
                  </div>
                  {defects.length === 0 ? (
                    <div className="py-12 text-center text-gray-400 text-xs">No defects recorded for this testing order.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Defect Code</th>
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Description</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Type</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Identified By</th>
                          <th className="px-3 py-2.5 text-center font-semibold text-gray-600">Status</th>
                          <th className="px-3 py-2.5 text-left font-semibold text-gray-600">Action Taken</th>
                        </tr>
                      </thead>
                      <tbody>
                        {defects.map((d: any) => (
                          <tr key={d.id} className="border-b border-gray-50 hover:bg-gray-50">
                            <td className="px-3 py-2.5 text-blue-600 font-semibold">{d.defect_code ?? '—'}</td>
                            <td className="px-3 py-2.5 text-gray-800">{d.defect_description}</td>
                            <td className="px-3 py-2.5 text-center"><Chip label={d.defect_type ?? 'Minor'} /></td>
                            <td className="px-3 py-2.5 text-center text-gray-600">{d.identified_by ?? '—'}</td>
                            <td className="px-3 py-2.5 text-center"><Chip label={d.status ?? 'Open'} /></td>
                            <td className="px-3 py-2.5 text-gray-600">{d.action_taken ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* ─ Documents tab ─ */}
              {tab === 'documents' && (
                <div className="p-5">
                  <h3 className="text-sm font-bold text-gray-800 mb-4">Documents</h3>
                  <div className="py-12 text-center text-gray-400 text-xs">No documents attached. Click to upload test reports, certificates, or drawings.</div>
                </div>
              )}

              {/* ─ Approval tab ─ */}
              {tab === 'approval' && (
                <div className="p-5">
                  <h3 className="text-sm font-bold text-gray-800 mb-4">QC Approval</h3>
                  <div className="grid grid-cols-2 gap-4 text-xs mb-4">
                    <div className="bg-gray-50 rounded-lg p-3">
                      <div className="text-gray-500 mb-1">QC Approved By</div>
                      <div className="text-gray-800 font-medium">{order.qc_approved_by ?? '—'}</div>
                    </div>
                    <div className="bg-gray-50 rounded-lg p-3">
                      <div className="text-gray-500 mb-1">QC Approved On</div>
                      <div className="text-gray-800 font-medium">{fmt(order.qc_approved_on)}</div>
                    </div>
                  </div>
                  {order.status === 'QC Pending' && (
                    <button
                      onClick={() => handleAction('approve_qc')}
                      disabled={advancing}
                      className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded text-xs font-semibold hover:bg-green-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Approve QC
                    </button>
                  )}
                </div>
              )}

              {/* ─ History tab ─ */}
              {tab === 'history' && (
                <div className="p-5">
                  <h3 className="text-sm font-bold text-gray-800 mb-4">History</h3>
                  <div className="space-y-3 text-xs">
                    {[
                      { date: order.created_at,          label: 'Testing order created',         by: order.tested_by },
                      { date: order.testing_started_on,  label: 'Testing started',               by: order.tested_by },
                      { date: order.testing_completed_on,label: 'Testing completed / QC Pending', by: order.tested_by },
                      { date: order.qc_approved_on,      label: 'QC Approved',                   by: order.qc_approved_by },
                    ].filter(e => e.date).map((e, i) => (
                      <div key={i} className="flex items-start gap-3">
                        <div className="w-2 h-2 rounded-full bg-blue-500 mt-1 flex-shrink-0" />
                        <div>
                          <div className="text-gray-800 font-medium">{e.label}</div>
                          <div className="text-gray-400">{fmt(e.date)}{e.by ? ` · ${e.by}` : ''}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ── Bottom status stepper ── */}
            <div className="bg-white border border-gray-200 rounded-lg px-6 py-4">
              <StatusStepper status={order.status} dates={stepDates} />
            </div>
          </div>

          {/* ── Right sidebar ── */}
          <div className="w-64 flex-shrink-0 space-y-4">
            {/* Status Overview */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-800 mb-3">Status Overview</h3>
              <StatusStepper status={order.status} dates={stepDates} />
            </div>

            {/* Result Summary */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-800 mb-3">Result Summary</h3>
              <div className="flex items-center gap-3 mb-3">
                <div className="flex-1 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-gray-600"><Download className="w-3 h-3 text-gray-400" /> Total Tests</span>
                    <span className="font-bold text-gray-800">{totalParams}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-gray-600"><CheckCircle2 className="w-3 h-3 text-green-500" /> Passed</span>
                    <span className="font-bold text-green-600">{passedParams}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-gray-600"><XCircle className="w-3 h-3 text-red-500" /> Failed</span>
                    <span className="font-bold text-red-500">{failedParams}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-gray-600"><Clock className="w-3 h-3 text-orange-400" /> Pending</span>
                    <span className="font-bold text-orange-500">{pendingParams}</span>
                  </div>
                </div>
                <DonutChart passed={passedParams} failed={failedParams} pending={pendingParams} total={totalParams || 1} />
              </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-800 mb-3">Quick Actions</h3>
              <div className="space-y-2">
                {/* Start / Continue Testing */}
                <button
                  onClick={() => handleAction('start_testing')}
                  disabled={advancing || !['Testing Pending', 'Testing In Progress'].includes(order.status)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  Start / Continue Testing
                </button>
                {/* Mark QC Pending — moves Testing In Progress → QC Pending */}
                <button
                  onClick={() => handleAction('qc_pending')}
                  disabled={advancing || order.status !== 'Testing In Progress'}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  Mark Testing Complete
                </button>
                {/* Add Test Reading */}
                <button
                  onClick={() => { if (parameters.length > 0) setTab('execution'); openAddReading() }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded border border-blue-300 text-blue-600 text-xs font-semibold hover:bg-blue-50 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Test Reading
                </button>
                {/* Add QC Observation */}
                <button
                  onClick={() => setTab('qc-checklist')}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded border border-blue-300 text-blue-600 text-xs font-semibold hover:bg-blue-50 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Add QC Observation
                </button>
                {/* Raise Rework */}
                <button
                  onClick={() => setTab('defects')}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded border border-blue-300 text-blue-600 text-xs font-semibold hover:bg-blue-50 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Raise Rework
                </button>
                {/* Approve QC — QC Pending → QC Approved */}
                <button
                  onClick={() => handleAction('approve_qc')}
                  disabled={advancing || order.status !== 'QC Pending'}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded bg-green-600 text-white text-xs font-semibold hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve QC
                </button>
                {/* Ready for Dispatch — QC Approved → Ready for Dispatch */}
                <button
                  onClick={() => handleAction('ready_dispatch')}
                  disabled={advancing || order.status !== 'QC Approved'}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Mark Ready for Dispatch
                </button>
              </div>
            </div>

            {/* Shortcuts */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-800 mb-3">Shortcuts</h3>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { icon: <Paperclip className="w-5 h-5 text-blue-500" />, label: 'Attachments' },
                  { icon: <Wrench className="w-5 h-5 text-blue-500" />,    label: 'Calibration\nRecords' },
                  { icon: <Printer className="w-5 h-5 text-blue-500" />,   label: 'Print Report' },
                  { icon: <Eye className="w-5 h-5 text-blue-500" />,       label: 'View Assembly' },
                ].map(s => (
                  <button key={s.label} className="flex flex-col items-center gap-1.5 p-2 rounded-lg border border-gray-100 hover:bg-gray-50 transition-colors">
                    <div className="w-9 h-9 rounded-full border-2 border-blue-100 flex items-center justify-center bg-blue-50">
                      {s.icon}
                    </div>
                    {s.label.split('\n').map((line, li) => (
                      <span key={li} className="text-[9px] text-gray-500 text-center leading-tight">{line}</span>
                    ))}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Reading dialog */}
      {showReadingDlg && parameters.length > 0 && (
        <AddReadingModal
          params={parameters}
          orderId={orderId}
          onClose={() => setShowReadingDlg(false)}
          onSaved={() => mutate()}
        />
      )}
    </div>
  )
}
