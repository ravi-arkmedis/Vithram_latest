'use client'

import React from 'react'
import { Plus, Trash2 } from 'lucide-react'

export interface SpvItem {
  label: string
  value: string
}

export interface SpvGroup {
  group_label: string
  items: SpvItem[]
}

export interface SpvSection {
  operator_label: string
  operator_value: string
  groups: SpvGroup[]
}

export type SpvSectionKey = 'section1' | 'section2'

export interface SpecialProcessValidationReportData {
  doc_no: string
  rev_no: string
  rev_date: string
  process_title: string
  location: string
  report_date: string
  process: string
  faculty: string
  component_description: string
  section1: SpvSection
  section2: SpvSection
  conclusion: string
  next_validation_date: string
  verified_by: string
  approved_by: string
}

export const makeEmptySpvItem = (): SpvItem => ({ label: '', value: '' })
export const makeEmptySpvGroup = (): SpvGroup => ({ group_label: '', items: [makeEmptySpvItem()] })
export const makeEmptySpvSection = (): SpvSection => ({
  operator_label: '',
  operator_value: '',
  groups: [makeEmptySpvGroup()],
})

export const makeEmptySpecialProcessValidationReport = (): SpecialProcessValidationReportData => ({
  doc_no: 'PRD/R/05',
  rev_no: '00',
  rev_date: '',
  process_title: '',
  location: '',
  report_date: '',
  process: '',
  faculty: '',
  component_description: '',
  section1: makeEmptySpvSection(),
  section2: makeEmptySpvSection(),
  conclusion: '',
  next_validation_date: '',
  verified_by: '',
  approved_by: '',
})

const cellBase = 'border border-black px-2 py-1.5 text-black text-[11.5px] align-middle leading-snug break-words'
const bodyCell = `${cellBase} bg-white`
const inputCls = 'w-full bg-transparent outline-none text-[11.5px] text-black'

/** Module-scope so identity is stable across renders (avoids input focus loss on every keystroke). */
function CellInput({
  value,
  editable,
  onChange,
  placeholder,
  className = '',
}: {
  value: string
  editable: boolean
  onChange?: (value: string) => void
  placeholder?: string
  className?: string
}) {
  if (!editable) {
    return <span className={className}>{value || '\u00A0'}</span>
  }
  return (
    <input
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} ${className}`}
    />
  )
}

interface SectionCallbacks {
  onOperatorChange: (field: 'operator_label' | 'operator_value', value: string) => void
  onGroupLabelChange: (groupIndex: number, value: string) => void
  onGroupItemChange: (groupIndex: number, itemIndex: number, field: 'label' | 'value', value: string) => void
  onAddGroup: () => void
  onRemoveGroup: (groupIndex: number) => void
  onAddGroupItem: (groupIndex: number) => void
  onRemoveGroupItem: (groupIndex: number, itemIndex: number) => void
}

/**
 * Builds the flat list of two-cell rows for the "Sl. No. 2" parameter
 * block — a group banner row followed by its lettered item rows, for
 * every group in the section. Returned as plain cell arrays (not <tr>
 * elements) so the caller can merge the first row with the Sl. No. cell
 * and render the rest as sibling <tr>s, keeping the table HTML valid.
 */
function buildGroupRowEntries(
  section: SpvSection,
  editable: boolean,
  callbacks: SectionCallbacks,
): { key: string; cells: React.ReactNode }[] {
  const entries: { key: string; cells: React.ReactNode }[] = []

  section.groups.forEach((group, gi) => {
    entries.push({
      key: `banner-${gi}`,
      cells: (
        <td className={`${cellBase} bg-emerald-50 text-center p-1.5`} colSpan={2}>
          <div className="flex items-center justify-center gap-2">
            {editable ? (
              <input
                value={group.group_label}
                onChange={(e) => callbacks.onGroupLabelChange(gi, e.target.value)}
                placeholder="Group label, e.g. PROCESS PARAMETERS"
                className="bg-transparent outline-none font-bold text-emerald-700 text-center uppercase text-[11.5px] w-64 max-w-full"
              />
            ) : (
              <span className="font-bold text-emerald-700 uppercase">{group.group_label || '\u00A0'}</span>
            )}
            {editable && (
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  title="Add item to this group"
                  onClick={() => callbacks.onAddGroupItem(gi)}
                  className="w-5 h-5 flex items-center justify-center rounded border border-slate-300 hover:bg-slate-100"
                >
                  <Plus className="w-3 h-3 text-slate-600" />
                </button>
                <button
                  type="button"
                  title="Remove this group"
                  onClick={() => callbacks.onRemoveGroup(gi)}
                  className="w-5 h-5 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50"
                >
                  <Trash2 className="w-3 h-3 text-red-600" />
                </button>
              </div>
            )}
          </div>
        </td>
      ),
    })

    group.items.forEach((item, ii) => {
      entries.push({
        key: `item-${gi}-${ii}`,
        cells: (
          <>
            <td className={bodyCell}>
              <div className="flex items-center gap-1.5">
                <CellInput
                  value={item.label}
                  editable={editable}
                  placeholder="e.g. a) Current"
                  onChange={(v) => callbacks.onGroupItemChange(gi, ii, 'label', v)}
                />
                {editable && (
                  <button
                    type="button"
                    title="Remove this item"
                    onClick={() => callbacks.onRemoveGroupItem(gi, ii)}
                    className="w-5 h-5 flex items-center justify-center rounded border border-slate-300 hover:bg-red-50 flex-shrink-0"
                  >
                    <Trash2 className="w-3 h-3 text-red-600" />
                  </button>
                )}
              </div>
            </td>
            <td className={bodyCell}>
              <CellInput
                value={item.value}
                editable={editable}
                onChange={(v) => callbacks.onGroupItemChange(gi, ii, 'value', v)}
              />
            </td>
          </>
        ),
      })
    })
  })

  return entries
}

/**
 * Renders one full validation section (I or II) — the "<roman>.
 * <heading>" title line, the Sl. No./col-2/col-3 header row, the
 * Sl. No. 1 operator row, and the Sl. No. 2 nested group rows, with a
 * rowSpan on "2" covering every group banner + item row so the layout
 * matches the paper original exactly.
 */
function ValidationSection({
  heading,
  col2Label,
  col3Label,
  section,
  editable,
  callbacks,
}: {
  heading: string
  col2Label: string
  col3Label: string
  section: SpvSection
  editable: boolean
  callbacks: SectionCallbacks
}) {
  const groupRows = buildGroupRowEntries(section, editable, callbacks)
  const [firstGroupRow, ...restGroupRows] = groupRows

  return (
    <>
      <tr>
        <td className={`${cellBase} font-bold`} colSpan={3}>
          {heading}
        </td>
      </tr>
      <tr>
        <td className={`${cellBase} font-bold text-center bg-slate-200`}>Sl. No.</td>
        <td className={`${cellBase} font-bold text-center bg-slate-200`}>{col2Label}</td>
        <td className={`${cellBase} font-bold text-center bg-slate-200`}>{col3Label}</td>
      </tr>
      <tr>
        <td className={`${bodyCell} text-center font-medium`}>1</td>
        <td className={bodyCell}>
          <CellInput
            value={section.operator_label}
            editable={editable}
            placeholder="e.g. OPERATOR COMPETENCE"
            className="font-semibold"
            onChange={(v) => callbacks.onOperatorChange('operator_label', v)}
          />
        </td>
        <td className={bodyCell}>
          <CellInput
            value={section.operator_value}
            editable={editable}
            onChange={(v) => callbacks.onOperatorChange('operator_value', v)}
          />
        </td>
      </tr>
      {/* Sl. No. 2 spans every group-banner + item row that follows. */}
      <tr>
        <td className={`${bodyCell} text-center font-medium`} rowSpan={groupRows.length}>
          2
        </td>
        {firstGroupRow.cells}
      </tr>
      {restGroupRows.map((row) => (
        <tr key={row.key}>{row.cells}</tr>
      ))}
      {editable && (
        <tr>
          <td className={`${bodyCell} p-1`} colSpan={3}>
            <button
              type="button"
              onClick={callbacks.onAddGroup}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-dashed border-slate-400 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Group
            </button>
          </td>
        </tr>
      )}
    </>
  )
}

/**
 * Renders the "SPECIAL PROCESS VALIDATION REPORT -<process>" form
 * (Doc No: PRD/R/05) in the exact bordered-table layout of the paper
 * original — logo / VITHRAM INDIA / doc-control block, the dark process
 * banner, Location/Date/Process/Faculty and Component Description
 * fields, Section I (Validation Parameters) and Section II (Validation
 * Parameter Set Details) with their nested Process/Product Parameter
 * groups, a Conclusion banner, Next Validation Date, and the
 * Verified By / Approved By footer.
 *
 * `editable` swaps every cell between plain text (viewing, printing and
 * Excel download of a saved report) and a live input (filling in a new
 * report). No placeholder validation data is pre-filled — every sheet
 * starts with one blank group and one blank item per section.
 */
export function SpecialProcessValidationReportSheet({
  data,
  editable = false,
  onFieldChange,
  onSectionOperatorChange,
  onGroupLabelChange,
  onGroupItemChange,
  onAddGroup,
  onRemoveGroup,
  onAddGroupItem,
  onRemoveGroupItem,
}: {
  data: SpecialProcessValidationReportData
  editable?: boolean
  onFieldChange?: (
    field: keyof Omit<SpecialProcessValidationReportData, 'section1' | 'section2'>,
    value: string,
  ) => void
  onSectionOperatorChange?: (
    sectionKey: SpvSectionKey,
    field: 'operator_label' | 'operator_value',
    value: string,
  ) => void
  onGroupLabelChange?: (sectionKey: SpvSectionKey, groupIndex: number, value: string) => void
  onGroupItemChange?: (
    sectionKey: SpvSectionKey,
    groupIndex: number,
    itemIndex: number,
    field: 'label' | 'value',
    value: string,
  ) => void
  onAddGroup?: (sectionKey: SpvSectionKey) => void
  onRemoveGroup?: (sectionKey: SpvSectionKey, groupIndex: number) => void
  onAddGroupItem?: (sectionKey: SpvSectionKey, groupIndex: number) => void
  onRemoveGroupItem?: (sectionKey: SpvSectionKey, groupIndex: number, itemIndex: number) => void
}) {
  const makeCallbacks = (sectionKey: SpvSectionKey): SectionCallbacks => ({
    onOperatorChange: (field, value) => onSectionOperatorChange?.(sectionKey, field, value),
    onGroupLabelChange: (groupIndex, value) => onGroupLabelChange?.(sectionKey, groupIndex, value),
    onGroupItemChange: (groupIndex, itemIndex, field, value) =>
      onGroupItemChange?.(sectionKey, groupIndex, itemIndex, field, value),
    onAddGroup: () => onAddGroup?.(sectionKey),
    onRemoveGroup: (groupIndex) => onRemoveGroup?.(sectionKey, groupIndex),
    onAddGroupItem: (groupIndex) => onAddGroupItem?.(sectionKey, groupIndex),
    onRemoveGroupItem: (groupIndex, itemIndex) => onRemoveGroupItem?.(sectionKey, groupIndex, itemIndex),
  })

  return (
    <div className="bg-white text-black font-sans" style={{ minWidth: 900 }}>
      <table className="w-full border-2 border-black border-collapse table-fixed">
        <colgroup>
          <col style={{ width: '8%' }} />
          <col style={{ width: '46%' }} />
          <col style={{ width: '46%' }} />
        </colgroup>
        <tbody>
          {/* ── Header: logo | VITHRAM INDIA | doc control block ── */}
          <tr>
            <td className={`${cellBase} border-2 text-center`}>
              <div className="flex flex-col items-center justify-center gap-0.5 py-1">
                <img
                  src="/images/vithram-logo.png"
                  alt="Vithram logo"
                  className="w-6 h-6 object-contain"
                  crossOrigin="anonymous"
                />
                <span className="text-blue-700 italic font-bold text-[10px]">vithram</span>
              </div>
            </td>
            <td className={`${cellBase} border-2 text-center font-bold text-xl tracking-wide`}>VITHRAM INDIA</td>
            <td className={`${cellBase} border-2 p-0`}>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold w-1/2">DOC NO:</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.doc_no}
                        editable={editable}
                        placeholder="PRD/R/05"
                        onChange={(v) => onFieldChange?.('doc_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV NO:</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.rev_no}
                        editable={editable}
                        placeholder="00"
                        onChange={(v) => onFieldChange?.('rev_no', v)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-0.5 text-[11px] font-semibold">REV DATE :</td>
                    <td className="border border-black px-2 py-0.5 text-[11px] text-center">
                      <CellInput
                        value={data.rev_date}
                        editable={editable}
                        placeholder="dd.mm.yyyy"
                        onChange={(v) => onFieldChange?.('rev_date', v)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>

          {/* ── Dark banner: SPECIAL PROCESS VALIDATION REPORT -<process> ── */}
          <tr>
            <td
              className="border border-black bg-slate-700 text-white font-bold text-center text-base px-2 py-2"
              colSpan={3}
            >
              {editable ? (
                <span className="inline-flex items-center gap-1 justify-center flex-wrap max-w-full">
                  <span>SPECIAL PROCESS VALIDATION REPORT -</span>
                  <input
                    value={data.process_title}
                    onChange={(e) => onFieldChange?.('process_title', e.target.value)}
                    placeholder="WELDING"
                    className="bg-transparent outline-none border-b border-white/60 text-white text-center placeholder:text-white/60 font-normal uppercase w-40 max-w-[35vw]"
                  />
                </span>
              ) : (
                <span>SPECIAL PROCESS VALIDATION REPORT -{data.process_title.toUpperCase() || '\u00A0'}</span>
              )}
            </td>
          </tr>

          {/* ── Location / Date / Process / Faculty ── */}
          <tr>
            <td className={`${cellBase} font-semibold`}>Location:</td>
            <td className={bodyCell} colSpan={1}>
              <CellInput value={data.location} editable={editable} onChange={(v) => onFieldChange?.('location', v)} />
            </td>
            <td className={cellBase}>
              <span className="font-semibold">Date: </span>
              <CellInput
                value={data.report_date}
                editable={editable}
                placeholder="dd.mm.yyyy"
                onChange={(v) => onFieldChange?.('report_date', v)}
              />
            </td>
          </tr>
          <tr>
            <td className={`${cellBase} font-semibold`}>Process:</td>
            <td className={bodyCell}>
              <CellInput value={data.process} editable={editable} onChange={(v) => onFieldChange?.('process', v)} />
            </td>
            <td className={cellBase}>
              <span className="font-semibold">Faculty: </span>
              <CellInput value={data.faculty} editable={editable} onChange={(v) => onFieldChange?.('faculty', v)} />
            </td>
          </tr>
          <tr>
            <td className={`${cellBase} font-semibold`} colSpan={1}>
              Component Description:
            </td>
            <td className={bodyCell} colSpan={2}>
              <CellInput
                value={data.component_description}
                editable={editable}
                onChange={(v) => onFieldChange?.('component_description', v)}
              />
            </td>
          </tr>

          {/* ── Section I ── */}
          <ValidationSection
            heading="I. Validation Parameters"
            col2Label="Parameters"
            col3Label="Requirements"
            section={data.section1}
            editable={editable}
            callbacks={makeCallbacks('section1')}
          />

          {/* ── Section II ── */}
          <ValidationSection
            heading="II. Validation Parameter Set Details"
            col2Label="Details"
            col3Label="Observation"
            section={data.section2}
            editable={editable}
            callbacks={makeCallbacks('section2')}
          />

          {/* ── Conclusion ── */}
          <tr>
            <td className={`${cellBase} font-semibold`} colSpan={3}>
              Conclusion:
            </td>
          </tr>
          <tr>
            <td className={`${cellBase} bg-slate-100 text-center`} colSpan={3}>
              <CellInput
                value={data.conclusion}
                editable={editable}
                className="text-center"
                onChange={(v) => onFieldChange?.('conclusion', v)}
              />
            </td>
          </tr>

          {/* ── Next Validation Date ── */}
          <tr>
            <td className={`${cellBase} font-semibold`}>Next Validation Date:</td>
            <td className={bodyCell} colSpan={2}>
              <CellInput
                value={data.next_validation_date}
                editable={editable}
                placeholder="dd.mm.yyyy"
                onChange={(v) => onFieldChange?.('next_validation_date', v)}
              />
            </td>
          </tr>

          {/* ── Verified By / Approved By ── */}
          <tr>
            <td className={`${cellBase} font-bold text-center bg-slate-200`} colSpan={1}>
              Verified By
            </td>
            <td className={`${cellBase} font-bold text-center bg-slate-200`} colSpan={2}>
              Approved By
            </td>
          </tr>
          <tr>
            <td className={`${bodyCell} h-10`} colSpan={1}>
              <CellInput
                value={data.verified_by}
                editable={editable}
                onChange={(v) => onFieldChange?.('verified_by', v)}
              />
            </td>
            <td className={`${bodyCell} h-10`} colSpan={2}>
              <CellInput
                value={data.approved_by}
                editable={editable}
                onChange={(v) => onFieldChange?.('approved_by', v)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
