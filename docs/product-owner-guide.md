# Vithram OS — Product Owner Guide

## 1. What the System Does

Vithram OS is a manufacturing operations system. It connects the complete journey from customer order to production, quality, assembly, dispatch, and complaint resolution.

The system helps teams:

- Capture and review customer orders.
- Route work through Sales, Finance, Engineering, and Planning.
- Check material availability through the Bill of Materials (BOM).
- Create Work Orders, Purchase Orders, or Job Orders for shortages.
- Plan capacity and execute production operations.
- Perform quality inspections and corrective actions.
- Manage assembly, dispatch, documents, and customer complaints.
- Control access by user role, screen, and department.

---

## 2. Simple End-to-End Workflow

```text
Login
  ↓
Dashboard
  ↓
Create Customer Order
  ↓
Sales Review
  ↓
Finance Review
  ↓
Engineering Review
  ↓
Planning
  ↓
BOM Explosion and Material Check
  ↓
Create Work Order / Purchase Order / Job Order if needed
  ↓
Capacity Planning and Routing
  ↓
Production
  ↓
Quality Inspection
  ↓
Assembly
  ↓
Dispatch
  ↓
Order Completed
```

If a customer complaint is raised, it follows a parallel service flow:

```text
Complaint Registered
  ↓
Investigation
  ↓
Corrective / Preventive Action
  ↓
Customer Communication
  ↓
Resolution
  ↓
Complaint Closed
```

---

## 3. Login, Users, and Access

### Login screen

The user enters an email address and password. Supabase verifies the credentials. After successful login, the system loads the user's profile, role, and assigned screens.

### How permissions work

```text
User signs in
  ↓
User role is loaded
  ↓
Screen assignments are loaded
  ↓
Department assignments are loaded
  ↓
Sidebar displays permitted pages
```

Owners have unrestricted access. Other users see pages based on their role and explicit screen assignments. Department-specific assignments can further limit which departments appear.

The sidebar shows a loading state while permissions are being loaded so that restricted users do not briefly see links they cannot access.

### Admin settings

Administrators can manage:

- Users
- Roles
- Departments
- Screen access
- Department access
- Checklist items
- Products
- Operations

---

## 4. Dashboard and Sidebar

### Dashboard — `/dashboard`

The dashboard is the user's starting point after login. It provides access to assigned operational modules, tasks, orders, departments, inventory, production, quality, complaints, capacity, and settings.

### Sidebar

The sidebar is permission-aware. It shows only the pages available to the signed-in user. Selecting a link opens the relevant module without changing the underlying data model.

---

## 5. Orders and Approval Workflow

### Orders — `/dashboard/orders`

The Orders screen is used to view, search, filter, and open customer orders.

Typical information includes:

- Customer
- Product
- Quantity
- Required date
- Order status
- Current department
- Progress and outstanding tasks

### New Order — `/dashboard/orders/new`

The user enters customer, product, quantity, and order details. Submitting the form creates an order record and starts the internal review process.

### Order details

The order detail view connects the order to its departments, tasks, documents, approvals, BOM, production, and dispatch information.

### Approval screens

#### Sales Check — `/dashboard/phase1/sales-check`

Sales confirms the commercial and customer information.

#### Finance Check — `/dashboard/phase1/finance-check`

Finance confirms payment, commercial, and financial requirements.

#### Engineering — `/dashboard/phase1/engineering`

Engineering confirms technical requirements, product information, and design inputs.

#### Planning — `/dashboard/phase1/planning`

Planning confirms manufacturing requirements, routing, material needs, and readiness for production.

### Approval movement

```text
Order Created
  ↓
Sales Checklist
  ↓
Finance Checklist
  ↓
Engineering Checklist
  ↓
Planning Checklist
  ↓
BOM and Production Preparation
```

Each department updates its checklist and status. The order's progress is built from these department activities.

---

## 6. Departments

### Departments — `/dashboard/departments`

This is the department overview. It provides access to the departments available to the user.

### Department command center — `/dashboard/departments/[department]`

The command center shows information relevant to one department, such as:

- Department orders
- Department tasks
- Team workload
- Current activities
- Progress and exceptions

### Department orders — `/dashboard/departments/[department]/orders`

Shows orders assigned to the selected department.

### Department tasks — `/dashboard/departments/[department]/tasks`

Shows tasks assigned to that department.

---

## 7. Tasks

### My Tasks — `/dashboard/my-tasks`

Shows tasks assigned to the current user.

### All Tasks — `/dashboard/all-tasks`

Provides a broader view of tasks across users and departments.

### Task actions

Users can generally:

- View task details.
- Change task status.
- Add comments.
- Attach documents.
- Review activity history.

Typical status flow:

```text
Pending → In Progress → Completed
```

### Data movement

```text
Task screen
  ↓
Task API
  ↓
Task database record
  ↓
Updated status / comment / attachment
  ↓
Task list and department progress
```

---

## 8. BOM Explosion and Material Shortages

### BOM Explosion — `/dashboard/bom-explosion`

This screen expands a product into its components and compares required quantities against available inventory.

The user:

1. Selects an order.
2. Loads the product BOM.
3. Expands components and sub-components.
4. Reviews required quantity, available quantity, and shortage quantity.
5. Selects an item to view details.

### Shortage actions

When an item has a shortage, the user can create:

- **Create WO** — make the item internally.
- **Create PO** — purchase the item from a supplier.
- **Create JO** — send the item for subcontracting.

The selected item is passed to the relevant create page with its item code, name, UOM, shortage quantity, and source order.

```text
BOM
  ↓
Required quantity
  ↓
Inventory comparison
  ↓
Shortage identified
  ↓
WO / PO / JO created
```

---

## 9. Inventory

### Inventory Master — `/dashboard/inventory-master`

Maintains item master information, including:

- Item code and name
- Item type
- Category
- Unit of measure
- Store location
- Minimum level
- Maximum level
- Lead time
- Preferred fulfillment method

### Inventory item details

Users can open an item to review and maintain its master information.

### Stores — `/dashboard/stores`

Supports store and location-related inventory activities.

### Production inventory — `/dashboard/production/inventory`

Shows inventory information relevant to production.

### GRN — `/dashboard/grn`

A Goods Receipt Note records material received against a purchase order and updates inventory.

```text
Purchase Order
  ↓
Material Received
  ↓
GRN Created
  ↓
Stock Updated
```

### WIP — `/dashboard/wip`

Tracks material and work currently in progress.

---

## 10. Min-Max Alerts

### Min-Max Alert screen — `/dashboard/min-max-alert`

This screen identifies items whose stock is below their minimum level or otherwise requires attention.

The top filter bar can filter by:

- Alert type
- Item type
- Category
- Store location
- Preferred fulfillment method

The user reviews the filtered items and creates a WO, JO, or PO when replenishment is required.

```text
Inventory balance
  ↓
Compare with minimum level
  ↓
Create alert
  ↓
Filter alerts
  ↓
Create WO / JO / PO
```

---

## 11. Work Orders

### Work Orders — `/dashboard/work-orders`

Shows work orders and their statuses.

### Create Work Order — `/dashboard/work-orders/create`

A work order is created when an item should be manufactured internally. The form captures the product or component, quantity, source, and manufacturing details.

### Routing operations

Routes include:

- `/dashboard/work-orders/[id]/routing-operations/create`
- `/dashboard/work-order-operations`
- `/dashboard/operation-execution`

A work order is divided into routing operations. Each operation can be assigned to a work center and executed separately.

```text
Work Order
  ↓
Routing
  ↓
Operations
  ↓
Work Center Assignment
  ↓
Operation Execution
  ↓
Work Order Completion
```

---

## 12. Purchase Orders

### Purchase Order list — `/dashboard/purchase-order`

Shows purchase orders and their statuses.

### Create Purchase Order — `/dashboard/purchase-order/create`

Used when material must be purchased. The user selects a supplier, adds items, enters quantities and prices, and submits the order.

```text
Shortage / Alert
  ↓
Purchase Order
  ↓
Supplier
  ↓
Items and quantity
  ↓
Approval / submission
  ↓
Goods receipt
  ↓
Inventory update
```

---

## 13. Job Orders

### Job Order list — `/dashboard/job-order`

Shows subcontracting or external processing orders.

### Create Job Order — `/dashboard/job-order/create`

Used when work is sent to a vendor or subcontractor.

Related screens include:

- `/dashboard/jo-material-issue`
- `/dashboard/jo-vendor-returns`

```text
Shortage / Subcontracting Need
  ↓
Job Order
  ↓
Vendor
  ↓
Material Issue
  ↓
Vendor Processing
  ↓
Vendor Return
  ↓
Inventory / production update
```

---

## 14. Production

Important production screens include:

- `/dashboard/production/work-orders`
- `/dashboard/production/execute-operation`
- `/dashboard/production/capacity-planning`
- `/dashboard/production/inventory`
- `/dashboard/production/routing-master`

Production users:

1. Open released work orders.
2. Review routing operations.
3. Issue required material.
4. Start and execute operations.
5. Record results.
6. Complete operations.
7. Send completed work to Quality or Assembly.

```text
Released Work Order
  ↓
Start Operation
  ↓
Issue Material
  ↓
Record Production
  ↓
Complete Operation
  ↓
Next Operation or Quality
```

---

## 15. Routing and Capacity

### Routing Master — `/dashboard/routing-master`

Defines the sequence of operations required to manufacture a product.

Routing can include:

- Operation sequence
- Work center
- Processing time
- Required resources
- Instructions

### Capacity Planning — `/dashboard/capacity` and `/dashboard/production/capacity-planning`

Compares planned work against available work-center capacity.

```text
Work orders
  ↓
Required operations
  ↓
Work center load
  ↓
Available capacity
  ↓
Schedule, reschedule, or reassign
```

### Work Centers

Work-center screens define the machines, teams, or resources that perform operations.

---

## 16. Quality

Quality-related screens include:

- `/dashboard/quality`
- `/dashboard/quality-inspection`
- `/dashboard/testing-qc`
- `/dashboard/testing-qc/[id]`

The quality user:

1. Opens an inspection.
2. Reviews inspection requirements.
3. Records test results.
4. Marks the inspection passed or failed.
5. Creates a non-conformance if required.
6. Records corrective and preventive actions.
7. Re-inspects failed material or production.

```text
Inspection Created
  ↓
Inspection Performed
  ↓
Pass? ── Yes → Release to next stage
  │
  No
  ↓
Non-Conformance
  ↓
Corrective Action
  ↓
Re-inspection
```

---

## 17. Assembly

Assembly screens include:

- `/dashboard/assembly`
- `/dashboard/assembly/assembly-orders`
- `/dashboard/assembly/assembly-progress`
- `/dashboard/assembly/material-issue`
- `/dashboard/assembly/assembly-completion`
- `/dashboard/assembly/control-tower`

Assembly flow:

```text
Production ready
  ↓
Assembly order
  ↓
Material issue
  ↓
Assembly progress
  ↓
Assembly checks
  ↓
Assembly completion
  ↓
Dispatch readiness
```

The control tower provides a summary of assembly status and exceptions.

---

## 18. Customer Complaints

### Customer Complaints — `/dashboard/customer-complaints`

This screen has four main areas.

### Complaint Register

Used to create and review complaint records. A complaint normally includes the customer, order, product, issue, severity, responsible department, and status.

### Selected Complaint Detail

Shows the details of the selected complaint from the live complaint record.

### Investigation + Action

Tracks investigation fields such as:

- Root cause category
- Initial findings
- Containment action
- Corrective action
- Preventive action
- Target closure date

Users can mark supported investigation items as Done or Pending. The change is saved against the selected complaint.

### Customer Communication

Tracks communication milestones:

- Acknowledgement sent
- Investigation started
- Interim update sent
- Resolution sent
- Customer closure confirmed

### Complaint Risk Alerts

Highlights open complaints with major or critical severity so they can be acted on quickly.

```text
Complaint Registered
  ↓
Complaint Reviewed
  ↓
Investigation
  ↓
Corrective / Preventive Action
  ↓
Customer Updates
  ↓
Resolution
  ↓
Customer Closure
```

---

## 19. Dispatch

### Dispatch — `/dashboard/dispatch`

Dispatch is performed after production, quality, and assembly are complete.

The user checks:

- Accessories
- Required documents
- Serial numbers
- Dispatch readiness
- Final completion details

```text
Assembly Complete
  ↓
Dispatch Preparation
  ↓
Accessories Check
  ↓
Documents Check
  ↓
Serial Number Check
  ↓
Dispatch Complete
```

---

## 20. Documents

### Documents — `/dashboard/documents`

The document module provides controlled access to records related to orders, quality, design, suppliers, materials, and operations.

Typical document groups include:

- Customer feedback
- Customer inputs
- Inquiries
- Design inputs and outputs
- Design reviews
- Design verification and validation
- Inspection records
- Corrective actions
- Non-conformance records
- Supplier records
- Material movement
- Stock records
- Work instructions
- Test equipment
- Welding records

Documents can be uploaded, reviewed, linked to business records, and tracked through their history.

---

## 21. What Happens to Data

The standard data flow is:

```text
User enters or changes data
  ↓
React screen validates the input
  ↓
Next.js API route receives the request
  ↓
Session and permissions are checked
  ↓
Supabase database is read or updated
  ↓
API returns the result
  ↓
The screen refreshes its local data
  ↓
The user sees the updated status or record
```

Examples:

### Creating an order

```text
Order form
  → POST /api/orders
  → Orders table
  → Order list and dashboard progress
```

### Updating a complaint checklist

```text
Complaint checklist
  → PATCH /api/complaints/[id]
  → Complaint record
  → Updated Done/Pending status
```

### Assigning screen access

```text
Admin settings
  → /api/admin/screen-access
  → User screen-access records
  → Sidebar permissions after login
```

### Receiving purchased material

```text
Purchase order
  → Goods Receipt Note
  → Inventory transaction
  → Updated stock balance
```

---

## 22. Main Data Areas

The application groups data into these areas:

| Data area | Main purpose |
|---|---|
| Users and profiles | Login, role, department, identity |
| Screen access | Page-level permissions |
| Departments | Organisational ownership |
| Orders | Customer demand and order progress |
| Tasks | Assigned work and checklist activity |
| BOM | Product structure and component requirements |
| Inventory | Items, locations, stock, and levels |
| Work orders | Internal manufacturing work |
| Purchase orders | Purchased material |
| Job orders | Subcontracted work |
| Routing | Manufacturing operation sequence |
| Capacity | Work-center workload and availability |
| Production | Operation execution and results |
| Quality | Inspections and corrective actions |
| Assembly | Final product assembly |
| Complaints | Customer issues and resolution |
| Dispatch | Shipment readiness and completion |
| Documents | Controlled business records |

---

## 23. Client Presentation Summary

Vithram OS gives the client one connected view of manufacturing operations:

1. The customer order is captured once.
2. Each department completes its part of the review.
3. Planning converts the order into material and production requirements.
4. BOM Explosion identifies what must be made, bought, or subcontracted.
5. Work Orders, Purchase Orders, and Job Orders handle shortages.
6. Capacity and routing organize production.
7. Quality confirms that the result is acceptable.
8. Assembly and dispatch complete the customer delivery.
9. Complaints and corrective actions provide a controlled after-sales process.
10. Permissions ensure every user sees only the work relevant to them.

The key benefit is traceability: the system connects the order, approvals, materials, production, quality, assembly, dispatch, documents, tasks, and customer feedback in one workflow.

---

## 24. Technical Appendix

The application uses a Next.js frontend and API layer with Supabase authentication and database services.

The common technical pattern is:

```text
Screen component
  ↓
SWR or fetch request
  ↓
Next.js API route
  ↓
Supabase server client
  ↓
Authenticated database query
  ↓
JSON response
  ↓
Updated screen state
```

Important API families include:

```text
/api/orders
/api/tasks
/api/inventory
/api/work-orders
/api/purchase-orders
/api/job-orders
/api/assembly
/api/quality
/api/complaints
/api/dispatch
/api/documents
/api/admin
```

This document is written for product owners, business stakeholders, and client presentations. It explains what each major screen does, how users move through the system, and how information moves from one process to the next.
