'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Plus, X, Printer, AlertCircle, Loader2, FileWarning } from 'lucide-react'
import { FlashWorkflowPanel } from './flash-reports/FlashWorkflowPanel'
import {
  FlashReportSheet,
  EMPTY_FLASH_REPORT,
  type FlashReportData,
} from './flash-reports/FlashReportSheet'

interface FlashReportRecord extends FlashReportData {
  coordinator_id?: string
  related_job_order_id?: string
  status?: string
  review_state?: string
  root_cause?: string
  id: string
  created_at: string
}

function todayISO() {
  return new Date().toISOString().split('T')[0]
}

export function FlashReports() {
  const [users, setUsers] = useState<any[]>([])
  const [jobs, setJobs] = useState<any[]>([])
  const [me, setMe] = useState('')
  const [reports, setReports] = useState<FlashReportRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [listFilter, setListFilter] = useState<'All'|'Open'|'Pending Closure'|'Closed'>('All')
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<FlashReportRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = React.useRef<HTMLDivElement>(null)

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch('/api/flash-reports')
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load flash reports.')
        return
      }
      setReports(json.reports ?? [])
      setViewingReport(current=>current?(json.reports||[]).find((r:FlashReportRecord)=>r.id===current.id)||current:null)
    } catch {
      setLoadError('Failed to load flash reports.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchReports()
    fetch('/api/flash-reports/options').then(r=>r.json()).then(d=>{if(d.users){setUsers(d.users);setJobs(d.jobs||[]);setMe(d.me||'')}}).catch(()=>{})
  }, [fetchReports])
  useEffect(()=>{const q=new URLSearchParams(window.location.search).get('report');if(!q||!reports.length)return;const match=reports.find(r=>r.id===q);if(match)setViewingReport(match)},[reports])

  const handlePrint = async () => {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingReport) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `Flash-Report-${viewingReport.fr_no}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate flash report PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  const weeklyQueue = reports.filter(r=>r.status==='Open')
  const pendingClosure = reports.filter(r=>r.status==='Awaiting Approval')
  const filteredReports=reports.filter(r=>listFilter==='All'||(listFilter==='Open'&&r.status==='Open')||(listFilter==='Pending Closure'&&r.status==='Awaiting Approval')||(listFilter==='Closed'&&r.status==='Closed'))
  const yearlyCounts=reports.reduce<Record<string,Record<string,number>>>((acc,r)=>{
    const year=(r.report_date||r.created_at||'').slice(0,4)||'Unknown'
    const cat=r.root_cause||'Unclassified';if(!acc[year])acc[year]={};acc[year][cat]=(acc[year][cat]||0)+1;return acc
  },{})
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Flash Reports</h1>
          <p className="text-slate-500 mt-2">
            Create, save, and download Vithram India Flash Reports (Format No: QCD/R/09).
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Flash Report
        </Button>
      </div>

      <Card className="p-4 space-y-3">
        <h2 className="font-semibold">Flash Report Action Queue</h2>
        <p className="text-sm text-slate-600">{weeklyQueue.length} open reports · {pendingClosure.length} awaiting final closure. Actions are managed by the selected coordinator; closure is requested from one authorized approver.</p>
        <div className="flex flex-wrap gap-2">{(['All','Open','Pending Closure','Closed'] as const).map(filter=><Button key={filter} size="sm" variant={listFilter===filter?'default':'outline'} onClick={()=>setListFilter(filter)}>{filter}</Button>)}</div>
      </Card>
      <details className="border rounded-lg p-4"><summary className="cursor-pointer font-semibold">Yearly failure trends (recorded root causes)</summary><div className="overflow-x-auto mt-3"><table className="w-full text-sm"><thead><tr className="text-left border-b"><th>Year</th><th>Supply</th><th>QC</th><th>Design</th><th>Unclassified</th></tr></thead><tbody>{Object.entries(yearlyCounts).sort(([a],[b])=>b.localeCompare(a)).map(([year,counts])=><tr key={year} className="border-b"><td>{year}</td>{['Supply','QC','Design','Unclassified'].map(cat=><td key={cat}>{counts[cat]||0}</td>)}</tr>)}</tbody></table></div></details>
      {/* List */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading flash reports...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load flash reports</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : filteredReports.length === 0 ? (
        <Card className="p-10 text-center">
          <FileWarning className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No flash reports yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Flash Report&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredReports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{r.fr_no}</span>
                <span className="text-xs text-slate-500">
                  {r.report_date ? new Date(r.report_date).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p><span className="text-slate-500">Part:</span> {r.part_name || '—'}</p>
                <p><span className="text-slate-500">Supplier:</span> {r.supplier_name || '—'}</p>
              </div>
              <p className="text-xs text-slate-500">{r.status || 'Open'} · Root cause: {r.root_cause||'Unclassified'}</p>
              <p className="text-sm text-slate-600 line-clamp-2">
                {r.issue_details || 'No issue details recorded.'}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 gap-2 self-start"
                onClick={() => setViewingReport(r)}
              >
                View / Download
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* New Flash Report modal */}
      {showNewModal && (
        <NewFlashReportModal
          users={users}
          jobs={jobs}
          me={me}
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            setShowNewModal(false)
            fetchReports()
          }}
        />
      )}

      {/* View / print modal */}
      {viewingReport && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => { if (e.target === e.currentTarget) setViewingReport(null) }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">Flash Report — {viewingReport.fr_no}</h2>
              <div className="flex items-center gap-2">
                <Button size="sm" className="gap-2" onClick={handlePrint} disabled={isDownloadingPdf}>
                  {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  {isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setViewingReport(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div ref={printAreaRef} data-print-area className="overflow-x-auto bg-white">
              <FlashReportSheet data={viewingReport} editable={false} />
            </div>
            <FlashWorkflowPanel id={viewingReport.id} users={users} me={me} onRefresh={fetchReports} />
          </div>
        </div>
      )}
    </div>
  )
}

function NewFlashReportModal({
  users, jobs, me,
  onClose,
  onSaved,
}: {
  users: any[]
  jobs: any[]
  me: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<FlashReportData>({
    ...EMPTY_FLASH_REPORT,
    fr_no: 'Assigned on Save',
    report_date: todayISO(),
  })
  const [coordinator,setCoordinator]=useState('')
  const [joSearch,setJoSearch]=useState('')
  const [selectedJo,setSelectedJo]=useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(()=>{const p=users.find(u=>u.id===me);if(p)setForm(f=>({...f,request_by:p.name||p.email||''}))},[users,me])
  const handleChange = (field: keyof FlashReportData, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSave = async () => {
    setError(null)
    if (!form.part_name.trim() && !form.issue_details.trim()) {
      setError('Please fill in at least the Part Name and the Details of Non-conformance / Issue.')
      return
    }
    if(!coordinator){setError('Please select a coordinator.');return}
    setSaving(true)
    try {
      const res = await fetch('/api/flash-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({...form, coordinator_id:coordinator,related_job_order_id:selectedJo||null}),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save flash report.')
        return
      }
      onSaved()
    } catch {
      setError('Unexpected error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 relative p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">New Flash Report</h2>
          <button
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5 text-slate-600" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg mb-4 flex gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <FlashReportSheet data={form} editable onChange={handleChange} />
          <div className="grid md:grid-cols-2 gap-3 mt-4">
            <label className="text-sm font-medium">Add Coordinator *
              <select className="w-full border rounded-md p-2 mt-1" value={coordinator} onChange={e=>setCoordinator(e.target.value)}><option value="">Select existing user</option>{users.map(u=><option key={u.id} value={u.id}>{u.name||u.email} — {u.department}</option>)}</select>
            </label>
            <label className="text-sm font-medium">Related Job Order (optional)
              <input className="w-full border rounded-md p-2 mt-1" placeholder="Search JO, WO, component, vendor" value={joSearch} onChange={e=>setJoSearch(e.target.value)}/>
            </label>
          </div>
          <div className="max-h-40 overflow-y-auto border rounded-md mt-2 text-sm">
            <button type="button" className="block text-left w-full px-3 py-2 hover:bg-slate-100" onClick={()=>setSelectedJo('')}>No related Job Order</button>
            {jobs.filter((j:any)=>[j.jo_number,j.component_name,j.operation_name,j.vendor_name,j.work_orders?.wo_number].join(' ').toLowerCase().includes(joSearch.toLowerCase())).slice(0,35).map((j:any)=><button type="button" key={j.id} className={`block text-left w-full px-3 py-2 border-t hover:bg-slate-100 ${selectedJo===j.id?'bg-blue-50 font-semibold':''}`} onClick={()=>setSelectedJo(j.id)}>{j.jo_number} · {j.component_name||j.operation_name||'—'} · {j.vendor_name||'—'} · WO: {j.work_orders?.wo_number||'—'}</button>)}
          </div>
          {selectedJo&&<p className="text-xs text-blue-700 mt-1">Selected: {jobs.find(j=>j.id===selectedJo)?.jo_number} · Parent WO: {jobs.find(j=>j.id===selectedJo)?.work_orders?.wo_number||'—'}</p>}
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Flash Report'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
