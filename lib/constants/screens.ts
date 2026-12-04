// ─────────────────────────────────────────────────────────────────────────────
// Canonical catalogue of every screen (sidebar link) in the app.
// Used by:
//  - /dashboard/settings/admin (Screen Access section) to let an owner assign
//    specific screens to a specific user.
//  - components/layout/Sidebar.tsx to know which href each assignable screen
//    key maps to when filtering the sidebar for the logged-in user.
//
// IMPORTANT: `key` MUST match the `href` used in Sidebar.tsx exactly — the
// sidebar filters by comparing the current nav item's href against the set of
// screen keys assigned to the user.
// ─────────────────────────────────────────────────────────────────────────────

export interface ScreenDef {
  key: string
  label: string
}

export interface ScreenGroup {
  label: string
  screens: ScreenDef[]
}

export const SCREEN_GROUPS: ScreenGroup[] = [
  {
    label: 'Main',
    screens: [
      { key: '/dashboard', label: 'Dashboard' },
      { key: '/dashboard/orders', label: 'Orders' },
       { key: '/dashboard/orders/oc-list', label: 'Orders List' },
      { key: '/dashboard/invoices', label: 'Invoices' },
      { key: '/dashboard/sales-quotation', label: 'Sales Quotation' },
  { key: '/dashboard/crm', label: 'CRM' },
      { key: '/dashboard/departments', label: 'Departments' },
      { key: '/dashboard/work-orders', label: 'Work Orders' },
      // { key: '/dashboard/production/work-orders', label: 'Production' },
      // { key: '/dashboard/quality', label: 'Quality (QMS)' },
      // { key: '/dashboard/capacity', label: 'Capacity' },
      { key: '/dashboard/customer-complaints', label: 'Customer Complaints' },
      { key: '/dashboard/flash-reports', label: 'Flash Reports' },
      { key: '/dashboard/ecr', label: 'Engineering Change Requests (ECR)' },
      { key: '/dashboard/ecn', label: 'Engineering Change Notes (ECN)' },
      { key: '/dashboard/drawing-lists', label: 'List of Drawings' },
      { key: '/dashboard/stop-meetings', label: 'STOP Meetings' },
      { key: '/dashboard/stop-meetings/action-items', label: 'STOP Meetings — Action Item Tracker' },
      { key: '/dashboard/documents', label: 'Documents Hub' },
      // { key: '/dashboard/workflow-demo', label: 'Workflow Demo' },
      { key: '/dashboard/master-data', label: 'Master Data' },
        ],
  },
  {
    label: 'Production',
    screens: [
      // { key: '/dashboard/routing-master', label: 'Routing Master' },
      // { key: '/dashboard/routing-master', label: 'Routing Master' },
      { key: '/dashboard/component-routing-master', label: 'Component Routing Master' },


      { key: '/dashboard/work-center-master', label: 'Work Center Master' },
      { key: '/dashboard/gauge-equipment-master', label: 'Gauge & Equipment Master' },
      { key: '/dashboard/operation-execution', label: 'Operation Execution' },
      { key: '/dashboard/work-order-operations', label: 'Work Order Operations' },
      { key: '/dashboard/wip', label: 'WIP / Production' },
      { key: '/dashboard/quality-inspection', label: 'QC Inspection' },
  { key: '/dashboard/raw-material-testing', label: 'Raw Material Testing' },
      { key: '/dashboard/linkage', label: 'Fulfillment & Traceability' },
      { key: '/dashboard/work-orders/create', label: 'Create Work Order' },
      { key: '/dashboard/job-order', label: 'Job Order' },
      { key: '/dashboard/purchase-order', label: 'Purchase Order' },
      { key: '/dashboard/grn', label: 'Goods Receipt (GRN)' },
      { key: '/dashboard/jo-material-issue', label: 'JO Material Issue' },
      { key: '/dashboard/stores', label: 'Stores' },
      { key: '/dashboard/dispatch', label: 'Dispatch' },
    ],
  },
  {
    label: 'Assembly',
    screens: [
      { key: '/dashboard/assembly/control-tower', label: 'Assembly Control Tower' },
      { key: '/dashboard/assembly/assembly-orders', label: 'Assembly Orders' },
      { key: '/dashboard/assembly/product-testing', label: 'Product Testing' },
      { key: '/dashboard/assembly/material-issue', label: 'Material Issue' },
      { key: '/dashboard/assembly/assembly-progress', label: 'Assembly Progress' },
      { key: '/dashboard/assembly/assembly-completion', label: 'Assembly Completion' },
      { key: '/dashboard/testing-qc', label: 'Testing & QC' },
    ],
  },
  {
    label: 'Accounts',
    screens: [
      { key: '/dashboard/accounts/debit-notes', label: 'Debit Notes' },
    ],
  },
  {
    label: 'Inventory',
    screens: [
      { key: '/dashboard/inventory-master', label: 'Inventory Master' },
      { key: '/dashboard/bom-master', label: 'BOM Master' },
      { key: '/dashboard/bom-explosion', label: 'BOM Explosion' },
      { key: '/dashboard/min-max-alert', label: 'Min Max Alerts' },
    ],
  },
]

// Flat list of every assignable screen — handy for "select all" / lookups.
export const SCREENS: ScreenDef[] = SCREEN_GROUPS.flatMap((g) => g.screens)
