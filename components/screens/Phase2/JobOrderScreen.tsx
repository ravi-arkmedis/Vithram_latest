'use client'

import React, { useState } from 'react'
import {
  CheckSquare,
  Link2,
  Printer,
  History,
  ChevronDown,
  Calendar,
  Upload,
  Download,
  Trash2,
  Pencil,
  Plus,
  FileText,
  MoreHorizontal,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface MaterialRow {
  id: number
  materialCode: string
  description: string
  heatBatchNo: string
  qty: number
  uom: string
  issueDate: string
  condition: 'Good' | 'Damaged' | 'Partial'
}

interface AttachmentRow {
  id: number
  name: string
  size: string
}

interface HistoryEntry {
  time: string
  user: string
  action: string
}

// ─── Small reusable pieces ────────────────────────────────────────────────────

function SectionHeader({ number, title }: { number: number; title: string }) {
  return (
    <div className="text-blue-600 font-semibold text-xs uppercase tracking-wide mb-3">
      {number}. {title}
    </div>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-xs text-gray-500 mb-1">{children}</div>
}

function ReadonlyField({ value, className = '' }: { value: string; className?: string }) {
  return (
    <div className={`border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white ${className}`}>
      {value}
    </div>
  )
}

function SelectField({ value, options }: { value: string; options: string[] }) {
  return (
    <select
      defaultValue={value}
      className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
    >
      {options.map(o => <option key={o}>{o}</option>)}
    </select>
  )
}

function StatusBadge({ label, color }: { label: string; color: string }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold border ${color}`}>
      {label}
    </span>
  )
}

function ConditionBadge({ condition }: { condition: string }) {
  const colors =
    condition === 'Good'    ? 'bg-green-100 text-green-700 border-green-200' :
    condition === 'Damaged' ? 'bg-red-100 text-red-700 border-red-200' :
                              'bg-orange-100 text-orange-700 border-orange-200'
  return <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${colors}`}>{condition}</span>
}

// ─── Initial Data ─────────────────────────────────────────────────────────────

const INITIAL_MATERIALS: MaterialRow[] = [
  {
    id:           1,
    materialCode: 'IMP-CASTING-01',
    description:  'Impeller Casting',
    heatBatchNo:  'HT-316-025',
    qty:          8,
    uom:          'Nos',
    issueDate:    '20-May-2026',
    condition:    'Good',
  },
]

const INITIAL_ATTACHMENTS: AttachmentRow[] = [
  { id: 1, name: 'Drawing_IMP-001_Rev03.pdf',      size: '1.2 MB' },
  { id: 2, name: 'Process_Sheet_OP-20.pdf',         size: '820 KB' },
  { id: 3, name: 'Inspection_Requirement.pdf',      size: '560 KB' },
  { id: 4, name: 'Packing_Instructions.pdf',        size: '430 KB' },
]

const HISTORY: HistoryEntry[] = [
  { time: '20-May-2026 09:30 AM', user: 'Rajesh Kumar (Planning)', action: 'Job Order created.' },
  { time: '20-May-2026 09:35 AM', user: 'Rajesh Kumar (Planning)', action: 'Materials added for issue.' },
  { time: '20-May-2026 09:40 AM', user: 'Rajesh Kumar (Planning)', action: 'Work Order linked.' },
]

// ─── Main Component ───────────────────────────────────────────────────────────

export function JobOrderScreen() {
  const [materials,    setMaterials]    = useState<MaterialRow[]>(INITIAL_MATERIALS)
  const [attachments,  setAttachments]  = useState<AttachmentRow[]>(INITIAL_ATTACHMENTS)
  const [historyTab,   setHistoryTab]   = useState<'log' | 'remarks'>('log')
  const [specialNotes, setSpecialNotes] = useState(
    'Maintain surface finish Ra 1.6.\nAll critical dimensions as per drawing DRG-IMP-001 Rev03.\n100% dimensional inspection required.'
  )

  function addMaterial() {
    setMaterials(prev => [
      ...prev,
      {
        id:           prev.length + 1,
        materialCode: '',
        description:  '',
        heatBatchNo:  '',
        qty:          0,
        uom:          'Nos',
        issueDate:    '',
        condition:    'Good',
      },
    ])
  }

  function removeMaterial(id: number) {
    setMaterials(prev => prev.filter(m => m.id !== id))
  }

  function removeAttachment(id: number) {
    setAttachments(prev => prev.filter(a => a.id !== id))
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">

      {/* ── Top Header ──────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Job Order</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Outsource an operation under Work Order to vendor and get the component back.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors">
            <CheckSquare size={13} />
            Check Material
          </button>
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors">
            <Link2 size={13} />
            Link Work Order
          </button>
          <button className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors">
            Submit JO
          </button>
          <button className="flex items-center gap-1 px-2.5 py-1.5 border border-gray-300 rounded-lg text-gray-500 hover:bg-gray-50 transition-colors">
            <MoreHorizontal size={14} />
          </button>
        </div>
      </div>

      {/* ── Body ────────────────────────────────────────────────────────────── */}
      <div className="flex-1 p-6 space-y-4">

        {/* Row 1 — Sections 1 & 2 */}
        <div className="grid grid-cols-2 gap-4">

          {/* Section 1: JO Information */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={1} title="Job Order Information" />
            <div className="grid grid-cols-4 gap-3">
              <div>
                <FieldLabel>Job Order No.</FieldLabel>
                <ReadonlyField value="JO-2026-00032" />
              </div>
              <div>
                <FieldLabel>JO Date</FieldLabel>
                <div className="flex items-center gap-1 border border-gray-200 rounded px-2.5 py-1.5 bg-white">
                  <span className="text-xs text-gray-800 flex-1">20-May-2026</span>
                  <Calendar size={12} className="text-gray-400" />
                </div>
              </div>
              <div>
                <FieldLabel>Status</FieldLabel>
                <StatusBadge label="Planned" color="bg-blue-50 text-blue-700 border-blue-200" />
              </div>
              <div>
                <FieldLabel>Priority</FieldLabel>
                <StatusBadge label="Medium" color="bg-orange-50 text-orange-700 border-orange-200" />
              </div>
            </div>
          </div>

          {/* Section 2: Linked Information */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={2} title="Linked Information" />
            <div className="grid grid-cols-4 gap-3">
              <div>
                <FieldLabel>Linked Work Order No.</FieldLabel>
                <div className="border border-gray-200 rounded px-2.5 py-1.5 text-xs text-blue-600 font-medium bg-white cursor-pointer hover:underline">
                  WO-2026-00045
                </div>
              </div>
              <div>
                <FieldLabel>Customer Order No.</FieldLabel>
                <div className="border border-gray-200 rounded px-2.5 py-1.5 text-xs text-blue-600 font-medium bg-white cursor-pointer hover:underline">
                  VT-2026-51815
                </div>
              </div>
              <div>
                <FieldLabel>BOM Line No.</FieldLabel>
                <ReadonlyField value="BOM-0015" />
              </div>
              <div>
                <FieldLabel>Source Type</FieldLabel>
                <SelectField value="Customer Shortage" options={['Customer Shortage', 'Stock Replenishment', 'Project']} />
              </div>
            </div>
          </div>
        </div>

        {/* Row 2 — Sections 3, 4, 5 */}
        <div className="grid grid-cols-3 gap-4">

          {/* Section 3: Component Information */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={3} title="Component Information" />
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <FieldLabel>Component Code</FieldLabel>
                <ReadonlyField value="IMP-RAW-01" />
              </div>
              <div>
                <FieldLabel>Component Name</FieldLabel>
                <ReadonlyField value="Impeller Casting" />
              </div>
              <div>
                <FieldLabel>Component Category</FieldLabel>
                <ReadonlyField value="Manufactured Component" />
              </div>
              <div>
                <FieldLabel>UOM</FieldLabel>
                <ReadonlyField value="Nos" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <FieldLabel>Job Order Qty</FieldLabel>
                <ReadonlyField value="8" />
              </div>
              <div>
                <FieldLabel>Completed Qty (Returned)</FieldLabel>
                <ReadonlyField value="0" />
              </div>
              <div>
                <FieldLabel>Balance Qty</FieldLabel>
                <ReadonlyField value="8" />
              </div>
            </div>
          </div>

          {/* Section 4: Operation Information */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={4} title="Operation Information" />
            <div className="grid grid-cols-3 gap-3 mb-3">
              <div>
                <FieldLabel>Operation Code</FieldLabel>
                <ReadonlyField value="OP-20" />
              </div>
              <div>
                <FieldLabel>Operation Name</FieldLabel>
                <ReadonlyField value="CNC Turning" />
              </div>
              <div>
                <FieldLabel>Vendor Work Centre</FieldLabel>
                <ReadonlyField value="VENDOR-CNC-01" />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <FieldLabel>Operation To Be Done</FieldLabel>
                <ReadonlyField value="CNC Turning" />
              </div>
              <div>
                <FieldLabel>Operation Description</FieldLabel>
                <ReadonlyField value="Precision CNC turning as per drawing." />
              </div>
            </div>
          </div>

          {/* Section 5: Vendor Information */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={5} title="Vendor Information" />
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <FieldLabel>Vendor Code</FieldLabel>
                <ReadonlyField value="VEN-0008" />
              </div>
              <div>
                <FieldLabel>Vendor Name</FieldLabel>
                <ReadonlyField value="ABC Engineering Works" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <FieldLabel>Contact Person</FieldLabel>
                <ReadonlyField value="Amit Patel" />
              </div>
              <div>
                <FieldLabel>Phone</FieldLabel>
                <ReadonlyField value="98765 43210" />
              </div>
            </div>
            <div>
              <FieldLabel>Email</FieldLabel>
              <ReadonlyField value="amit@abcengg.com" />
            </div>
          </div>
        </div>

        {/* Row 3 — Section 6: Material To Be Sent */}
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <SectionHeader number={6} title="Material To Be Sent" />
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="px-3 py-2 text-left font-semibold text-gray-600 w-10">S.No.</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">Material Code</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">Material Description</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">Heat / Batch No.</th>
                  <th className="px-3 py-2 text-right font-semibold text-gray-600">Material Qty</th>
                  <th className="px-3 py-2 text-center font-semibold text-gray-600">UOM</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">Issue Date</th>
                  <th className="px-3 py-2 text-center font-semibold text-gray-600">Condition</th>
                  <th className="px-3 py-2 text-center font-semibold text-gray-600">Action</th>
                </tr>
              </thead>
              <tbody>
                {materials.map((m, idx) => (
                  <tr key={m.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 text-gray-600">{idx + 1}</td>
                    <td className="px-3 py-2 text-blue-600 font-medium">{m.materialCode || '—'}</td>
                    <td className="px-3 py-2 text-gray-800">{m.description || '—'}</td>
                    <td className="px-3 py-2 text-gray-700">{m.heatBatchNo || '—'}</td>
                    <td className="px-3 py-2 text-right font-medium text-gray-800">{m.qty}</td>
                    <td className="px-3 py-2 text-center text-gray-600">{m.uom}</td>
                    <td className="px-3 py-2 text-gray-700">
                      <div className="flex items-center gap-1">
                        <span>{m.issueDate || '—'}</span>
                        <Calendar size={11} className="text-gray-400" />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <ConditionBadge condition={m.condition} />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-center gap-2">
                        <button className="text-blue-500 hover:text-blue-700 transition-colors">
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => removeMaterial(m.id)}
                          className="text-red-400 hover:text-red-600 transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            onClick={addMaterial}
            className="mt-3 flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <Plus size={13} />
            Add Material
          </button>
        </div>

        {/* Row 4 — Sections 7, 8 | 10, 11, 12 */}
        <div className="grid grid-cols-2 gap-4">

          {/* Left: Sections 7 & 8 */}
          <div className="flex flex-col gap-4">

            {/* Section 7: Attachments */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={7} title="Attachments" />
              <div className="space-y-1.5">
                {attachments.map(att => (
                  <div key={att.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-gray-100 last:border-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText size={13} className="text-blue-400 shrink-0" />
                      <span className="text-xs text-gray-800 truncate">{att.name}</span>
                      <span className="text-[10px] text-gray-400 shrink-0">{att.size}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button className="text-blue-500 hover:text-blue-700 transition-colors">
                        <Download size={13} />
                      </button>
                      <button
                        onClick={() => removeAttachment(att.id)}
                        className="text-red-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <button className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors">
                  <Upload size={12} />
                  Upload File
                </button>
                <span className="text-[10px] text-gray-400">Max file size: 30 MB</span>
              </div>
            </div>

            {/* Section 8: Special Instructions */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={8} title="Special Instructions" />
              <textarea
                value={specialNotes}
                onChange={e => setSpecialNotes(e.target.value)}
                rows={5}
                maxLength={250}
                className="w-full border border-gray-200 rounded px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
              />
              <div className="text-right text-[10px] text-gray-400 mt-1">
                {250 - specialNotes.length} characters remaining
              </div>
            </div>
          </div>

          {/* Right: Sections 10, 11, 12 */}
          <div className="flex flex-col gap-4">

            {/* Section 10: Key Dates */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={10} title="Key Dates" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel>Material Issue Date</FieldLabel>
                  <div className="flex items-center gap-1 border border-gray-200 rounded px-2.5 py-1.5 bg-white">
                    <span className="text-xs text-gray-800 flex-1">20-May-2026</span>
                    <Calendar size={12} className="text-gray-400" />
                  </div>
                </div>
                <div>
                  <FieldLabel>Expected Return Date</FieldLabel>
                  <div className="flex items-center gap-1 border border-gray-200 rounded px-2.5 py-1.5 bg-white">
                    <span className="text-xs text-gray-800 flex-1">24-May-2026</span>
                    <Calendar size={12} className="text-gray-400" />
                  </div>
                </div>
              </div>
            </div>

            {/* Section 11: Reference & Transport */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={11} title="Reference &amp; Transport" />
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <FieldLabel>Rate Reference / Open PO No.</FieldLabel>
                  <ReadonlyField value="PO-2026-00178" />
                </div>
                <div>
                  <FieldLabel>Transport Required</FieldLabel>
                  <SelectField value="Yes" options={['Yes', 'No']} />
                </div>
                <div>
                  <FieldLabel>Transport Terms</FieldLabel>
                  <SelectField value="To Pay" options={['To Pay', 'Paid', 'Ex-Works']} />
                </div>
              </div>
            </div>

            {/* Section 12: Terms & Conditions */}
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <SectionHeader number={12} title="Terms &amp; Conditions" />
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <FieldLabel>Payment Terms</FieldLabel>
                  <SelectField value="30 Days" options={['30 Days', '45 Days', '60 Days', 'Advance']} />
                </div>
                <div>
                  <FieldLabel>Inspection Required on Return</FieldLabel>
                  <SelectField value="Yes" options={['Yes', 'No']} />
                </div>
                <div>
                  <FieldLabel>QC Required</FieldLabel>
                  <SelectField value="Yes" options={['Yes', 'No']} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Row 5 — Section 9 & Section 13 */}
        <div className="grid grid-cols-2 gap-4">

          {/* Section 9: History & Communication */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={9} title="History &amp; Communication" />
            <div className="flex gap-0 border-b border-gray-200 mb-3">
              <button
                onClick={() => setHistoryTab('log')}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${
                  historyTab === 'log'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                History Log
              </button>
              <button
                onClick={() => setHistoryTab('remarks')}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${
                  historyTab === 'remarks'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                Remarks / Notes
              </button>
            </div>
            {historyTab === 'log' ? (
              <div className="space-y-2 max-h-36 overflow-y-auto">
                {HISTORY.map((h, i) => (
                  <div key={i} className="flex gap-3 text-xs">
                    <span className="text-gray-400 shrink-0 w-40">{h.time}</span>
                    <span className="text-gray-500 shrink-0 w-44">{h.user}</span>
                    <span className="text-gray-800">{h.action}</span>
                  </div>
                ))}
              </div>
            ) : (
              <textarea
                placeholder="Add a remark or note..."
                rows={4}
                className="w-full border border-gray-200 rounded px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
              />
            )}
          </div>

          {/* Section 13: Job Order Summary */}
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <SectionHeader number={13} title="Job Order Summary" />
            <div className="grid grid-cols-4 gap-3 mb-3">
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Job Order Qty</div>
                <div className="text-lg font-bold text-gray-900">8 <span className="text-xs font-normal text-gray-500">Nos</span></div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Completed Qty</div>
                <div className="text-lg font-bold text-green-600">0 <span className="text-xs font-normal text-gray-500">Nos</span></div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Balance Qty</div>
                <div className="text-lg font-bold text-gray-900">8 <span className="text-xs font-normal text-gray-500">Nos</span></div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Material Sent</div>
                <div className="text-lg font-bold text-blue-600">8 <span className="text-xs font-normal text-gray-500">Nos</span></div>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Material To Be Sent</div>
                <div className="text-sm font-bold text-gray-900">1 <span className="text-xs font-normal text-gray-500">Items</span></div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Attachments</div>
                <div className="text-sm font-bold text-gray-900">{attachments.length} <span className="text-xs font-normal text-gray-500">Files</span></div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Expected Return Date</div>
                <div className="text-sm font-bold text-gray-900">24-May-2026</div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500 mb-0.5">Priority</div>
                <div className="text-sm font-bold text-orange-500">Medium</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Bottom Action Bar ─────────────────────────────────────────────────── */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-3 flex items-center gap-2 flex-wrap">
        <button className="flex items-center gap-1.5 px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors font-medium">
          Save Draft
        </button>
        <button className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors">
          <CheckSquare size={13} />
          Check Material
        </button>
        <button className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors">
          <Link2 size={13} />
          Link Work Order
        </button>
        <button className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-semibold transition-colors">
          Submit JO
        </button>
        <button className="px-3 py-2 border border-orange-300 rounded-lg text-xs text-orange-600 hover:bg-orange-50 transition-colors font-medium">
          Hold JO
        </button>
        <button className="px-3 py-2 border border-red-300 rounded-lg text-xs text-red-500 hover:bg-red-50 transition-colors font-medium">
          Cancel JO
        </button>
        <button className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors">
          <Printer size={13} />
          Print JO
        </button>
        <button className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors">
          <History size={13} />
          View History
        </button>
        <button className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition-colors ml-auto">
          More Actions
          <ChevronDown size={13} />
        </button>
      </div>

    </div>
  )
}
