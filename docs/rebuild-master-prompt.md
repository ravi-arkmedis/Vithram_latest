# Vithram OS — Master Rebuild Prompt

Use this document as the primary prompt when rebuilding the application from scratch. Build the product in phases, preserving the workflows, permissions, relationships, and data movement described below.

---

## 1. Product Context

Build a production-management application for a manufacturing company. The application must connect customer orders, planning, inventory, procurement, production, quality, assembly, dispatch, and customer complaints in one traceable system.

The system must be simple for daily users, clear for managers, and auditable for the business. Every important record must show its owner, status, next action, related documents, and history.

Use a responsive web application with:

- Role-based authentication
- Permission-aware navigation
- Department-level access
- Server-side validation
- Persistent database storage
- Audit history
- Search, filtering, and reporting
- Clear status transitions
- Linked records across the full lifecycle

Do not use mock persistence or localStorage for production data.

---

## 2. Three Core Business Flows

### Flow 1 — Customer Order to Dispatch

```text
Customer order
  → Sales review
  → Finance review
  → Engineering review
  → Planning
  → BOM and routing review
  → Material availability check
  → Make / Buy / Subcontract decision
  → Work Order / Purchase Order / Job Order
  → Capacity planning
  → Production
  → Quality inspection
  → Assembly, if required
  → Dispatch
  → Order closure
```

### Flow 2 — Min-Max Inventory Replenishment

```text
Inventory balance changes
  → Compare balance with minimum and maximum levels
  → Generate alert
  → User filters and reviews alert
  → Make / Buy / Subcontract decision
  → Create WO / PO / JO
  → Produce, purchase, or subcontract material
  → Receive or complete material
  → Update inventory
  → Resolve alert
```

This flow can start without a customer order.

### Flow 3 — Customer Complaint to Closure

```text
Complaint received
  → Register complaint
  → Assess severity and risk
  → Assign owner
  → Acknowledge customer
  → Investigate
  → Identify root cause
  → Create corrective and preventive actions
  → Complete assigned actions
  → Verify effectiveness
  → Communicate resolution
  → Confirm customer closure
  → Close complaint
```

Complaints must link to the affected customer, order, product, serial number, work order, inspection, dispatch, supplier, or non-conformance record when available.

---

## 3. User Roles

Implement configurable roles, with these initial role concepts:

- Owner / Administrator
- Sales
- Finance
- Engineering
- Planning
- Inventory / Stores
- Procurement
- Production
- Quality
- Assembly
- Dispatch
- Customer Service
- Management / Viewer

Each user has:

- Name
- Email
- Role
- Department
- Active/inactive status
- Assigned screens
- Assigned departments
- Activity history

Owners and administrators can manage users and permissions. Non-owner users see only permitted screens and departments.

---

## 4. Navigation Structure

Create a permission-aware sidebar with these groups:

### Main

- Dashboard
- My Tasks
- All Tasks

### Order Management

- Orders
- New Order
- Order Details
- Order Approvals

### Planning and Engineering

- Engineering
- Planning
- BOM Explosion
- Routing Master
- Capacity Planning

### Inventory and Procurement

- Inventory Master
- Inventory Dashboard
- Stores
- Min-Max Alerts
- Purchase Orders
- Job Orders
- Goods Receipt Notes
- WIP

### Production

- Work Orders
- Work Order Operations
- Operation Execution
- Production Dashboard

### Quality

- Quality Dashboard
- Inspections
- Testing and QC
- Non-Conformance
- Corrective Actions

### Assembly and Dispatch

- Assembly Orders
- Material Issue
- Assembly Progress
- Assembly Completion
- Dispatch

### Customer Service

- Customer Complaints
- Complaint Details
- Customer Communication

### Administration

- Users
- Departments
- Roles
- Screen Access
- Checklist Configuration
- Products
- Operations
- Work Centers
- Documents

The sidebar must show a loading state while user role and screen assignments are loading. Do not briefly render unrestricted links before permissions resolve.

---

## 5. Screen-by-Screen Requirements

### 5.1 Login

Purpose: authenticate a user.

Required behavior:

- Email and password fields
- Validation messages
- Loading state
- Authentication error state
- Redirect to dashboard after success
- Refresh user profile and permissions after sign-in

### 5.2 Dashboard

Purpose: give each user a clear operational starting point.

Show:

- Open tasks
- Orders requiring action
- Inventory alerts
- Production status
- Quality holds
- Open complaints
- Approvals pending
- Recent activity

Widgets must respect the user's permissions.

### 5.3 My Tasks

Purpose: show tasks assigned to the current user.

Users can:

- View task details
- Start a task
- Mark a task complete
- Add comments
- Upload documents
- View history

Task statuses:

```text
Pending → In Progress → Completed
```

### 5.4 Orders

Purpose: create and track customer orders.

Order fields:

- Order number
- Customer
- Order date
- Required delivery date
- Product
- Quantity
- Customer requirements
- Priority
- Status
- Assigned department
- Attachments

Actions:

- Create order
- Edit draft order
- Submit order
- Search and filter
- Open order detail
- View approvals
- View linked BOM, work orders, POs, JOs, inspections, and dispatch

### 5.5 Order Approval Screens

Create separate review experiences for Sales, Finance, Engineering, and Planning.

Each review screen must show:

- Order summary
- Relevant checklist
- Supporting documents
- Comments
- Approval or return action
- Reviewer and timestamp

Approval statuses:

```text
Pending → Approved
Pending → Returned
Approved → Reopened, if authorized
```

### 5.6 Departments

Purpose: provide department-specific work views.

Each department page shows:

- Department orders
- Department tasks
- Pending approvals
- Workload
- Recent activity
- Department KPIs

Individual department access must be assignable by an administrator.

### 5.7 BOM Explosion

Purpose: calculate material requirements and shortages for an order.

Flow:

1. Select an order.
2. Load the product BOM.
3. Expand multi-level components.
4. Calculate required quantity.
5. Compare required quantity with available inventory.
6. Show shortages.
7. Recommend Make, Buy, or Subcontract.
8. Provide buttons to create a WO, PO, or JO.

The create buttons must navigate to the correct create screen and pass:

- Source order
- Component code
- Component name
- Required quantity
- Shortage quantity
- Unit of measure
- Preferred method

### 5.8 Inventory Master

Purpose: maintain inventory item definitions.

Fields:

- Item code
- Item name
- Description
- Item type
- Category
- Unit of measure
- Store location
- Minimum level
- Maximum level
- Reorder quantity
- Lead time
- Preferred fulfillment method
- Active status

### 5.9 Min-Max Alerts

Purpose: prevent stockouts and protect production continuity.

Show:

- Item
- Current quantity
- Minimum level
- Maximum level
- Shortage quantity
- Location
- Alert type
- Preferred method
- Alert status

Filters:

- Alert type
- Item type
- Category
- Location
- Preferred method
- Status
- Search

Actions:

- Create Work Order
- Create Purchase Order
- Create Job Order
- Open item details
- Mark alert resolved when replenishment is complete

### 5.10 Purchase Orders

Purpose: buy material from suppliers.

Flow:

```text
Create PO
  → Select supplier
  → Add items
  → Enter quantities and prices
  → Submit for approval
  → Approve
  → Receive goods
  → Create GRN
  → Update inventory
  → Close PO
```

### 5.11 Job Orders

Purpose: send work or material to subcontractors.

Flow:

```text
Create JO
  → Select vendor
  → Define material and quantity
  → Issue material
  → Track vendor work
  → Record vendor return
  → Inspect result
  → Close JO
```

### 5.12 Work Orders

Purpose: manufacture items internally.

Flow:

```text
Create WO
  → Select product/component
  → Enter quantity
  → Assign routing
  → Plan operations
  → Release WO
  → Execute operations
  → Record output and scrap
  → Complete WO
```

### 5.13 Routing and Capacity

Routing defines operation sequence, work centers, setup time, run time, and required resources.

Capacity screens must show:

- Work center
- Available capacity
- Planned load
- Overload
- Scheduled operations
- Delayed operations

Users can reschedule or reassign operations when capacity is insufficient.

### 5.14 Production Execution

Purpose: record actual manufacturing work.

For each operation, capture:

- Operator
- Start time
- End time
- Quantity completed
- Quantity rejected
- Downtime
- Reason codes
- Material consumption
- Notes

### 5.15 Quality Inspection

Purpose: verify incoming, in-process, and finished work.

Flow:

```text
Inspection created
  → Test performed
  → Results recorded
  → Pass or Fail
```

If failed:

```text
Failed inspection
  → Non-conformance
  → Root cause
  → Corrective action
  → Verification
  → Re-inspection
```

### 5.16 Assembly

Purpose: complete final assembly after production and quality release.

Flow:

```text
Assembly order
  → Material issue
  → Assembly progress
  → Checklist
  → Completion
  → Final quality confirmation
```

### 5.17 Dispatch

Purpose: prepare and dispatch completed customer orders.

Checklist:

- Product completed
- Quality released
- Accessories available
- Documents complete
- Serial numbers captured
- Customer and delivery information confirmed
- Dispatch approved

Dispatch statuses:

```text
Pending → Ready → Dispatched → Closed
```

### 5.18 Customer Complaints

Purpose: manage customer issues and drive corrective action.

Complaint fields:

- Complaint number
- Customer
- Order
- Product
- Serial number
- Complaint date
- Description
- Severity
- Risk level
- Owner
- Department
- Status
- Target closure date

Sections:

1. Complaint Register
2. Selected Complaint Details
3. Investigation and Action
4. Customer Communication Timeline
5. Complaint Risk Alerts

Investigation checklist:

- Root cause category
- Initial findings
- Containment action
- Corrective action
- Preventive action
- Effectiveness verification

Communication milestones:

- Acknowledgement sent
- Investigation started
- Interim update sent
- Resolution sent
- Customer closure confirmed

Complaint statuses:

```text
Registered → Acknowledged → Investigating → Action in Progress → Resolved → Closed
```

### 5.19 Documents

Documents must be attachable to orders, tasks, work orders, complaints, inspections, suppliers, and dispatch records.

Support:

- Upload
- Download
- Version history
- Approval
- Owner
- Document type
- Related record
- Audit history

### 5.20 Administration

Administrators manage:

- Users
- Roles
- Departments
- Screen access
- Department access
- Products
- Operations
- Work centers
- Checklists
- Lookup values

---

## 6. Core Data Model

Create these main entities:

```text
users
profiles
roles
permissions
user_screen_access
user_department_access
departments
customers
products
product_boms
bom_components
orders
order_items
order_approvals
checklists
checklist_items
tasks
task_comments
task_activity
documents
inventory_items
inventory_balances
inventory_transactions
min_max_alerts
suppliers
purchase_orders
purchase_order_items
goods_receipts
job_orders
job_order_materials
work_orders
work_order_operations
operation_executions
work_centers
routing_headers
routing_operations
quality_plans
inspections
inspection_results
non_conformances
corrective_actions
assembly_orders
assembly_material_issues
assembly_progress
assembly_completions
dispatch_orders
dispatch_items
serial_numbers
customer_complaints
complaint_actions
complaint_communications
audit_logs
```

Every business table should include:

- `id`
- `created_at`
- `updated_at`
- `created_by`
- `updated_by`, where applicable
- `status`, where applicable
- A reference to its parent transaction when applicable

Use foreign keys and immutable audit records for important status changes.

---

## 7. Data Relationships

```text
Customer
  → Orders
  → Complaints

Order
  → Order Items
  → Approvals
  → BOM
  → Work Orders
  → Purchase Orders
  → Job Orders
  → Inspections
  → Assembly
  → Dispatch

Product
  → BOM
  → Routing
  → Inventory Items

Inventory Item
  → Balances
  → Transactions
  → Min-Max Alerts
  → WO / PO / JO

Work Order
  → Operations
  → Execution Records
  → Quality Inspections
  → Assembly

Complaint
  → Order
  → Product
  → Serial Number
  → Inspection
  → Non-Conformance
  → Corrective Actions
  → Communications
```

---

## 8. API and Data Flow

Use this pattern for every feature:

```text
Screen interaction
  → Client validation
  → Next.js API route or server action
  → Session validation
  → Permission check
  → Input schema validation
  → Parameterized database query
  → Audit event
  → JSON response
  → UI state/cache update
```

Recommended API families:

```text
/api/auth
/api/users
/api/departments
/api/screen-access
/api/orders
/api/tasks
/api/inventory
/api/min-max-alerts
/api/purchase-orders
/api/job-orders
/api/work-orders
/api/production
/api/routing
/api/capacity
/api/quality
/api/non-conformances
/api/corrective-actions
/api/assembly
/api/dispatch
/api/complaints
/api/documents
/api/reports
```

Do not allow clients to update arbitrary columns. Each endpoint must whitelist allowed fields and validate relationships server-side.

---

## 9. Recommended Build Phases

### Phase 1 — Discovery and foundation

- Confirm workflows with client.
- Confirm roles and departments.
- Confirm status definitions.
- Define identifiers and numbering rules.
- Create design system and navigation.
- Set up authentication and database.

### Phase 2 — Users, roles, and permissions

- User management
- Roles
- Screen access
- Department access
- Audit logging
- Permission-aware sidebar

### Phase 3 — Customers, products, and master data

- Customers
- Products
- BOMs
- Routing
- Work centers
- Suppliers
- Inventory item master

### Phase 4 — Flow 1: Customer order to planning

- Order creation
- Order list and detail
- Sales review
- Finance review
- Engineering review
- Planning review
- Checklists and approvals

### Phase 5 — Flow 1: Material planning and fulfillment

- BOM explosion
- Stock availability
- Make/Buy/Subcontract decision
- Work order creation
- Purchase order creation
- Job order creation

### Phase 6 — Flow 2: Min-max replenishment

- Inventory balances
- Transactions
- Minimum and maximum levels
- Alert engine
- Filters
- WO/PO/JO creation from alerts
- Alert resolution

### Phase 7 — Flow 1: Production and quality

- Routing operations
- Capacity planning
- Operation execution
- Quality inspections
- Non-conformance
- Corrective actions

### Phase 8 — Flow 1: Assembly and dispatch

- Assembly orders
- Material issue
- Progress tracking
- Assembly completion
- Dispatch checklist
- Serial and document verification

### Phase 9 — Flow 3: Customer complaints

- Complaint register
- Risk assessment
- Investigation
- Root cause
- Corrective/preventive actions
- Communication timeline
- Effectiveness verification
- Closure

### Phase 10 — Reporting, hardening, and rollout

- Dashboards
- KPIs
- Reports
- Notifications
- Audit review
- Security testing
- Performance testing
- User acceptance testing
- Training
- Pilot rollout
- Production rollout

---

## 10. User Story Format

Write every feature using this format:

```text
As a [role],
I want to [action],
so that [business value].
```

Example:

```text
As a planner,
I want to explode an order BOM and see material shortages,
so that I can decide whether to make, buy, or subcontract each shortage.
```

Acceptance criteria:

- The user can select an approved order.
- The complete multi-level BOM is displayed.
- Required and available quantities are calculated.
- Shortages are clearly identified.
- The recommended fulfillment method is shown.
- The user can create a WO, PO, or JO.
- The new record links back to the source order.
- The action is recorded in the audit history.

---

## 11. Non-Functional Requirements

### Security

- Enforce authentication on protected routes.
- Enforce authorization in API routes, not only in the UI.
- Use row-level security where supported.
- Validate all input server-side.
- Use parameterized database queries.
- Protect file access.
- Record important changes in audit logs.

### Usability

- Use plain language.
- Show current status and next action on every detail page.
- Keep primary actions visible.
- Use consistent filters, tables, forms, and status badges.
- Preserve user input after recoverable errors.
- Make mobile and desktop layouts usable.

### Reliability

- Prevent duplicate submissions.
- Use transaction-safe updates for inventory and status changes.
- Make integrations retry-safe.
- Show clear errors without exposing secrets.

### Performance

- Paginate large tables.
- Use server-side filtering for large datasets.
- Cache read-heavy reference data.
- Avoid loading every module on the first page.
- Monitor slow queries and API response times.

---

## 12. Testing Plan

### Unit tests

- Quantity calculations
- BOM explosion
- Min-max calculations
- Status transitions
- Permission checks
- Validation rules

### Integration tests

- Order to work order
- Order to purchase order
- Order to job order
- Inventory receipt and issue
- Quality failure and corrective action
- Complaint closure
- Screen access assignment

### End-to-end tests

1. Create customer order and complete approvals.
2. Explode BOM and create a Work Order.
3. Detect an inventory shortage and create a Purchase Order.
4. Create and complete a Job Order.
5. Execute production and complete inspection.
6. Complete assembly and dispatch.
7. Register a customer complaint and close it.
8. Log in as a restricted user and verify navigation.

---

## 13. Client Demonstration Story

Present the application in this order:

1. Log in as a user.
2. Show the role-aware dashboard.
3. Create or open a customer order.
4. Demonstrate department approvals.
5. Open BOM Explosion.
6. Show available stock and shortage calculation.
7. Demonstrate Make, Buy, and Subcontract options.
8. Show Min-Max Alerts as an independent inventory flow.
9. Create a work order or purchase order.
10. Show capacity and production execution.
11. Complete quality inspection.
12. Complete assembly and dispatch.
13. Register a customer complaint.
14. Show investigation, corrective action, communication, and closure.
15. Show audit trail and management dashboard.

The central message is:

```text
The system connects customer demand, material planning, manufacturing,
quality, dispatch, inventory control, and customer feedback in one traceable flow.
```

---

## 14. Definition of Done

The rebuild is complete when:

- All three business flows are usable from start to finish.
- Every screen has a defined purpose and owner.
- Every important action persists to the database.
- Users see only authorized screens and departments.
- Orders can be traced through dispatch.
- Inventory can be replenished through min-max alerts.
- Complaints can be investigated and closed.
- Work Orders, Purchase Orders, and Job Orders are linked to their source.
- Quality failures create corrective-action workflows.
- Documents and audit history are available.
- Business users can complete UAT without developer assistance.
- The client can understand each flow without reading technical code.

---

## Final Instruction to the Rebuild Team

Build this application as a connected manufacturing operating system, not as a collection of unrelated CRUD screens. Start with the three business flows, define the records and statuses that move through them, then build screens around those workflows. Every screen must answer four questions clearly:

1. What is this screen for?
2. Who uses it?
3. What can the user do here?
4. Where does the data go next?

Preserve traceability from customer order to dispatch, from inventory alert to replenishment, and from customer complaint to verified closure.
