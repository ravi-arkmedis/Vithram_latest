// User and Role Types
export type UserRole = 'owner' | 'sales' | 'finance' | 'engineering' | 'planning' | 'stores' | 'purchase' | 'accounts' | 'grn' | 'incoming_qc' | 'work_order' | 'assembly' | 'final_qc' | 'dispatch' | 'qms' | 'testing'

export type DepartmentType = 
  | 'sales'
  | 'finance'
  | 'engineering'
  | 'planning'
  | 'stores'
  | 'purchase'
  | 'grn'
  | 'incoming_qc'
  | 'work_order'
  | 'assembly'
  | 'testing'
  | 'final_qc'
  | 'dispatch'
  | 'accounts'
  | 'qms'

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  department: string
  avatar?: string
}

// Order Types
export type OrderStage = 
  | 'sales'
  | 'finance'
  | 'engineering'
  | 'planning'
  | 'stores'
  | 'purchase'
  | 'grn'
  | 'incoming_qc'
  | 'work_order'
  | 'assembly'
  | 'final_qc'
  | 'dispatch'
  | 'completed'

export type OrderStatus = 'pending' | 'in_progress' | 'on_hold' | 'completed' | 'delayed' | 'cancelled'

export interface OrderStageData {
  stage: OrderStage
  status: OrderStatus
  assignedTo: string
  startDate: Date
  endDate?: Date
  notes: string
}

export interface Order {
  id: string
  orderNumber: string
  customerName: string
  customerEmail: string
  productName: string
  quantity: number
  unitPrice: number
  totalValue: number
  currentStage: OrderStage
  status: OrderStatus
  createdDate: Date
  targetCompletionDate: Date
  actualCompletionDate?: Date
  priority: 'low' | 'medium' | 'high' | 'critical'
  stageHistory: OrderStageData[]
  notes: string
  attachments: string[]
}

// Work Order Types
export type WOStatus = 'pending' | 'in_progress' | 'completed' | 'rejected' | 'on_hold'

export interface WorkOrderOperation {
  operationId: string
  operationName: string
  sequenceNumber: number
  workCenter: string
  plannedQuantity: number
  completedQuantity: number
  rejectedQuantity: number
  pendingQuantity: number
  estimatedHours: number
  actualHours?: number
  status: WOStatus
  notes: string
}

export interface WorkOrder {
  id: string
  workOrderNumber: string
  orderId: string
  orderNumber: string
  productName: string
  totalQuantity: number
  department: string
  createdDate: Date
  dueDate: Date
  status: WOStatus
  operations: WorkOrderOperation[]
  completionPercentage: number
  notes: string
}

// Quality Management System (QMS) Types
export type QMSRecordType = 'ncr' | 'afr' | 'dar' | 'capa' | 'calibration'

export interface QMSRecord {
  id: string
  recordNumber: string
  type: QMSRecordType
  orderId: string
  department: string
  severity: 'low' | 'medium' | 'high' | 'critical'
  description: string
  detectedDate: Date
  dueDate: Date
  assignedTo: string
  status: 'open' | 'in_progress' | 'resolved' | 'closed'
  rootCause?: string
  correctionAction?: string
  verificationDate?: Date
  attachments: string[]
}

// Work Center Types
export interface WorkCenter {
  id: string
  name: string
  capacity: number // units per hour
  currentLoad: number // current utilization %
  operationsScheduled: number
  bottleneckRisk: boolean
  suggestedOutsourcing?: boolean
  department: string
}

// Checklist Types
export interface ChecklistItem {
  id: string
  checklistId: string
  item: string
  mandatory: boolean
  sequence: number
  completed: boolean
  completedBy?: string
  completedDate?: Date
  notes?: string
}

export interface ChecklistMaster {
  id: string
  department: DepartmentType
  name: string
  description: string
  items: ChecklistItem[]
  totalItems: number
  completedItems: number
  completionPercentage: number
  status: 'not_started' | 'in_progress' | 'completed'
  assignedTo?: string
  orderId: string
  createdDate: Date
  completedDate?: Date
}

export interface DepartmentTask {
  department: DepartmentType
  departmentName: string
  currentTask: string
  orderId: string
  status: 'completed' | 'in_progress' | 'pending' | 'blocked'
  checklist: ChecklistMaster
}

// Activity Types
export interface Activity {
  id: string
  orderId: string
  department: DepartmentType
  description: string
  type: 'status_update' | 'task_completed' | 'issue_raised' | 'approval' | 'material_received' | 'quality_check' | 'note'
  createdBy: string
  createdDate: Date
  status: 'completed' | 'in_progress' | 'pending'
  priority: 'low' | 'medium' | 'high' | 'critical'
  relatedWorkOrder?: string
  notes?: string
}

// Task Types
export interface AssignedTask {
  id: string
  orderId: string
  department: DepartmentType
  title: string
  description: string
  assignedTo: string // employee name
  assignedBy: string // who assigned it
  priority: 'low' | 'medium' | 'high' | 'urgent'
  status: 'open' | 'in_progress' | 'completed' | 'blocked' | 'cancelled'
  dueDate: Date
  createdDate: Date
  completedDate?: Date
  tags?: string[]
  linkedActivities?: string[] // activity IDs
}

// Team Member Types
export interface TeamMember {
  id: string
  name: string
  email: string
  department: DepartmentType
  designation: string
  active: boolean
  avatar?: string
  tasksAssigned: number
  tasksCompleted: number
}

// Routing Master Types
export interface RoutingOperation {
  sequenceNumber: number
  operationId: string
  operationName: string
  workCenter: string
  estimatedTime: number // in hours
  resources: string[]
  instructions: string
}

export interface RoutingMaster {
  id: string
  routingNumber: string
  productName: string
  version: number
  operations: RoutingOperation[]
  totalEstimatedTime: number
  createdDate: Date
  modifiedDate: Date
  createdBy: string
  status: 'active' | 'inactive' | 'draft'
}

// Metrics Types
export interface DashboardMetrics {
  totalOrders: number
  activeOrders: number
  completedOrders: number
  delayedOrders: number
  totalRevenue: number
  averageCompletionTime: number // in days
  qualityScore: number // percentage
  departmentMetrics: Record<string, {
    activeWO: number
    completionRate: number
    qualityIssues: number
  }>
}

// Filter Types
export interface FilterState {
  department?: string
  status?: OrderStatus | WOStatus
  priority?: 'low' | 'medium' | 'high' | 'critical'
  dateRange?: {
    from: Date
    to: Date
  }
  searchTerm?: string
}
