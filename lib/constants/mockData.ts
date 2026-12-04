import { Order, WorkOrder, QMSRecord, WorkCenter, RoutingMaster, User } from '@/lib/types'

// Mock Users
export const MOCK_USERS: User[] = [
  {
    id: '1',
    name: 'Rajesh Kumar',
    email: 'rajesh@vithram.com',
    role: 'owner',
    department: 'Management',
    avatar: '👤'
  },
  {
    id: '2',
    name: 'Priya Singh',
    email: 'priya@vithram.com',
    role: 'sales',
    department: 'Sales'
  },
  {
    id: '3',
    name: 'Amit Patel',
    email: 'amit@vithram.com',
    role: 'finance',
    department: 'Finance'
  },
  {
    id: '4',
    name: 'Deepak Verma',
    email: 'deepak@vithram.com',
    role: 'engineering',
    department: 'Engineering'
  },
  {
    id: '5',
    name: 'Isha Gupta',
    email: 'isha@vithram.com',
    role: 'planning',
    department: 'Planning'
  }
]

// Mock Orders - 30 orders in various stages
export const MOCK_ORDERS: Order[] = [
  {
    id: 'ord-001',
    orderNumber: 'ORD-2026-001',
    customerName: 'TechCorp India',
    customerEmail: 'orders@techcorp.in',
    productName: 'Industrial Motor Assembly',
    quantity: 50,
    unitPrice: 15000,
    totalValue: 750000,
    currentStage: 'assembly',
    status: 'in_progress',
    createdDate: new Date('2026-01-05'),
    targetCompletionDate: new Date('2026-02-15'),
    priority: 'high',
    stageHistory: [
      { stage: 'sales', status: 'completed', assignedTo: 'Priya Singh', startDate: new Date('2026-01-05'), endDate: new Date('2026-01-06'), notes: 'Order confirmed' },
      { stage: 'finance', status: 'completed', assignedTo: 'Amit Patel', startDate: new Date('2026-01-06'), endDate: new Date('2026-01-08'), notes: 'Payment received' },
      { stage: 'engineering', status: 'completed', assignedTo: 'Deepak Verma', startDate: new Date('2026-01-08'), endDate: new Date('2026-01-12'), notes: 'Design approved' },
      { stage: 'planning', status: 'completed', assignedTo: 'Isha Gupta', startDate: new Date('2026-01-12'), endDate: new Date('2026-01-15'), notes: 'Schedule created' },
      { stage: 'assembly', status: 'in_progress', assignedTo: 'Rajesh Kumar', startDate: new Date('2026-01-15'), notes: 'Assembly in progress' }
    ],
    notes: 'Priority order - high-value customer',
    attachments: []
  },
  {
    id: 'ord-002',
    orderNumber: 'ORD-2026-002',
    customerName: 'GlobalTech Solutions',
    customerEmail: 'purchase@globaltech.com',
    productName: 'Control Panel System',
    quantity: 25,
    unitPrice: 25000,
    totalValue: 625000,
    currentStage: 'finance',
    status: 'pending',
    createdDate: new Date('2026-01-10'),
    targetCompletionDate: new Date('2026-03-01'),
    priority: 'medium',
    stageHistory: [
      { stage: 'sales', status: 'completed', assignedTo: 'Priya Singh', startDate: new Date('2026-01-10'), endDate: new Date('2026-01-11'), notes: 'Order logged' },
      { stage: 'finance', status: 'in_progress', assignedTo: 'Amit Patel', startDate: new Date('2026-01-11'), notes: 'Processing invoice' }
    ],
    notes: '',
    attachments: []
  },
  {
    id: 'ord-003',
    orderNumber: 'ORD-2026-003',
    customerName: 'Power Systems Ltd',
    customerEmail: 'admin@powersys.in',
    productName: 'Transformer Unit',
    quantity: 10,
    unitPrice: 85000,
    totalValue: 850000,
    currentStage: 'completed',
    status: 'completed',
    createdDate: new Date('2025-12-01'),
    targetCompletionDate: new Date('2026-01-15'),
    actualCompletionDate: new Date('2026-01-14'),
    priority: 'critical',
    stageHistory: [
      { stage: 'sales', status: 'completed', assignedTo: 'Priya Singh', startDate: new Date('2025-12-01'), endDate: new Date('2025-12-02'), notes: '' },
      { stage: 'finance', status: 'completed', assignedTo: 'Amit Patel', startDate: new Date('2025-12-02'), endDate: new Date('2025-12-04'), notes: '' },
      { stage: 'engineering', status: 'completed', assignedTo: 'Deepak Verma', startDate: new Date('2025-12-04'), endDate: new Date('2025-12-08'), notes: '' },
      { stage: 'assembly', status: 'completed', assignedTo: 'Rajesh Kumar', startDate: new Date('2025-12-08'), endDate: new Date('2026-01-14'), notes: 'Completed on time' }
    ],
    notes: 'Successfully delivered',
    attachments: []
  },
  {
    id: 'ord-004',
    orderNumber: 'ORD-2026-004',
    customerName: 'Industrial Solutions Inc',
    customerEmail: 'orders@indsol.com',
    productName: 'Automation Controller',
    quantity: 40,
    unitPrice: 35000,
    totalValue: 1400000,
    currentStage: 'engineering',
    status: 'delayed',
    createdDate: new Date('2025-11-15'),
    targetCompletionDate: new Date('2026-01-30'),
    priority: 'high',
    stageHistory: [
      { stage: 'sales', status: 'completed', assignedTo: 'Priya Singh', startDate: new Date('2025-11-15'), endDate: new Date('2025-11-16'), notes: '' },
      { stage: 'finance', status: 'completed', assignedTo: 'Amit Patel', startDate: new Date('2025-11-16'), endDate: new Date('2025-11-18'), notes: '' },
      { stage: 'engineering', status: 'in_progress', assignedTo: 'Deepak Verma', startDate: new Date('2025-11-18'), notes: 'Design review delayed - waiting for customer feedback' }
    ],
    notes: 'Design feedback pending from customer',
    attachments: []
  },
  {
    id: 'ord-005',
    orderNumber: 'ORD-2026-005',
    customerName: 'AutoMotive Systems',
    customerEmail: 'procurement@autosys.in',
    productName: 'Engine Management Unit',
    quantity: 100,
    unitPrice: 18000,
    totalValue: 1800000,
    currentStage: 'purchase',
    status: 'in_progress',
    createdDate: new Date('2026-01-15'),
    targetCompletionDate: new Date('2026-03-20'),
    priority: 'critical',
    stageHistory: [
      { stage: 'sales', status: 'completed', assignedTo: 'Priya Singh', startDate: new Date('2026-01-15'), endDate: new Date('2026-01-15'), notes: '' },
      { stage: 'finance', status: 'completed', assignedTo: 'Amit Patel', startDate: new Date('2026-01-15'), endDate: new Date('2026-01-16'), notes: '' },
      { stage: 'engineering', status: 'completed', assignedTo: 'Deepak Verma', startDate: new Date('2026-01-16'), endDate: new Date('2026-01-18'), notes: '' },
      { stage: 'planning', status: 'completed', assignedTo: 'Isha Gupta', startDate: new Date('2026-01-18'), endDate: new Date('2026-01-19'), notes: '' },
      { stage: 'purchase', status: 'in_progress', assignedTo: 'Purchase Head', startDate: new Date('2026-01-19'), notes: 'RFQ sent to suppliers' }
    ],
    notes: 'Large order - bulk purchase coordination',
    attachments: []
  }
]

// Add more mock orders to reach ~30
const additionalOrders: Order[] = Array.from({ length: 25 }, (_, i) => ({
  id: `ord-00${6 + i}`,
  orderNumber: `ORD-2026-${String(6 + i).padStart(3, '0')}`,
  customerName: `Customer ${6 + i}`,
  customerEmail: `customer${6 + i}@example.com`,
  productName: `Product ${6 + i}`,
  quantity: Math.floor(Math.random() * 100) + 10,
  unitPrice: Math.floor(Math.random() * 50000) + 5000,
  totalValue: 0,
  currentStage: ['sales', 'finance', 'engineering', 'planning', 'purchase', 'assembly', 'final_qc', 'completed'][Math.floor(Math.random() * 8)] as any,
  status: ['pending', 'in_progress', 'completed', 'delayed'][Math.floor(Math.random() * 4)] as any,
  createdDate: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000),
  targetCompletionDate: new Date(Date.now() + Math.random() * 60 * 24 * 60 * 60 * 1000),
  priority: ['low', 'medium', 'high', 'critical'][Math.floor(Math.random() * 4)] as any,
  stageHistory: [],
  notes: '',
  attachments: []
}))

additionalOrders.forEach(order => {
  order.totalValue = order.quantity * order.unitPrice
})

export const MOCK_ORDERS_FULL = [...MOCK_ORDERS, ...additionalOrders]

// Mock Work Orders
export const MOCK_WORK_ORDERS: WorkOrder[] = [
  {
    id: 'wo-001',
    workOrderNumber: 'WO-2026-001',
    orderId: 'ord-001',
    orderNumber: 'ORD-2026-001',
    productName: 'Industrial Motor Assembly',
    totalQuantity: 50,
    department: 'assembly',
    createdDate: new Date('2026-01-15'),
    dueDate: new Date('2026-02-10'),
    status: 'in_progress',
    operations: [
      {
        operationId: 'op-001',
        operationName: 'Component Assembly',
        sequenceNumber: 1,
        workCenter: 'WC-001',
        plannedQuantity: 50,
        completedQuantity: 30,
        rejectedQuantity: 0,
        pendingQuantity: 20,
        estimatedHours: 40,
        actualHours: 25,
        status: 'in_progress',
        notes: 'On track'
      },
      {
        operationId: 'op-002',
        operationName: 'Quality Testing',
        sequenceNumber: 2,
        workCenter: 'WC-002',
        plannedQuantity: 50,
        completedQuantity: 0,
        rejectedQuantity: 0,
        pendingQuantity: 50,
        estimatedHours: 30,
        status: 'pending',
        notes: 'Awaiting component completion'
      }
    ],
    completionPercentage: 35,
    notes: 'First batch ready for quality testing'
  },
  {
    id: 'wo-002',
    workOrderNumber: 'WO-2026-002',
    orderId: 'ord-002',
    orderNumber: 'ORD-2026-002',
    productName: 'Control Panel System',
    totalQuantity: 25,
    department: 'engineering',
    createdDate: new Date('2026-01-12'),
    dueDate: new Date('2026-02-20'),
    status: 'pending',
    operations: [
      {
        operationId: 'op-003',
        operationName: 'PCB Design',
        sequenceNumber: 1,
        workCenter: 'WC-005',
        plannedQuantity: 25,
        completedQuantity: 0,
        rejectedQuantity: 0,
        pendingQuantity: 25,
        estimatedHours: 50,
        status: 'pending',
        notes: 'Not started'
      }
    ],
    completionPercentage: 0,
    notes: 'Awaiting design approval'
  }
]

// Mock QMS Records
export const MOCK_QMS_RECORDS: QMSRecord[] = [
  {
    id: 'qms-001',
    recordNumber: 'NCR-2026-001',
    type: 'ncr',
    orderId: 'ord-001',
    department: 'assembly',
    severity: 'medium',
    description: 'Component dimension variance detected',
    detectedDate: new Date('2026-01-16'),
    dueDate: new Date('2026-01-23'),
    assignedTo: 'Quality Lead',
    status: 'in_progress',
    rootCause: 'Calibration drift in lathe machine',
    correctionAction: 'Machine recalibration scheduled',
    attachments: []
  },
  {
    id: 'qms-002',
    recordNumber: 'CAL-2026-001',
    type: 'calibration',
    orderId: 'ord-001',
    department: 'assembly',
    severity: 'high',
    description: 'Precision lathe calibration overdue',
    detectedDate: new Date('2026-01-17'),
    dueDate: new Date('2026-01-20'),
    assignedTo: 'Maintenance',
    status: 'open',
    attachments: []
  }
]

// Mock Work Centers
export const MOCK_WORK_CENTERS: WorkCenter[] = [
  {
    id: 'wc-001',
    name: 'Precision Lathe - A',
    capacity: 100,
    currentLoad: 85,
    operationsScheduled: 5,
    bottleneckRisk: true,
    department: 'assembly'
  },
  {
    id: 'wc-002',
    name: 'CNC Machine - B',
    capacity: 80,
    currentLoad: 45,
    operationsScheduled: 2,
    bottleneckRisk: false,
    department: 'assembly'
  },
  {
    id: 'wc-003',
    name: 'Assembly Line - 1',
    capacity: 150,
    currentLoad: 75,
    operationsScheduled: 4,
    bottleneckRisk: false,
    suggestedOutsourcing: true,
    department: 'assembly'
  },
  {
    id: 'wc-004',
    name: 'Testing Station - A',
    capacity: 50,
    currentLoad: 90,
    operationsScheduled: 3,
    bottleneckRisk: true,
    department: 'final_qc'
  },
  {
    id: 'wc-005',
    name: 'PCB Assembly - A',
    capacity: 120,
    currentLoad: 30,
    operationsScheduled: 1,
    bottleneckRisk: false,
    department: 'assembly'
  }
]

// Mock Routing Master
export const MOCK_ROUTING_MASTERS: RoutingMaster[] = [
  {
    id: 'rm-001',
    routingNumber: 'ROUTE-001',
    productName: 'Industrial Motor Assembly',
    version: 1,
    operations: [
      {
        sequenceNumber: 1,
        operationId: 'op-001',
        operationName: 'Component Preparation',
        workCenter: 'WC-001',
        estimatedTime: 5,
        resources: ['CNC-A', 'Lathe-B'],
        instructions: 'Cut components as per drawing'
      },
      {
        sequenceNumber: 2,
        operationId: 'op-002',
        operationName: 'Assembly',
        workCenter: 'WC-003',
        estimatedTime: 8,
        resources: ['Assembly Station-1'],
        instructions: 'Assemble components following BOM'
      },
      {
        sequenceNumber: 3,
        operationId: 'op-003',
        operationName: 'Quality Testing',
        workCenter: 'WC-004',
        estimatedTime: 6,
        resources: ['Test Station-A'],
        instructions: 'Run all quality tests per spec'
      }
    ],
    totalEstimatedTime: 19,
    createdDate: new Date('2025-12-01'),
    modifiedDate: new Date('2025-12-01'),
    createdBy: 'Deepak Verma',
    status: 'active'
  }
]
