import { Activity, AssignedTask, TeamMember, DepartmentType } from '@/lib/types'

// Team Members per Department
export const TEAM_MEMBERS: Record<DepartmentType, TeamMember[]> = {
  sales: [
    { id: 'tm-s1', name: 'Rajesh Kumar', email: 'rajesh.kumar@vithram.com', department: 'sales', designation: 'Sales Manager', active: true, tasksAssigned: 5, tasksCompleted: 18 },
    { id: 'tm-s2', name: 'Priya Singh', email: 'priya.singh@vithram.com', department: 'sales', designation: 'Sales Executive', active: true, tasksAssigned: 3, tasksCompleted: 12 },
    { id: 'tm-s3', name: 'Amit Patel', email: 'amit.patel@vithram.com', department: 'sales', designation: 'Order Coordinator', active: true, tasksAssigned: 7, tasksCompleted: 24 },
  ],
  finance: [
    { id: 'tm-f1', name: 'Meera Sharma', email: 'meera.sharma@vithram.com', department: 'finance', designation: 'Finance Manager', active: true, tasksAssigned: 4, tasksCompleted: 16 },
    { id: 'tm-f2', name: 'Vikram Reddy', email: 'vikram.reddy@vithram.com', department: 'finance', designation: 'Accountant', active: true, tasksAssigned: 6, tasksCompleted: 22 },
  ],
  engineering: [
    { id: 'tm-e1', name: 'Arjun Desai', email: 'arjun.desai@vithram.com', department: 'engineering', designation: 'Lead Engineer', active: true, tasksAssigned: 3, tasksCompleted: 14 },
    { id: 'tm-e2', name: 'Neha Verma', email: 'neha.verma@vithram.com', department: 'engineering', designation: 'Design Engineer', active: true, tasksAssigned: 5, tasksCompleted: 19 },
    { id: 'tm-e3', name: 'Suresh Nair', email: 'suresh.nair@vithram.com', department: 'engineering', designation: 'Technical Specialist', active: true, tasksAssigned: 4, tasksCompleted: 17 },
  ],
  planning: [
    { id: 'tm-p1', name: 'Deepak Joshi', email: 'deepak.joshi@vithram.com', department: 'planning', designation: 'Production Planner', active: true, tasksAssigned: 6, tasksCompleted: 21 },
    { id: 'tm-p2', name: 'Sneha Kapoor', email: 'sneha.kapoor@vithram.com', department: 'planning', designation: 'Scheduler', active: true, tasksAssigned: 4, tasksCompleted: 15 },
  ],
  stores: [
    { id: 'tm-st1', name: 'Ravi Kumar', email: 'ravi.kumar@vithram.com', department: 'stores', designation: 'Store Manager', active: true, tasksAssigned: 5, tasksCompleted: 20 },
    { id: 'tm-st2', name: 'Anjali Gupta', email: 'anjali.gupta@vithram.com', department: 'stores', designation: 'Material Handler', active: true, tasksAssigned: 7, tasksCompleted: 25 },
  ],
  purchase: [
    { id: 'tm-pu1', name: 'Harish Menon', email: 'harish.menon@vithram.com', department: 'purchase', designation: 'Procurement Manager', active: true, tasksAssigned: 4, tasksCompleted: 18 },
    { id: 'tm-pu2', name: 'Ritika Das', email: 'ritika.das@vithram.com', department: 'purchase', designation: 'Buyer', active: true, tasksAssigned: 6, tasksCompleted: 23 },
  ],
  grn: [
    { id: 'tm-grn1', name: 'Karthik Rao', email: 'karthik.rao@vithram.com', department: 'grn', designation: 'GRN Coordinator', active: true, tasksAssigned: 5, tasksCompleted: 19 },
  ],
  incoming_qc: [
    { id: 'tm-iq1', name: 'Pradeep Singh', email: 'pradeep.singh@vithram.com', department: 'incoming_qc', designation: 'Quality Inspector', active: true, tasksAssigned: 6, tasksCompleted: 24 },
    { id: 'tm-iq2', name: 'Divya Pant', email: 'divya.pant@vithram.com', department: 'incoming_qc', designation: 'QC Technician', active: true, tasksAssigned: 4, tasksCompleted: 16 },
  ],
  work_order: [
    { id: 'tm-wo1', name: 'Sandeep Kumar', email: 'sandeep.kumar@vithram.com', department: 'work_order', designation: 'WO Manager', active: true, tasksAssigned: 5, tasksCompleted: 21 },
  ],
  assembly: [
    { id: 'tm-a1', name: 'Mohit Sharma', email: 'mohit.sharma@vithram.com', department: 'assembly', designation: 'Assembly Lead', active: true, tasksAssigned: 7, tasksCompleted: 28 },
    { id: 'tm-a2', name: 'Lakshmi Iyer', email: 'lakshmi.iyer@vithram.com', department: 'assembly', designation: 'Assembly Technician', active: true, tasksAssigned: 6, tasksCompleted: 22 },
    { id: 'tm-a3', name: 'Rohan Mehta', email: 'rohan.mehta@vithram.com', department: 'assembly', designation: 'Assembly Technician', active: true, tasksAssigned: 5, tasksCompleted: 19 },
  ],
  testing: [
    { id: 'tm-t1', name: 'Arun Bhat', email: 'arun.bhat@vithram.com', department: 'testing', designation: 'Test Engineer', active: true, tasksAssigned: 4, tasksCompleted: 17 },
    { id: 'tm-t2', name: 'Pooja Malhotra', email: 'pooja.malhotra@vithram.com', department: 'testing', designation: 'QA Technician', active: true, tasksAssigned: 5, tasksCompleted: 20 },
  ],
  final_qc: [
    { id: 'tm-fq1', name: 'Sunil Pandey', email: 'sunil.pandey@vithram.com', department: 'final_qc', designation: 'Final QC Lead', active: true, tasksAssigned: 5, tasksCompleted: 22 },
    { id: 'tm-fq2', name: 'Bhavna Srivastava', email: 'bhavna.srivastava@vithram.com', department: 'final_qc', designation: 'QC Inspector', active: true, tasksAssigned: 4, tasksCompleted: 16 },
  ],
  dispatch: [
    { id: 'tm-d1', name: 'Nitin Saxena', email: 'nitin.saxena@vithram.com', department: 'dispatch', designation: 'Logistics Coordinator', active: true, tasksAssigned: 6, tasksCompleted: 25 },
  ],
  accounts: [
    { id: 'tm-ac1', name: 'Seema Nair', email: 'seema.nair@vithram.com', department: 'accounts', designation: 'Accountant', active: true, tasksAssigned: 4, tasksCompleted: 15 },
  ],
  qms: [
    { id: 'tm-q1', name: 'Vinay Gupta', email: 'vinay.gupta@vithram.com', department: 'qms', designation: 'QMS Manager', active: true, tasksAssigned: 3, tasksCompleted: 12 },
  ],
}

// Sample Activities for Orders
export const SAMPLE_ACTIVITIES: Activity[] = [
  // Order VT-2401 Activities
  { id: 'act-1', orderId: 'ord-1', department: 'sales', description: 'Order confirmed and entered into system', type: 'status_update', createdBy: 'Rajesh Kumar', createdDate: new Date(2024, 4, 1), status: 'completed', priority: 'high' },
  { id: 'act-2', orderId: 'ord-1', department: 'sales', description: 'Customer specifications verified', type: 'approval', createdBy: 'Priya Singh', createdDate: new Date(2024, 4, 1, 10), status: 'completed', priority: 'high' },
  { id: 'act-3', orderId: 'ord-1', department: 'sales', description: 'Order quantity confirmed: 150 units', type: 'status_update', createdBy: 'Amit Patel', createdDate: new Date(2024, 4, 1, 14), status: 'completed', priority: 'medium' },
  
  { id: 'act-4', orderId: 'ord-1', department: 'finance', description: 'Advance payment received - 50%', type: 'task_completed', createdBy: 'Meera Sharma', createdDate: new Date(2024, 4, 2), status: 'completed', priority: 'high' },
  { id: 'act-5', orderId: 'ord-1', department: 'finance', description: 'Invoice generated and sent', type: 'status_update', createdBy: 'Vikram Reddy', createdDate: new Date(2024, 4, 2, 11), status: 'completed', priority: 'medium' },
  { id: 'act-6', orderId: 'ord-1', department: 'finance', description: 'Credit check completed - Approved', type: 'approval', createdBy: 'Meera Sharma', createdDate: new Date(2024, 4, 2, 15), status: 'completed', priority: 'high' },
  
  { id: 'act-7', orderId: 'ord-1', department: 'engineering', description: 'Design review initiated', type: 'status_update', createdBy: 'Arjun Desai', createdDate: new Date(2024, 4, 3), status: 'in_progress', priority: 'high' },
  { id: 'act-8', orderId: 'ord-1', department: 'engineering', description: 'GA drawings reviewed and approved', type: 'approval', createdBy: 'Neha Verma', createdDate: new Date(2024, 4, 3, 13), status: 'completed', priority: 'high' },
  { id: 'act-9', orderId: 'ord-1', department: 'engineering', description: 'Technical specifications finalized', type: 'task_completed', createdBy: 'Suresh Nair', createdDate: new Date(2024, 4, 3, 16), status: 'completed', priority: 'high' },
  { id: 'act-10', orderId: 'ord-1', department: 'engineering', description: 'BOM created and validated', type: 'status_update', createdBy: 'Arjun Desai', createdDate: new Date(2024, 4, 4), status: 'completed', priority: 'medium' },
  
  { id: 'act-11', orderId: 'ord-1', department: 'planning', description: 'Production schedule planned', type: 'status_update', createdBy: 'Deepak Joshi', createdDate: new Date(2024, 4, 5), status: 'completed', priority: 'high' },
  { id: 'act-12', orderId: 'ord-1', department: 'planning', description: 'Resource allocation completed', type: 'task_completed', createdBy: 'Sneha Kapoor', createdDate: new Date(2024, 4, 5, 11), status: 'completed', priority: 'high' },
  { id: 'act-13', orderId: 'ord-1', department: 'planning', description: 'Material shortage identified for components', type: 'issue_raised', createdBy: 'Deepak Joshi', createdDate: new Date(2024, 4, 5, 14), status: 'in_progress', priority: 'critical', notes: 'Shortage for mechanical seals - 50 units' },
  
  { id: 'act-14', orderId: 'ord-1', department: 'stores', description: 'Raw material stock verified', type: 'status_update', createdBy: 'Ravi Kumar', createdDate: new Date(2024, 4, 6), status: 'in_progress', priority: 'high' },
  { id: 'act-15', orderId: 'ord-1', department: 'stores', description: 'Material allocation initiated', type: 'task_completed', createdBy: 'Anjali Gupta', createdDate: new Date(2024, 4, 6, 10), status: 'in_progress', priority: 'high' },
  
  { id: 'act-16', orderId: 'ord-1', department: 'purchase', description: 'Supplier identified for mechanical seals', type: 'status_update', createdBy: 'Harish Menon', createdDate: new Date(2024, 4, 7), status: 'in_progress', priority: 'critical' },
  { id: 'act-17', orderId: 'ord-1', department: 'purchase', description: 'PO raised - Supplier ETA: 26-May-2024', type: 'task_completed', createdBy: 'Ritika Das', createdDate: new Date(2024, 4, 7, 14), status: 'in_progress', priority: 'high' },
  
  { id: 'act-18', orderId: 'ord-1', department: 'grn', description: 'Awaiting supplier inward delivery', type: 'status_update', createdBy: 'Karthik Rao', createdDate: new Date(2024, 4, 8), status: 'pending', priority: 'high' },
  
  { id: 'act-19', orderId: 'ord-1', department: 'incoming_qc', description: 'Waiting for materials to arrive', type: 'status_update', createdBy: 'Pradeep Singh', createdDate: new Date(2024, 4, 8), status: 'pending', priority: 'medium' },
  
  { id: 'act-20', orderId: 'ord-1', department: 'work_order', description: 'WO-2405-001 created and scheduled', type: 'task_completed', createdBy: 'Sandeep Kumar', createdDate: new Date(2024, 4, 9), status: 'in_progress', priority: 'high', relatedWorkOrder: 'WO-2405-001' },
  
  { id: 'act-21', orderId: 'ord-1', department: 'assembly', description: 'Waiting for all components before assembly', type: 'status_update', createdBy: 'Mohit Sharma', createdDate: new Date(2024, 4, 10), status: 'pending', priority: 'high', notes: 'Mechanical seals still pending' },
  
  { id: 'act-22', orderId: 'ord-1', department: 'testing', description: 'Test plan prepared', type: 'status_update', createdBy: 'Arun Bhat', createdDate: new Date(2024, 4, 11), status: 'pending', priority: 'medium' },
  
  { id: 'act-23', orderId: 'ord-1', department: 'final_qc', description: 'Final QC procedure documented', type: 'status_update', createdBy: 'Sunil Pandey', createdDate: new Date(2024, 4, 11), status: 'pending', priority: 'medium' },
  
  { id: 'act-24', orderId: 'ord-1', department: 'dispatch', description: 'Dispatch schedule prepared', type: 'status_update', createdBy: 'Nitin Saxena', createdDate: new Date(2024, 4, 12), status: 'pending', priority: 'low' },
]

// Sample Assigned Tasks
export const SAMPLE_TASKS: AssignedTask[] = [
  { id: 'task-1', orderId: 'ord-1', department: 'sales', title: 'Verify customer contact details', description: 'Confirm and validate all customer contact information for order VT-2401', assignedTo: 'Priya Singh', assignedBy: 'Rajesh Kumar', priority: 'high', status: 'completed', dueDate: new Date(2024, 4, 2), createdDate: new Date(2024, 4, 1), completedDate: new Date(2024, 4, 1, 11), tags: ['sales', 'vt-2401'] },
  
  { id: 'task-2', orderId: 'ord-1', department: 'sales', title: 'Generate sales order acknowledgment', description: 'Create and send sales order acknowledgment to customer', assignedTo: 'Amit Patel', assignedBy: 'Rajesh Kumar', priority: 'high', status: 'completed', dueDate: new Date(2024, 4, 2), createdDate: new Date(2024, 4, 1), completedDate: new Date(2024, 4, 1, 14) },
  
  { id: 'task-3', orderId: 'ord-1', department: 'finance', title: 'Follow up on advance payment', description: 'Send reminder to customer for 50% advance payment', assignedTo: 'Meera Sharma', assignedBy: 'Vikram Reddy', priority: 'critical', status: 'completed', dueDate: new Date(2024, 4, 2), createdDate: new Date(2024, 4, 1), completedDate: new Date(2024, 4, 2, 9) },
  
  { id: 'task-4', orderId: 'ord-1', department: 'engineering', title: 'Review detailed drawings', description: 'Perform detailed technical review of GA drawings for mechanical design', assignedTo: 'Neha Verma', assignedBy: 'Arjun Desai', priority: 'high', status: 'in_progress', dueDate: new Date(2024, 4, 5), createdDate: new Date(2024, 4, 3) },
  
  { id: 'task-5', orderId: 'ord-1', department: 'planning', title: 'Create BOM and scheduling', description: 'Prepare complete bill of materials and production schedule', assignedTo: 'Deepak Joshi', assignedBy: 'Sneha Kapoor', priority: 'high', status: 'in_progress', dueDate: new Date(2024, 4, 6), createdDate: new Date(2024, 4, 4) },
  
  { id: 'task-6', orderId: 'ord-1', department: 'stores', title: 'Allocate raw materials', description: 'Allocate required raw materials from warehouse inventory', assignedTo: 'Anjali Gupta', assignedBy: 'Ravi Kumar', priority: 'high', status: 'in_progress', dueDate: new Date(2024, 4, 8), createdDate: new Date(2024, 4, 6) },
  
  { id: 'task-7', orderId: 'ord-1', department: 'purchase', title: 'Expedite mechanical seals delivery', description: 'Follow up with supplier to expedite delivery of mechanical seals - critical shortage', assignedTo: 'Ritika Das', assignedBy: 'Harish Menon', priority: 'critical', status: 'in_progress', dueDate: new Date(2024, 5, 26), createdDate: new Date(2024, 4, 7), tags: ['critical', 'blocking'] },
  
  { id: 'task-8', orderId: 'ord-1', department: 'assembly', title: 'Prepare assembly work instructions', description: 'Document detailed assembly procedures for production team', assignedTo: 'Mohit Sharma', assignedBy: 'Lakshmi Iyer', priority: 'high', status: 'pending', dueDate: new Date(2024, 5, 1), createdDate: new Date(2024, 4, 10) },
  
  { id: 'task-9', orderId: 'ord-1', department: 'quality', title: 'Incoming material inspection', description: 'Inspect and certify received mechanical seals', assignedTo: 'Pradeep Singh', assignedBy: 'Divya Pant', priority: 'high', status: 'pending', dueDate: new Date(2024, 5, 27), createdDate: new Date(2024, 4, 7) },
]

export function createTeamMembersForDepartment(department: DepartmentType): TeamMember[] {
  return TEAM_MEMBERS[department] || []
}

export function getActivitiesForOrder(orderId: string): Activity[] {
  return SAMPLE_ACTIVITIES.filter(a => a.orderId === orderId)
}

export function getActivitiesForDepartment(orderId: string, department: DepartmentType): Activity[] {
  return SAMPLE_ACTIVITIES.filter(a => a.orderId === orderId && a.department === department)
}

export function getTasksForDepartment(department: DepartmentType): AssignedTask[] {
  return SAMPLE_TASKS.filter(t => t.department === department)
}
