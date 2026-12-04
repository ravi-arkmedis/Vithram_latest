import { ChecklistMaster, ChecklistItem, DepartmentTask, DepartmentType } from '@/lib/types'

export const CHECKLIST_MASTERS: Record<DepartmentType, Partial<ChecklistMaster>> = {
  sales: {
    name: 'Sales / Order Confirmation',
    description: 'Before Releasing OC',
    items: [
      { id: '1', checklistId: 'sales', item: 'Customer PO received', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'sales', item: 'PO matches quotation', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'sales', item: 'Customer name verified', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'sales', item: 'Billing address verified', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'sales', item: 'Shipping address verified', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'sales', item: 'Contact person verified', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'sales', item: 'GST number verified', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'sales', item: 'Product code verified', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'sales', item: 'Quantity verified', mandatory: true, sequence: 9, completed: false },
      { id: '10', checklistId: 'sales', item: 'Delivery date verified', mandatory: true, sequence: 10, completed: false },
      { id: '11', checklistId: 'sales', item: 'Payment terms verified', mandatory: true, sequence: 11, completed: false },
      { id: '12', checklistId: 'sales', item: 'Freight terms verified', mandatory: true, sequence: 12, completed: false },
      { id: '13', checklistId: 'sales', item: 'Special customer requirements checked', mandatory: false, sequence: 13, completed: false },
      { id: '14', checklistId: 'sales', item: 'Revision history checked', mandatory: true, sequence: 14, completed: false },
      { id: '15', checklistId: 'sales', item: 'Internal approval obtained', mandatory: true, sequence: 15, completed: false },
      { id: '16', checklistId: 'sales', item: 'OC generated', mandatory: true, sequence: 16, completed: false },
      { id: '17', checklistId: 'sales', item: 'OC sent to customer', mandatory: true, sequence: 17, completed: false },
      { id: '18', checklistId: 'sales', item: 'Customer acknowledgement received', mandatory: true, sequence: 18, completed: false },
    ]
  },
  finance: {
    name: 'Finance',
    description: 'Before Financial Clearance',
    items: [
      { id: '1', checklistId: 'finance', item: 'PO value matches quote', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'finance', item: 'Advance payment received', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'finance', item: 'Credit limit checked', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'finance', item: 'Customer outstanding checked', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'finance', item: 'GST verified', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'finance', item: 'HSN code verified', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'finance', item: 'Price verified', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'finance', item: 'Freight terms verified', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'finance', item: 'Insurance terms verified', mandatory: false, sequence: 9, completed: false },
      { id: '10', checklistId: 'finance', item: 'PI required checked', mandatory: true, sequence: 10, completed: false },
      { id: '11', checklistId: 'finance', item: 'PI generated', mandatory: true, sequence: 11, completed: false },
      { id: '12', checklistId: 'finance', item: 'Finance approval completed', mandatory: true, sequence: 12, completed: false },
      { id: '13', checklistId: 'finance', item: 'Order released', mandatory: true, sequence: 13, completed: false },
    ]
  },
  engineering: {
    name: 'Engineering',
    description: 'GA + BOM Release',
    items: [
      { id: '1', checklistId: 'engineering', item: 'Technical specifications reviewed', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'engineering', item: 'Customer requirements reviewed', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'engineering', item: 'Existing design available', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'engineering', item: 'New design required', mandatory: false, sequence: 4, completed: false },
      { id: '5', checklistId: 'engineering', item: 'GA drawing prepared', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'engineering', item: 'GA internally reviewed', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'engineering', item: 'GA sent to customer', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'engineering', item: 'Customer approval received', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'engineering', item: 'Revision controlled', mandatory: true, sequence: 9, completed: false },
      { id: '10', checklistId: 'engineering', item: 'BOM created', mandatory: true, sequence: 10, completed: false },
      { id: '11', checklistId: 'engineering', item: 'Routing created', mandatory: true, sequence: 11, completed: false },
      { id: '12', checklistId: 'engineering', item: 'Manufacturing notes updated', mandatory: true, sequence: 12, completed: false },
      { id: '13', checklistId: 'engineering', item: 'Documents released', mandatory: true, sequence: 13, completed: false },
    ]
  },
  planning: {
    name: 'Planning',
    description: 'Material Planning',
    items: [
      { id: '1', checklistId: 'planning', item: 'BOM reviewed', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'planning', item: 'Stock checked', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'planning', item: 'Reserved stock checked', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'planning', item: 'Safety stock checked', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'planning', item: 'Shortages identified', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'planning', item: 'Purchase requisitions created', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'planning', item: 'Production sequence defined', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'planning', item: 'Work centres assigned', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'planning', item: 'Dispatch commitment checked', mandatory: true, sequence: 9, completed: false },
      { id: '10', checklistId: 'planning', item: 'Work orders generated', mandatory: true, sequence: 10, completed: false },
    ]
  },
  stores: {
    name: 'Stores',
    description: 'Material Issue',
    items: [
      { id: '1', checklistId: 'stores', item: 'Material physically available', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'stores', item: 'Heat number recorded', mandatory: false, sequence: 2, completed: false },
      { id: '3', checklistId: 'stores', item: 'Batch number recorded', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'stores', item: 'FIFO verified', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'stores', item: 'Material reserved', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'stores', item: 'Material picked', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'stores', item: 'Material issued', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'stores', item: 'Stock updated', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'stores', item: 'Bin location updated', mandatory: true, sequence: 9, completed: false },
      { id: '10', checklistId: 'stores', item: 'Traceability maintained', mandatory: true, sequence: 10, completed: false },
    ]
  },
  purchase: {
    name: 'Purchase',
    description: 'Procurement',
    items: [
      { id: '1', checklistId: 'purchase', item: 'Approved supplier selected', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'purchase', item: 'Supplier PO created', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'purchase', item: 'Supplier acknowledgement received', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'purchase', item: 'Delivery date confirmed', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'purchase', item: 'Follow-up completed', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'purchase', item: 'LR received', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'purchase', item: 'Invoice received', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'purchase', item: 'Supplier delay risk reviewed', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'purchase', item: 'Escalation completed if required', mandatory: false, sequence: 9, completed: false },
    ]
  },
  grn: {
    name: 'GRN',
    description: 'Material Receipt',
    items: [
      { id: '1', checklistId: 'grn', item: 'Material received', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'grn', item: 'Quantity checked', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'grn', item: 'Invoice checked', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'grn', item: 'DC checked', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'grn', item: 'LR checked', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'grn', item: 'Packing condition checked', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'grn', item: 'Photos uploaded', mandatory: false, sequence: 7, completed: false },
      { id: '8', checklistId: 'grn', item: 'GRN created', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'grn', item: 'QC informed', mandatory: true, sequence: 9, completed: false },
    ]
  },
  incoming_qc: {
    name: 'Incoming QC',
    description: 'Inspection',
    items: [
      { id: '1', checklistId: 'incoming_qc', item: 'Inspection plan available', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'incoming_qc', item: 'Material identified', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'incoming_qc', item: 'Drawing available', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'incoming_qc', item: 'Quantity inspected', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'incoming_qc', item: 'Visual inspection completed', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'incoming_qc', item: 'Dimensional inspection completed', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'incoming_qc', item: 'Test reports verified', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'incoming_qc', item: 'Accepted quantity entered', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'incoming_qc', item: 'Rejected quantity entered', mandatory: true, sequence: 9, completed: false },
      { id: '10', checklistId: 'incoming_qc', item: 'NCR created if required', mandatory: true, sequence: 10, completed: false },
      { id: '11', checklistId: 'incoming_qc', item: 'Stores informed', mandatory: true, sequence: 11, completed: false },
    ]
  },
  work_order: {
    name: 'Work Order',
    description: 'Production Start',
    items: [
      { id: '1', checklistId: 'work_order', item: 'Material available', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'work_order', item: 'Drawing available', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'work_order', item: 'Work instructions available', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'work_order', item: 'Machine available', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'work_order', item: 'Operator assigned', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'work_order', item: 'Operation started', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'work_order', item: 'Start time captured', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'work_order', item: 'Completion quantity captured', mandatory: true, sequence: 8, completed: false },
      { id: '9', checklistId: 'work_order', item: 'Rejection quantity captured', mandatory: true, sequence: 9, completed: false },
      { id: '10', checklistId: 'work_order', item: 'Rejection reason captured', mandatory: true, sequence: 10, completed: false },
      { id: '11', checklistId: 'work_order', item: 'End time captured', mandatory: true, sequence: 11, completed: false },
      { id: '12', checklistId: 'work_order', item: 'Next operation released', mandatory: true, sequence: 12, completed: false },
    ]
  },
  assembly: {
    name: 'Assembly',
    description: 'Component Assembly',
    items: [
      { id: '1', checklistId: 'assembly', item: 'All components available', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'assembly', item: 'BOM verified', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'assembly', item: 'Correct revision verified', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'assembly', item: 'Assembly started', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'assembly', item: 'Torque checks completed', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'assembly', item: 'Alignment completed', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'assembly', item: 'Assembly report updated', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'assembly', item: 'Ready for testing', mandatory: true, sequence: 8, completed: false },
    ]
  },
  testing: {
    name: 'Testing',
    description: 'Quality Testing',
    items: [
      { id: '1', checklistId: 'testing', item: 'Test procedure available', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'testing', item: 'Instruments calibrated', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'testing', item: 'Hydro test completed', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'testing', item: 'Performance test completed', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'testing', item: 'Leakage test completed', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'testing', item: 'Results recorded', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'testing', item: 'Test report generated', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'testing', item: 'QC informed', mandatory: true, sequence: 8, completed: false },
    ]
  },
  final_qc: {
    name: 'Final QC',
    description: 'Final Inspection',
    items: [
      { id: '1', checklistId: 'final_qc', item: 'Assembly verified', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'final_qc', item: 'Test report reviewed', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'final_qc', item: 'Visual inspection completed', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'final_qc', item: 'Name plate verified', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'final_qc', item: 'Documentation verified', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'final_qc', item: 'Certificates prepared', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'final_qc', item: 'Final QC approval completed', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'final_qc', item: 'Dispatch clearance released', mandatory: true, sequence: 8, completed: false },
    ]
  },
  dispatch: {
    name: 'Dispatch',
    description: 'Shipping Preparation',
    items: [
      { id: '1', checklistId: 'dispatch', item: 'Packing completed', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'dispatch', item: 'Packing photos uploaded', mandatory: false, sequence: 2, completed: false },
      { id: '3', checklistId: 'dispatch', item: 'Invoice generated', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'dispatch', item: 'DC generated', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'dispatch', item: 'E-way bill generated', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'dispatch', item: 'LR uploaded', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'dispatch', item: 'Customer informed', mandatory: true, sequence: 7, completed: false },
      { id: '8', checklistId: 'dispatch', item: 'Dispatch completed', mandatory: true, sequence: 8, completed: false },
    ]
  },
  accounts: {
    name: 'Accounts',
    description: 'Financial Closure',
    items: [
      { id: '1', checklistId: 'accounts', item: 'Invoice generated', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'accounts', item: 'Payment received', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'accounts', item: 'Outstanding verified', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'accounts', item: 'Receipt uploaded', mandatory: false, sequence: 4, completed: false },
      { id: '5', checklistId: 'accounts', item: 'Delivery confirmed', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'accounts', item: 'Customer account closed', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'accounts', item: 'Order financially closed', mandatory: true, sequence: 7, completed: false },
    ]
  },
  qms: {
    name: 'Quality Management System',
    description: 'QMS Records',
    items: [
      { id: '1', checklistId: 'qms', item: 'NCR created', mandatory: true, sequence: 1, completed: false },
      { id: '2', checklistId: 'qms', item: 'Root cause identified', mandatory: true, sequence: 2, completed: false },
      { id: '3', checklistId: 'qms', item: 'Containment action taken', mandatory: true, sequence: 3, completed: false },
      { id: '4', checklistId: 'qms', item: 'Responsible person assigned', mandatory: true, sequence: 4, completed: false },
      { id: '5', checklistId: 'qms', item: 'CAPA required evaluated', mandatory: true, sequence: 5, completed: false },
      { id: '6', checklistId: 'qms', item: 'Closure evidence uploaded', mandatory: true, sequence: 6, completed: false },
      { id: '7', checklistId: 'qms', item: 'QMS record closed', mandatory: true, sequence: 7, completed: false },
    ]
  },
}

export function createChecklistFromMaster(
  masterId: DepartmentType,
  orderId: string,
  assignedTo: string
): ChecklistMaster {
  const master = CHECKLIST_MASTERS[masterId]
  if (!master) throw new Error(`Checklist master not found for ${masterId}`)

  const items = master.items || []
  const completed = items.filter(i => i.completed).length

  return {
    id: `checklist-${masterId}-${orderId}-${Date.now()}`,
    department: masterId,
    name: master.name || '',
    description: master.description || '',
    items: items.map(item => ({ ...item })),
    totalItems: items.length,
    completedItems: completed,
    completionPercentage: Math.round((completed / items.length) * 100),
    status: completed === 0 ? 'not_started' : completed < items.length ? 'in_progress' : 'completed',
    assignedTo,
    orderId,
    createdDate: new Date(),
  }
}
