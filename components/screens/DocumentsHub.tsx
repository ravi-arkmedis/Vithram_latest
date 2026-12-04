'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ChevronDown, Database, ClipboardList } from 'lucide-react'
import InquiryRegisterForm from './forms/InquiryRegisterForm'
import CustomerInputSheetForm from './forms/CustomerInputSheetForm'
import CustomerFeedbackForm from './forms/CustomerFeedbackForm'
import ContractReviewForm from './forms/ContractReviewForm'
import OrderReviewForm from './forms/OrderReviewForm'
import ComplaintRegisterForm from './forms/ComplaintRegisterForm'
import ProviderRatingForm from './forms/ProviderRatingForm'
import DebitNoteForm from './forms/DebitNoteForm'
import DailyProductionReportForm from './forms/DailyProductionReportForm'
import RouteCardForm from './forms/RouteCardForm'
import AssemblyChecklistForm from './forms/AssemblyChecklistForm'
import WeldingLogForm from './forms/WeldingLogForm'
import SpecialProcessValidationForm from './forms/SpecialProcessValidationForm'
import ProductsReference from './reference-data/ProductsReference'
import ProcessesReference from './reference-data/ProcessesReference'
import ToolsReference from './reference-data/ToolsReference'
import WorkInstructionsReference from './reference-data/WorkInstructionsReference'
import WeldingParametersReference from './reference-data/WeldingParametersReference'
import SuppliersReference from './reference-data/SuppliersReference'
import PurchaseOrdersReference from './reference-data/PurchaseOrdersReference'
import AuditPlansReference from './reference-data/AuditPlansReference'
import IncomingInspectionForm from './forms/IncomingInspectionForm'
import InprocessInspectionForm from './forms/InprocessInspectionForm'
import FinalInspectionForm from './forms/FinalInspectionForm'
import QualityPlansReference from './reference-data/QualityPlansReference'
import NonConformanceRegisterForm from './forms/NonConformanceRegisterForm'
import CorrectiveActionForm from './forms/CorrectiveActionForm'
import InstrumentHistoryReference from './reference-data/InstrumentHistoryReference'
import MaterialMovementForm from './forms/MaterialMovementForm'
import CustomerPropertyForm from './forms/CustomerPropertyForm'
import StockRegisterReference from './reference-data/StockRegisterReference'
import ShelfLifeItemsReference from './reference-data/ShelfLifeItemsReference'
import DesignPlanningForm from './forms/DesignPlanningForm'
import DesignInputForm from './forms/DesignInputForm'
import DesignOutputForm from './forms/DesignOutputForm'
import DesignReviewReference from './reference-data/DesignReviewReference'
import DesignVerificationReference from './reference-data/DesignVerificationReference'
import DesignValidationReference from './reference-data/DesignValidationReference'
import HydroTestForm from './forms/HydroTestForm'
import InternalNCForm from './forms/InternalNCForm'
import TestEquipmentReference from './reference-data/TestEquipmentReference'
import TestProceduresReference from './reference-data/TestProceduresReference'
import { PlanningSheets } from './PlanningSheets'
import { DailyProductionPlanReports } from './DailyProductionPlanReports'
import { RouteCardReports } from './RouteCardReports'
import { WeldingLogReports } from './WeldingLogReports'
import { ServiceCallRegisterReports } from './ServiceCallRegisterReports'
import { ServiceReportReports } from './ServiceReportReports'
import { StockRegisterReports } from './StockRegisterReports'
import { MaterialIssueRegisterReports } from './MaterialIssueRegisterReports'
import { TestReportProduct1Reports } from './TestReportProduct1Reports'
import { SalesQuotationReports } from './SalesQuotationReports'
import { ListOfProductsReports } from './ListOfProductsReports'
import { DeliveryNoteReports } from './DeliveryNoteReports'
import { DebitNoteInvoiceReports } from './DebitNoteInvoiceReports'
import { ProductProcessFlowChartReports } from './ProductProcessFlowChartReports'
import { ListOfStandardsReports } from './ListOfStandardsReports'
import { BomHgFileReports } from './BomHgFileReports'
import { SpecialProcessValidationReportReports } from './SpecialProcessValidationReportReports'
import { DrawingIssueRegisterReports } from './DrawingIssueRegisterReports'
import { DesignDevelopmentPlanningReports } from './DesignDevelopmentPlanningReports'
import { DesignDevelopmentInputsReports } from './DesignDevelopmentInputsReports'
import { DesignDevelopmentOutputReports } from './DesignDevelopmentOutputReports'
import { DesignDevelopmentReviewReports } from './DesignDevelopmentReviewReports'
import { DesignDevelopmentVerificationReports } from './DesignDevelopmentVerificationReports'
import { DataSheetFormatReports } from './DataSheetFormatReports'
import { ProformaInvoiceReports } from './ProformaInvoiceReports'
import { DesignDevelopmentValidationReports } from './DesignDevelopmentValidationReports'
import { ListOfDrawingsReports } from './ListOfDrawingsReports'
import { PurchaseOrderFormReports } from './PurchaseOrderFormReports'
import { NCRegisterReports } from './NCRegisterReports'
import { MaterialInwardOutwardRegisterReports } from './MaterialInwardOutwardRegisterReports'
import { GRNDocumentReports } from './GRNDocumentReports'
import { InprocessInspectionReportReports } from './InprocessInspectionReportReports'
import { IncomingInspectionReportReports } from './IncomingInspectionReportReports'
import { HydroTestReportReports } from './HydroTestReportReports'
import { FinalInspectionReportReports } from './FinalInspectionReportReports'
import { ClearanceAssemblyReportReports } from './ClearanceAssemblyReportReports'
import { OrderSelector } from './shared/OrderSelector'
import { Search } from 'lucide-react'

type FormType = 'inquiry' | 'input' | 'feedback' | 'contract' | 'order-review' | 'complaint' | 'provider-rating' | 'debit-note' | 'daily-production' | 'route-card' | 'assembly-checklist' | 'welding-log' | 'special-process-validation' | 'incoming-inspection' | 'inprocess-inspection' | 'final-inspection' | 'nc-register' | 'corrective-action' | 'material-movement' | 'customer-property' | 'design-planning' | 'design-input' | 'design-output' | 'hydro-test' | 'internal-nc'
type ReferenceType = 'products' | 'processes' | 'tools' | 'instructions' | 'welding' | 'suppliers' | 'purchase-orders' | 'audit-plans' | 'quality-plans' | 'instrument-history' | 'stock-register' | 'shelf-life-items' | 'design-review' | 'design-verification' | 'design-validation' | 'test-equipment' | 'test-procedures'
type TabType = 'forms' | 'reference' | 'planning-sheet' | 'daily-production-plan' | 'route-card-sheet' | 'welding-log-sheet' | 'service-call-register' | 'service-report' | 'stock-register-sheet' | 'material-issue-register' | 'test-report-product-1' | 'sales-quotation' | 'list-of-products' | 'delivery-note' | 'debit-note-invoice' | 'product-process-flow-chart' | 'list-of-standards' | 'bom-hg-file' | 'special-process-validation-reports' | 'drawing-issue-register' | 'design-development-planning-sheet' | 'design-development-inputs-sheet' | 'design-development-output-sheet' | 'design-development-review-sheet' | 'design-development-verification-sheet' | 'design-development-validation-sheet' | 'list-of-drawings' | 'purchase-order-form' | 'nc-register-form' | 'material-inward-outward-register' | 'data-sheet-format' | 'proforma-invoice' | 'grn-form' | 'inprocess-inspection-report' | 'incoming-inspection-report' | 'hydro-test-report' | 'final-inspection-report' | 'clearance-assembly-report'

// Search index of every tab's visible label, used only to filter the tab
// bar below (does not affect which component renders for the active tab).
const TAB_SEARCH_LABELS: Record<TabType, string> = {
  'forms': 'Transaction Forms',
  'reference': 'Reference Data',
  'planning-sheet': 'PLN-R-01 Planning Sheet',
  'daily-production-plan': 'PRD-R-01 Daily Production Plan cum Report',
  'route-card-sheet': 'PRD-R-02 Route Card',
  'welding-log-sheet': 'PRD-R-04 Welding Log Sheet',
  'service-call-register': 'SER-R-01 Service Call Register',
  'service-report': 'SER-R-02 Service Report',
  'stock-register-sheet': 'STR-R-01 Stock Register',
  'material-issue-register': 'STR-R-04 Material Issue Register',
  'test-report-product-1': 'TST-R-01 Test Report - Product 1',
  'sales-quotation': 'Sales Quotation',
  'list-of-products': 'MKT-D-01 List of Products',
  'delivery-note': 'Delivery Note (DC Format)',
  'debit-note-invoice': 'Debit Note Invoice',
  'product-process-flow-chart': 'DES-D-05 Product Process Flow Chart',
  'list-of-standards': 'DES-D-01 List of Standards',
  'bom-hg-file': 'BOM HG File',
  'special-process-validation-reports': 'Special Process Validation Reports',
  'drawing-issue-register': 'DES-R-09 Drawing Issue Register',
  'design-development-planning-sheet': 'DES-R-02R Design & Development Planning',
  'design-development-inputs-sheet': 'DES-R-03R Design & Development Inputs',
  'design-development-output-sheet': 'DES-R-04R Design & Development Output',
  'design-development-review-sheet': 'DES-R-05R Design & Development Review',
  'design-development-verification-sheet': 'DES-R-06R Design & Development Verification',
  'design-development-validation-sheet': 'DES-R-07R Design & Development Validation',
  'list-of-drawings': 'List of Drawings',
  'purchase-order-form': 'PUR-D-02 Purchase Order',
  'nc-register-form': 'Internal & Supplier NC Register',
  'material-inward-outward-register': 'STR-R-02 Material Inward & Outward Register',
  'data-sheet-format': 'Data Sheet Format',
  'proforma-invoice': 'Proforma Invoice',
  'grn-form': 'GRN — Goods Received Note',
  'inprocess-inspection-report': 'QCD-R-03 Inprocess Inspection Report',
  'incoming-inspection-report': 'QCD-R-02 Incoming Inspection Report',
  'hydro-test-report': 'TST-R-02 Hydro Test Report',
  'final-inspection-report': 'QCD-R-04 Final Inspection Report',
  'clearance-assembly-report': 'QCD-R-09 Clearance Recorded During Assembly',
}

export default function DocumentsHub() {
  const [activeTab, setActiveTab] = React.useState<TabType>('forms')
  const [selectedForm, setSelectedForm] = React.useState<FormType>('inquiry')
  const [selectedReference, setSelectedReference] = React.useState<ReferenceType>('products')
  // Shared "Link to Order" selection for every report tab below (excludes
  // the Transaction Forms and Reference Data tabs). '' = No Order / Standalone.
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>('')
  // Search box above the tab bar — lets users jump straight to a tab by
  // typing part of its name, without altering the tab bar itself.
  const [tabSearch, setTabSearch] = React.useState('')
  const matchingTabs = tabSearch.trim()
    ? (Object.entries(TAB_SEARCH_LABELS) as Array<[TabType, string]>).filter(([, label]) =>
        label.toLowerCase().includes(tabSearch.trim().toLowerCase()),
      )
    : []

  // Tabs other than "forms" and "reference" are order-linkable report tabs.
  const isOrderLinkableTab = activeTab !== 'forms' && activeTab !== 'reference'

  const formOptions = [
    { value: 'inquiry' as FormType, label: 'MKT-R-02 Inquiry Register', icon: '📋' },
    { value: 'input' as FormType, label: 'MKT-R-01 Customer Input Sheets', icon: '📝' },
    { value: 'feedback' as FormType, label: 'MKT-R-03 Customer Feedback', icon: '⭐' },
    { value: 'contract' as FormType, label: 'MKT-R-04 Contract Review Checklist', icon: '✅' },
    { value: 'order-review' as FormType, label: 'MKT-R-05 Order Review Register', icon: '📊' },
    { value: 'complaint' as FormType, label: 'MKT-R-06 Customer Complaint Register', icon: '⚠️' },
    { value: 'provider-rating' as FormType, label: 'PUR-R-03 Provider Rating Register', icon: '⭐' },
    { value: 'debit-note' as FormType, label: 'PUR-R-05 Debit Note', icon: '📄' },
    { value: 'daily-production' as FormType, label: 'PRD-R-01 Daily Production Report', icon: '🏭' },
    { value: 'route-card' as FormType, label: 'PRD-R-02 Route Card', icon: '📍' },
    { value: 'assembly-checklist' as FormType, label: 'PRD-R-03 Assembly Checklist', icon: '✓' },
    { value: 'welding-log' as FormType, label: 'PRD-R-04 Welding Log Sheet', icon: '🔥' },
    { value: 'special-process-validation' as FormType, label: 'PRD-R-05 Special Process Validation', icon: '🔬' },
    { value: 'incoming-inspection' as FormType, label: 'QCD-R-02 Incoming Inspection', icon: '📥' },
    { value: 'inprocess-inspection' as FormType, label: 'QCD-R-03 In-Process Inspection', icon: '🔍' },
    { value: 'final-inspection' as FormType, label: 'QCD-R-04 Final Inspection', icon: '✅' },
    { value: 'nc-register' as FormType, label: 'QCD-R-05 Non-Conformance Register', icon: '⚠' },
    { value: 'corrective-action' as FormType, label: 'QCD-R-07 Corrective Action Report', icon: '🔧' },
    { value: 'material-movement' as FormType, label: 'STR-R-02 Material Movement', icon: '📦' },
    { value: 'customer-property' as FormType, label: 'STR-R-03 Customer Property', icon: '🎁' },
    { value: 'design-planning' as FormType, label: 'DES-R-02R Design Planning', icon: '📐' },
    { value: 'design-input' as FormType, label: 'DES-R-03R Design Inputs', icon: '📝' },
    { value: 'design-output' as FormType, label: 'DES-R-04R Design Output', icon: '📋' },
    { value: 'hydro-test' as FormType, label: 'TST-R-02 Hydro Test Report', icon: '🧪' },
    { value: 'internal-nc' as FormType, label: 'TST-R-03 Internal NC Register', icon: '⚠️' },
  ]

  const referenceOptions = [
    { value: 'products' as ReferenceType, label: 'MKT-D-01 Products List', icon: '📦' },
    { value: 'processes' as ReferenceType, label: 'PRD-D-01 Process Flowcharts', icon: '🔄' },
    { value: 'tools' as ReferenceType, label: 'PRD-D-02 Tools & Equipment', icon: '🔧' },
    { value: 'instructions' as ReferenceType, label: 'PRD-D-03 Work Instructions', icon: '📖' },
    { value: 'welding' as ReferenceType, label: 'PRD-D-04 Welding Parameters', icon: '⚡' },
    { value: 'suppliers' as ReferenceType, label: 'PUR-D-01 Approved Suppliers', icon: '🏢' },
    { value: 'purchase-orders' as ReferenceType, label: 'PUR-D-02 Purchase Orders', icon: '📋' },
    { value: 'audit-plans' as ReferenceType, label: 'PUR-D-03 Audit Plans', icon: '✓' },
    { value: 'quality-plans' as ReferenceType, label: 'QCD-R-01 Quality Plans', icon: '📋' },
    { value: 'instrument-history' as ReferenceType, label: 'QCD-R-08 Instrument History', icon: '📏' },
    { value: 'stock-register' as ReferenceType, label: 'STR-R-01 Stock Register', icon: '📊' },
    { value: 'shelf-life-items' as ReferenceType, label: 'STR-D-01 Shelf-Life Items', icon: '⏳' },
    { value: 'design-review' as ReferenceType, label: 'DES-R-05R Design Review', icon: '👁️' },
    { value: 'design-verification' as ReferenceType, label: 'DES-R-06R Design Verification', icon: '✓' },
    { value: 'design-validation' as ReferenceType, label: 'DES-R-07R Design Validation', icon: '✅' },
    { value: 'test-equipment' as ReferenceType, label: 'TST-D-01 Test Equipment', icon: '🔧' },
    { value: 'test-procedures' as ReferenceType, label: 'TST-D-02 Test Procedures', icon: '📚' },
  ]

  const currentForm = formOptions.find(f => f.value === selectedForm)
  const currentReference = referenceOptions.find(r => r.value === selectedReference)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Documents Hub</h1>
        <p className="text-slate-500 mt-2">Create and manage forms or reference master data</p>
      </div>

      {/* Tab Search — jump straight to any tab by name without altering the tab bar itself */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={tabSearch}
          onChange={(e) => setTabSearch(e.target.value)}
          placeholder="Search tabs (e.g. Incoming Inspection, GRN, Route Card)..."
          className="w-full pl-9 pr-4 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-slate-900 text-sm"
        />
        {matchingTabs.length > 0 && (
          <div className="absolute z-20 mt-1 w-full max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg">
            {matchingTabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id)
                  setTabSearch('')
                }}
                className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-2 border-b border-slate-200 overflow-x-auto">
        <button
            onClick={() => setActiveTab('forms')}
            className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition ${
              activeTab === 'forms'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Transaction Forms
          </button>
          <button
            onClick={() => setActiveTab('reference')}
            className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${
              activeTab === 'reference'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Database className="w-4 h-4" />
            Reference Data
          </button>
        <button
          onClick={() => setActiveTab('planning-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'planning-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          PLN-R-01 Planning Sheet
        </button>
        <button
          onClick={() => setActiveTab('daily-production-plan')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'daily-production-plan'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          PRD-R-01 Daily Production Plan cum Report
        </button>
        <button
          onClick={() => setActiveTab('route-card-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'route-card-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          PRD-R-02 Route Card
        </button>
        <button
          onClick={() => setActiveTab('welding-log-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'welding-log-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          PRD-R-04 Welding Log Sheet
        </button>
        <button
          onClick={() => setActiveTab('service-call-register')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'service-call-register'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          SER-R-01 Service Call Register
        </button>
        <button
          onClick={() => setActiveTab('service-report')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'service-report'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          SER-R-02 Service Report
        </button>
        <button
          onClick={() => setActiveTab('stock-register-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'stock-register-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          STR-R-01 Stock Register
        </button>
        <button
          onClick={() => setActiveTab('material-issue-register')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'material-issue-register'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          STR-R-04 Material Issue Register
        </button>
        <button
          onClick={() => setActiveTab('test-report-product-1')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'test-report-product-1'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          TST-R-01 Test Report - Product 1
        </button>
        <button
          onClick={() => setActiveTab('sales-quotation')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'sales-quotation'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          Sales Quotation
        </button>
        <button
          onClick={() => setActiveTab('list-of-products')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'list-of-products'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          MKT-D-01 List of Products
        </button>
        <button
          onClick={() => setActiveTab('delivery-note')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'delivery-note'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          Delivery Note (DC Format)
        </button>
        <button
          onClick={() => setActiveTab('debit-note-invoice')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'debit-note-invoice'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          Debit Note Invoice
        </button>
        <button
          onClick={() => setActiveTab('product-process-flow-chart')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'product-process-flow-chart'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-D-05 Product Process Flow Chart
        </button>
        <button
          onClick={() => setActiveTab('list-of-standards')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'list-of-standards'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-D-01 List of Standards
        </button>
        <button
          onClick={() => setActiveTab('bom-hg-file')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'bom-hg-file'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          BOM HG File
        </button>
        <button
          onClick={() => setActiveTab('special-process-validation-reports')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'special-process-validation-reports'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          Special Process Validation Reports
        </button>
        <button
          onClick={() => setActiveTab('drawing-issue-register')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'drawing-issue-register'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-R-09 Drawing Issue Register
        </button>
        <button
          onClick={() => setActiveTab('design-development-planning-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'design-development-planning-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-R-02R Design &amp; Development Planning
        </button>
        <button
          onClick={() => setActiveTab('design-development-inputs-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'design-development-inputs-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-R-03R Design &amp; Development Inputs
        </button>
        <button
          onClick={() => setActiveTab('design-development-output-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'design-development-output-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-R-04R Design &amp; Development Output
        </button>
        <button
          onClick={() => setActiveTab('design-development-review-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'design-development-review-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-R-05R Design &amp; Development Review
        </button>
        <button
          onClick={() => setActiveTab('design-development-verification-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'design-development-verification-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-R-06R Design &amp; Development Verification
        </button>
        <button
          onClick={() => setActiveTab('design-development-validation-sheet')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'design-development-validation-sheet'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          DES-R-07R Design &amp; Development Validation
        </button>
        <button
          onClick={() => setActiveTab('list-of-drawings')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'list-of-drawings'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          List of Drawings
        </button>
        <button
          onClick={() => setActiveTab('purchase-order-form')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'purchase-order-form'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          PUR-D-02 Purchase Order
        </button>
        <button
          onClick={() => setActiveTab('nc-register-form')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'nc-register-form'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          Internal &amp; Supplier NC Register
        </button>
        <button
          onClick={() => setActiveTab('material-inward-outward-register')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'material-inward-outward-register'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          STR-R-02 Material Inward &amp; Outward Register
        </button>
        <button
          onClick={() => setActiveTab('data-sheet-format')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'data-sheet-format'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          Data Sheet Format
        </button>
        <button
          onClick={() => setActiveTab('proforma-invoice')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'proforma-invoice'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          Proforma Invoice
        </button>
        <button
          onClick={() => setActiveTab('grn-form')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'grn-form'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          GRN — Goods Received Note
        </button>
        <button
          onClick={() => setActiveTab('inprocess-inspection-report')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'inprocess-inspection-report'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          QCD-R-03 Inprocess Inspection Report
        </button>
        <button
          onClick={() => setActiveTab('incoming-inspection-report')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'incoming-inspection-report'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          QCD-R-02 Incoming Inspection Report
        </button>
        <button
          onClick={() => setActiveTab('hydro-test-report')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'hydro-test-report'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          TST-R-02 Hydro Test Report
        </button>
        <button
          onClick={() => setActiveTab('final-inspection-report')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'final-inspection-report'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          QCD-R-04 Final Inspection Report
        </button>
        <button
          onClick={() => setActiveTab('clearance-assembly-report')}
          className={`flex-shrink-0 px-6 py-3 font-medium border-b-2 transition flex items-center gap-2 ${activeTab === 'clearance-assembly-report'
            ? 'border-blue-500 text-blue-600'
            : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          QCD-R-09 Clearance Recorded During Assembly
        </button>
      </div>

      {/* TRANSACTION FORMS TAB */}
      {activeTab === 'forms' && (
        <>
          {/* Document Selector */}
          <Card className="p-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200">
            <label className="block text-sm font-semibold text-slate-700 mb-3">Select Document Type</label>
            <div className="relative">
              <select
                value={selectedForm}
                onChange={(e) => setSelectedForm(e.target.value as FormType)}
                className="w-full px-4 py-3 pr-10 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none bg-white text-slate-900 font-medium"
              >
                {formOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.icon} {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
            </div>
          </Card>

          {/* Form Description */}
          {currentForm && (
            <Card className="p-4 bg-slate-50 border border-slate-200">
              <p className="text-sm text-slate-700">
                <strong className="text-blue-600">{currentForm.icon} {currentForm.label}</strong>
                <br />
                Fill out the form below and click Save to submit your entry.
              </p>
            </Card>
          )}

          {/* Render Selected Form */}
          <div>
            {selectedForm === 'inquiry' && <InquiryRegisterForm />}
            {selectedForm === 'input' && <CustomerInputSheetForm />}
            {selectedForm === 'feedback' && <CustomerFeedbackForm />}
            {selectedForm === 'contract' && <ContractReviewForm />}
            {selectedForm === 'order-review' && <OrderReviewForm />}
            {selectedForm === 'complaint' && <ComplaintRegisterForm />}
            {selectedForm === 'provider-rating' && <ProviderRatingForm />}
            {selectedForm === 'debit-note' && <DebitNoteForm />}
            {selectedForm === 'daily-production' && <DailyProductionReportForm />}
            {selectedForm === 'route-card' && <RouteCardForm />}
            {selectedForm === 'assembly-checklist' && <AssemblyChecklistForm />}
            {selectedForm === 'welding-log' && <WeldingLogForm />}
            {selectedForm === 'special-process-validation' && <SpecialProcessValidationForm />}
            {selectedForm === 'incoming-inspection' && <IncomingInspectionForm />}
            {selectedForm === 'inprocess-inspection' && <InprocessInspectionForm />}
            {selectedForm === 'final-inspection' && <FinalInspectionForm />}
            {selectedForm === 'nc-register' && <NonConformanceRegisterForm />}
            {selectedForm === 'corrective-action' && <CorrectiveActionForm />}
            {selectedForm === 'material-movement' && <MaterialMovementForm />}
            {selectedForm === 'customer-property' && <CustomerPropertyForm />}
            {selectedForm === 'design-planning' && <DesignPlanningForm />}
            {selectedForm === 'design-input' && <DesignInputForm />}
            {selectedForm === 'design-output' && <DesignOutputForm />}
            {selectedForm === 'hydro-test' && <HydroTestForm />}
            {selectedForm === 'internal-nc' && <InternalNCForm />}
          </div>
        </>
      )}

      {/* REFERENCE DATA TAB */}
      {activeTab === 'reference' && (
        <>
        
          <Card className="p-6 bg-gradient-to-r from-green-50 to-emerald-50 border-green-200">
            <label className="block text-sm font-semibold text-slate-700 mb-3">Select Reference Data</label>
            <div className="relative">
              <select
                value={selectedReference}
                onChange={(e) => setSelectedReference(e.target.value as ReferenceType)}
                className="w-full px-4 py-3 pr-10 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 appearance-none bg-white text-slate-900 font-medium"
              >
                {referenceOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.icon} {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
            </div>
          </Card>

         
          {currentReference && (
            <Card className="p-4 bg-slate-50 border border-slate-200">
              <p className="text-sm text-slate-700">
                <strong className="text-green-600">{currentReference.icon} {currentReference.label}</strong>
                <br />
                View and search master reference data below.
              </p>
            </Card>
          )}

         
          <div>
            {selectedReference === 'products' && <ProductsReference />}
            {selectedReference === 'processes' && <ProcessesReference />}
            {selectedReference === 'tools' && <ToolsReference />}
            {selectedReference === 'instructions' && <WorkInstructionsReference />}
            {selectedReference === 'welding' && <WeldingParametersReference />}
            {selectedReference === 'suppliers' && <SuppliersReference />}
            {selectedReference === 'purchase-orders' && <PurchaseOrdersReference />}
            {selectedReference === 'audit-plans' && <AuditPlansReference />}
            {selectedReference === 'quality-plans' && <QualityPlansReference />}
            {selectedReference === 'instrument-history' && <InstrumentHistoryReference />}
            {selectedReference === 'stock-register' && <StockRegisterReference />}
            {selectedReference === 'shelf-life-items' && <ShelfLifeItemsReference />}
            {selectedReference === 'design-review' && <DesignReviewReference />}
            {selectedReference === 'design-verification' && <DesignVerificationReference />}
            {selectedReference === 'design-validation' && <DesignValidationReference />}
            {selectedReference === 'test-equipment' && <TestEquipmentReference />}
            {selectedReference === 'test-procedures' && <TestProceduresReference />}
          </div>
        </>
      )}

      {/* ORDER LINK SELECTOR — shared across every report tab below */}
      {isOrderLinkableTab && (
        <OrderSelector value={selectedOrderId} onChange={setSelectedOrderId} />
      )}

      {/* PLN-R-01 PLANNING SHEET TAB */}
      {activeTab === 'planning-sheet' && <PlanningSheets orderId={selectedOrderId} />}

      {/* PRD-R-01 DAILY PRODUCTION PLAN CUM REPORT TAB */}
      {activeTab === 'daily-production-plan' && (
        <DailyProductionPlanReports orderId={selectedOrderId} />
      )}

      {/* PRD-R-02 ROUTE CARD TAB */}
      {activeTab === 'route-card-sheet' && <RouteCardReports orderId={selectedOrderId} />}

      {/* PRD-R-04 WELDING LOG SHEET TAB */}
      {activeTab === 'welding-log-sheet' && <WeldingLogReports orderId={selectedOrderId} />}

      {/* SER-R-01 SERVICE CALL REGISTER TAB */}
      {activeTab === 'service-call-register' && (
        <ServiceCallRegisterReports orderId={selectedOrderId} />
      )}

      {/* SER-R-02 SERVICE REPORT TAB */}
      {activeTab === 'service-report' && <ServiceReportReports orderId={selectedOrderId} />}

      {/* STR-R-01 STOCK REGISTER (EDITABLE SHEET) TAB */}
      {activeTab === 'stock-register-sheet' && (
        <StockRegisterReports orderId={selectedOrderId} />
      )}

      {/* STR-R-04 MATERIAL REQUISITION CUM ISSUE REGISTER TAB */}
      {activeTab === 'material-issue-register' && (
        <MaterialIssueRegisterReports orderId={selectedOrderId} />
      )}

      {/* TST-R-01 TEST REPORT - PRODUCT 1 TAB */}
      {activeTab === 'test-report-product-1' && (
        <TestReportProduct1Reports orderId={selectedOrderId} />
      )}

      {/* SALES QUOTATION TAB */}
      {activeTab === 'sales-quotation' && <SalesQuotationReports orderId={selectedOrderId} />}

      {/* MKT-D-01 LIST OF PRODUCTS TAB */}
      {activeTab === 'list-of-products' && <ListOfProductsReports orderId={selectedOrderId} />}

      {/* DELIVERY NOTE (DC FORMAT) TAB */}
      {activeTab === 'delivery-note' && <DeliveryNoteReports orderId={selectedOrderId} />}

      {/* DEBIT NOTE INVOICE TAB */}
      {activeTab === 'debit-note-invoice' && <DebitNoteInvoiceReports orderId={selectedOrderId} />}

      {/* DES-D-05 PRODUCT PROCESS FLOW CHART TAB */}
      {activeTab === 'product-process-flow-chart' && (
        <ProductProcessFlowChartReports orderId={selectedOrderId} />
      )}

      {/* DES-D-01 LIST OF STANDARDS TAB */}
      {activeTab === 'list-of-standards' && <ListOfStandardsReports orderId={selectedOrderId} />}

      {/* BOM HG FILE TAB */}
      {activeTab === 'bom-hg-file' && <BomHgFileReports orderId={selectedOrderId} />}

      {/* SPECIAL PROCESS VALIDATION REPORTS TAB */}
      {activeTab === 'special-process-validation-reports' && (
        <SpecialProcessValidationReportReports orderId={selectedOrderId} />
      )}

      {/* DES-R-09 DRAWING ISSUE REGISTER TAB */}
      {activeTab === 'drawing-issue-register' && (
        <DrawingIssueRegisterReports orderId={selectedOrderId} />
      )}

      {/* DES-R-02R DESIGN & DEVELOPMENT PLANNING TAB */}
      {activeTab === 'design-development-planning-sheet' && (
        <DesignDevelopmentPlanningReports orderId={selectedOrderId} />
      )}

      {/* DES-R-03R DESIGN & DEVELOPMENT INPUTS TAB */}
      {activeTab === 'design-development-inputs-sheet' && (
        <DesignDevelopmentInputsReports orderId={selectedOrderId} />
      )}

      {/* DES-R-04R DESIGN & DEVELOPMENT OUTPUT TAB */}
      {activeTab === 'design-development-output-sheet' && (
        <DesignDevelopmentOutputReports orderId={selectedOrderId} />
      )}

      {/* DES-R-05R DESIGN & DEVELOPMENT REVIEW TAB */}
      {activeTab === 'design-development-review-sheet' && (
        <DesignDevelopmentReviewReports orderId={selectedOrderId} />
      )}

      {/* DES-R-06R DESIGN & DEVELOPMENT VERIFICATION TAB */}
      {activeTab === 'design-development-verification-sheet' && (
        <DesignDevelopmentVerificationReports orderId={selectedOrderId} />
      )}

      {/* DES-R-07R DESIGN & DEVELOPMENT VALIDATION TAB */}
      {activeTab === 'design-development-validation-sheet' && (
        <DesignDevelopmentValidationReports orderId={selectedOrderId} />
      )}

      {/* LIST OF DRAWINGS TAB */}
      {activeTab === 'list-of-drawings' && <ListOfDrawingsReports orderId={selectedOrderId} />}

      {/* PUR-D-02 PURCHASE ORDER TAB */}
      {activeTab === 'purchase-order-form' && <PurchaseOrderFormReports orderId={selectedOrderId} />}

      {/* INTERNAL & SUPPLIER NC REGISTER TAB */}
      {activeTab === 'nc-register-form' && <NCRegisterReports orderId={selectedOrderId} />}

      {/* STR-R-02 MATERIAL INWARD & OUTWARD REGISTER TAB */}
      {activeTab === 'material-inward-outward-register' && (
        <MaterialInwardOutwardRegisterReports orderId={selectedOrderId} />
      )}

      {/* DATA SHEET FORMAT TAB */}
      {activeTab === 'data-sheet-format' && <DataSheetFormatReports orderId={selectedOrderId} />}

      {/* PROFORMA INVOICE TAB */}
      {activeTab === 'proforma-invoice' && <ProformaInvoiceReports orderId={selectedOrderId} />}

      {/* GRN — GOODS RECEIVED NOTE TAB */}
      {activeTab === 'grn-form' && <GRNDocumentReports orderId={selectedOrderId} />}

      {/* QCD-R-03 INPROCESS INSPECTION REPORT TAB */}
      {activeTab === 'inprocess-inspection-report' && (
        <InprocessInspectionReportReports orderId={selectedOrderId} />
      )}

      {/* QCD-R-02 INCOMING INSPECTION REPORT TAB */}
      {activeTab === 'incoming-inspection-report' && (
        <IncomingInspectionReportReports orderId={selectedOrderId} />
      )}

      {/* TST-R-02 HYDRO TEST REPORT TAB */}
      {activeTab === 'hydro-test-report' && (
        <HydroTestReportReports orderId={selectedOrderId} />
      )}

      {/* QCD-R-04 FINAL INSPECTION REPORT TAB */}
      {activeTab === 'final-inspection-report' && (
        <FinalInspectionReportReports orderId={selectedOrderId} />
      )}

      {/* QCD-R-09 CLEARANCE RECORDED DURING ASSEMBLY TAB */}
      {activeTab === 'clearance-assembly-report' && (
        <ClearanceAssemblyReportReports orderId={selectedOrderId} />
      )}
    </div>
  )
}
