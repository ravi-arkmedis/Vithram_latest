# Vithram OS — Greenfield Implementation Plan

## 1. Purpose

This document defines the recommended plan for rebuilding Vithram OS from the ground up as a production-ready manufacturing operations platform. It converts the existing application knowledge into a phased implementation plan for product, design, engineering, testing, training, and rollout.

The objective is not to copy the current application screen by screen. The objective is to preserve the business capabilities while improving the product structure, data model, navigation, permissions, usability, traceability, and maintainability.

---

## 2. Product Vision

Vithram OS should provide one connected operating system for a manufacturing business:

```text
Customer order
  → Commercial and technical approvals
  → Planning
  → Material availability
  → Procurement or production
  → Capacity scheduling
  → Manufacturing
  → Quality
  → Assembly
  → Dispatch
  → Customer closure
```

Every transaction should have:

- A clear owner
- A current status
- A next action
- A responsible department
- A complete audit trail

## 3. The Three Core Business Flows

The redesigned application is organised around three connected flows. The first is the customer order execution flow, the second is independent inventory replenishment, and the third is the customer feedback and improvement flow.

| Flow | Starting point | Ending point | Primary owners |
|---|---|---|---|
| **1. Customer order to dispatch** | Customer order creation | Dispatch and order closure | Sales, planning, production, quality, assembly, dispatch |
| **2. Min-max replenishment** | Stock falls below configured level | Stock restored and alert resolved | Inventory, procurement, planning, stores |
| **3. Customer complaint to closure** | Complaint received | Customer resolution and closure | Customer service, quality, production, management |

### Flow 1 — Customer Order to Dispatch

This is the main manufacturing flow. It starts when a customer order is created and ends when the finished product is dispatched.

```text
Customer order created
  → Sales review
  → Finance review
  → Engineering review
  → Planning approval
  → BOM and routing review
  → Material availability check
  → Make / Buy / Subcontract decision
  → Work order, purchase order, or job order
  → Capacity planning
  → Production execution
  → Quality inspection
  → Assembly, where required
  → Dispatch readiness
  → Dispatch
  → Order closed
```

The three fulfillment types inside this flow are:

| Fulfillment type | When it is used | Main records created |
|---|---|---|
| **Make** | The component or product is manufactured internally | Work Order, Routing Operations, Production Records |
| **Buy** | The required material or component is purchased from a supplier | Purchase Order, Goods Receipt, Stock Transactions |
| **Subcontract** | The component or process is sent to an external vendor | Job Order, Vendor Material Issue, Vendor Return |

### Flow 2 — Min-Max Inventory Replenishment

This is the stock protection flow. It can begin independently of a customer order when inventory reaches or falls below its minimum level.

```text
Inventory balance changes
  → System compares balance with minimum and maximum levels
  → Min-Max alert is generated
  → Inventory or procurement user reviews the alert
  → User filters by alert type, item type, category, location, or method
  → Replenishment decision: Make / Buy / Subcontract
  → WO, PO, or JO is created
  → Material is produced, purchased, or subcontracted
  → Receipt or completion updates inventory
  → Alert is resolved
```

This flow ensures that important materials are replenished before they block production. It is not dependent on a customer order, although a customer order may also create a shortage alert.

### Flow 3 — Customer Complaint to Corrective Action and Closure

This is the customer feedback and continuous-improvement flow. It can begin after delivery or at any point when a customer reports a problem.

```text
Customer complaint received
  → Complaint registered
  → Severity and risk assessed
  → Responsible owner assigned
  → Customer acknowledgement recorded
  → Investigation started
  → Order, product, batch, serial, and quality history reviewed
  → Root cause identified
  → Corrective and preventive actions created
  → Action owners complete assigned work
  → Effectiveness verified
  → Customer resolution communicated
  → Customer closure confirmed
  → Complaint closed
```

A complaint may link back to:

- The original customer order
- Product and BOM information
- Work order and operation history
- Inspection and test results
- Serial number and dispatch record
- Supplier or subcontractor records
- Existing non-conformance and corrective actions

### Relationship between the three flows

```text
Customer Order Flow ───────┐
                           ├─→ Shared inventory, quality, documents, tasks, and audit history
Min-Max Flow ──────────────┤
                           └─→ Management dashboards and reporting
Customer Complaint Flow ──┘
```

---

## 3. Recommended Product Principles

1. **One source of truth** — each business record is created once and reused everywhere.
2. **Workflow first** — users see what needs action, not only raw records.
3. **Role-based simplicity** — users see the work relevant to their job.
4. **Traceability by default** — changes, approvals, documents, and actions are recorded.
5. **Exception visibility** — shortages, delays, quality failures, and risks are surfaced early.
6. **Progressive detail** — summary first, detail on demand.
7. **No duplicate entry** — data flows automatically between related modules.
8. **Mobile-ready execution** — production and warehouse actions should work on smaller screens.
9. **Configurable without code** — departments, statuses, checklists, and approval rules should be configurable.
10. **Safe migration** — existing business data must be preserved and reconciled.

---

## 4. Scope

### In scope

- Authentication and user management
- Roles, departments, and permissions
- Customer and product master data
- Customer orders and order approvals
- Engineering and planning review
- BOM and routing management
- Inventory and warehouse transactions
- Min/max alerts
- Work orders
- Purchase orders
- Job/subcontract orders
- Capacity planning
- Production execution
- Quality inspections and non-conformance
- Assembly execution
- Dispatch
- Customer complaints
- Tasks, documents, notifications, audit logs, and reports

### Out of scope for the first release

- Payroll and HR
- Full accounting ledger
- CRM campaign management
- Transport fleet management
- Advanced demand forecasting
- External customer self-service portal
- Native mobile applications

These can be added after the core operating workflow is stable.

---

## 5. Personas

| Persona | Main responsibility | Primary workspace |
|---|---|---|
| Administrator | Configure users, roles, departments, and system rules | Administration |
| Sales user | Create and monitor customer orders | Orders |
| Finance user | Validate commercial and payment requirements | Approvals |
| Engineering user | Validate technical requirements, BOMs, and designs | Engineering |
| Planner | Plan materials, routing, capacity, and work orders | Planning |
| Storekeeper | Receive, issue, transfer, and adjust stock | Inventory |
| Procurement user | Create and manage purchase orders | Procurement |
| Subcontract coordinator | Manage job orders and vendor material | Job orders |
| Production supervisor | Release and monitor production | Production |
| Operator | Execute assigned operations | My work |
| Quality user | Inspect, record failures, and manage corrective actions | Quality |
| Assembly user | Issue materials and complete assembly | Assembly |
| Dispatch user | Complete dispatch checks and release finished goods | Dispatch |
| Management | Monitor risks, delays, capacity, and KPIs | Control tower |

---

## 6. Target Navigation

```text
Home
My Work
Orders
Planning
  ├── BOM Explorer
  ├── Routings
  └── Capacity
Materials
  ├── Inventory
  ├── Min/Max Alerts
  ├── Purchase Orders
  ├── Job Orders
  ├── Goods Receipts
  └── Material Issues
Manufacturing
  ├── Work Orders
  ├── Production Execution
  └── Assembly
Quality
  ├── Inspections
  ├── Non-Conformance
  └── Corrective Actions
Dispatch
Customer Complaints
Reports
Documents
Administration
```

The navigation should be task-oriented and should not expose every internal database table as a separate menu item.

---

## 7. Target Architecture

```mermaid
flowchart TB
    USER[Users] --> WEB[Web Application]
    WEB --> AUTH[Authentication]
    WEB --> API[Application API]
    WEB --> WORKFLOW[Workflow and Notifications]
    API --> DOMAIN[Domain Services]
    DOMAIN --> DB[(PostgreSQL Database)]
    DOMAIN --> FILES[Document Storage]
    DOMAIN --> AUDIT[Audit Log]
    WORKFLOW --> QUEUE[Background Jobs]
    QUEUE --> EMAIL[Email / Notifications]
    API --> REPORTS[Reporting Read Models]
```

### Recommended technology direction

- Next.js App Router for the web application
- TypeScript for shared types
- PostgreSQL for transactional data
- Supabase Auth or Better Auth for authentication
- Row-level security or explicit user scoping for authorization
- Object storage for documents
- API route handlers or a domain service layer
- SWR or server-side data loading for UI data
- Background jobs for notifications, imports, and scheduled alerts
- Automated tests for domain rules and critical workflows

The technology may change, but the domain boundaries and data ownership should remain stable.

---

## 8. Core Domain Model

```mermaid
erDiagram
    CUSTOMER ||--o{ CUSTOMER_ORDER : places
    CUSTOMER_ORDER ||--o{ ORDER_LINE : contains
    PRODUCT ||--o{ ORDER_LINE : selected_for
    PRODUCT ||--o{ BOM : has
    BOM ||--o{ BOM_COMPONENT : contains
    INVENTORY_ITEM ||--o{ BOM_COMPONENT : used_as
    CUSTOMER_ORDER ||--o{ WORK_ORDER : creates
    WORK_ORDER ||--o{ WORK_ORDER_OPERATION : contains
    ROUTING ||--o{ ROUTING_OPERATION : defines
    WORK_ORDER_OPERATION }o--|| ROUTING_OPERATION : follows
    INVENTORY_ITEM ||--o{ STOCK_TRANSACTION : affects
    WORK_ORDER ||--o{ MATERIAL_ISSUE : consumes
    CUSTOMER_ORDER ||--o{ PURCHASE_ORDER : may_require
    CUSTOMER_ORDER ||--o{ JOB_ORDER : may_require
    WORK_ORDER ||--o{ QUALITY_INSPECTION : inspected_by
    QUALITY_INSPECTION ||--o{ NON_CONFORMANCE : may_create
    NON_CONFORMANCE ||--o{ CORRECTIVE_ACTION : resolved_by
    WORK_ORDER ||--o{ ASSEMBLY_ORDER : feeds
    ASSEMBLY_ORDER ||--o{ DISPATCH_ORDER : produces
    CUSTOMER ||--o{ CUSTOMER_COMPLAINT : raises
```

### Main entities

- User
- Role
- Department
- Permission
- Customer
- Supplier
- Product
- Inventory item
- BOM
- BOM component
- Routing
- Work center
- Customer order
- Order line
- Approval
- Task
- Work order
- Work order operation
- Purchase order
- Job order
- Stock transaction
- Material issue
- Goods receipt
- Quality inspection
- Non-conformance
- Corrective action
- Assembly order
- Dispatch order
- Customer complaint
- Document
- Notification
- Audit event

Every operational entity should include `id`, `status`, `created_at`, `updated_at`, `created_by`, `updated_by`, and an audit history where appropriate.

---

## 9. End-to-End Workflow

```mermaid
flowchart TD
    A[Customer Order] --> B[Sales Review]
    B --> C[Finance Review]
    C --> D[Engineering Review]
    D --> E[Planning]
    E --> F[BOM and Routing Check]
    F --> G[Material Availability]
    G -->|Available| H[Work Order]
    G -->|Shortage| I[Replenishment Decision]
    I --> J[Purchase Order]
    I --> K[Job Order]
    I --> H
    J --> L[Goods Receipt]
    K --> M[Vendor Processing]
    L --> N[Stock Available]
    M --> N
    N --> H
    H --> O[Capacity Scheduling]
    O --> P[Production Execution]
    P --> Q[Quality Inspection]
    Q -->|Pass| R[Assembly]
    Q -->|Fail| S[Non-Conformance]
    S --> T[Corrective Action]
    T --> Q
    R --> U[Dispatch]
    U --> V[Order Complete]
```

---

## 10. Phase Plan

### Phase 0 — Discovery and alignment

**Goal:** Agree on the business process before designing screens.

Activities:

- Interview each persona.
- Confirm terminology and status names.
- Map the current process and exceptions.
- Identify mandatory approvals.
- Confirm master data ownership.
- Collect sample orders, BOMs, routings, inventory, inspections, and complaints.
- Confirm reporting and compliance requirements.
- Define the first release scope.

Deliverables:

- Approved product vision
- Stakeholder map
- Glossary
- Current-state process map
- Future-state process map
- Prioritized requirements
- Data migration inventory
- Risk register

Exit criteria:

- Product owner and client agree on the target workflow.
- No critical process is ambiguous.
- MVP scope is signed off.

---

### Phase 1 — Foundation and architecture

**Goal:** Establish the technical and product foundation.

Build:

- Application shell
- Authentication
- User profiles
- Roles and permissions
- Departments
- Audit logging
- Error handling
- Design system
- Navigation framework
- API conventions
- Database migration strategy
- Environment and deployment setup

Deliverables:

- Architecture decision record
- Initial database schema
- Security model
- Design tokens and UI patterns
- CI/CD pipeline
- Development, test, and production environments

Exit criteria:

- A user can sign in securely.
- A user sees a role-appropriate shell.
- Protected routes and APIs reject unauthorized access.
- Audit events are captured.

---

### Phase 2 — Master data

**Goal:** Create trusted data used by every workflow.

Build:

- Customers
- Suppliers
- Products
- Inventory items
- Units of measure
- Categories
- Stores and locations
- Departments
- Work centers
- Employees and users
- Status and reason configuration

Important rules:

- Codes must be unique.
- Master records should not be deleted if transactions reference them.
- Inactive records cannot be selected for new transactions.
- Changes should be audited.

Exit criteria:

- All downstream workflows can select valid master records.
- Duplicate and incomplete records are rejected.
- Import templates are available.

---

### Phase 3 — Order intake and approvals

**Goal:** Digitize the customer order lifecycle.

Build screens:

- Order list
- New order
- Order detail
- Order timeline
- Sales review
- Finance review
- Engineering review
- Planning review
- Approval history

Build behavior:

- Create an order and lines.
- Assign owners and departments.
- Run required checklists.
- Approve, reject, return, or request clarification.
- Record reasons and comments.
- Prevent planning until required approvals are complete.

Exit criteria:

- A sample order can progress from draft to planning.
- Users can see who must act next.
- Approval history is complete.

---

### Phase 4 — BOM, routing, planning, and material demand

**Goal:** Convert an approved order into a feasible manufacturing plan.

Build:

- BOM master
- Multi-level BOM explorer
- BOM versioning
- Routing master
- Routing operations
- Work centers
- Demand calculation
- BOM explosion
- Shortage calculation
- Capacity preview
- Planning workbench

Exit criteria:

- A planner can select an order and calculate component demand.
- The system distinguishes available stock, allocated stock, incoming stock, and shortage.
- Each shortage can be routed to make, buy, or subcontract.

---

### Phase 5 — Flow 2: Inventory and min-max replenishment

**Goal:** Make materials visible and replenishment actionable, including the independent min-max flow.

This phase is the complete second business flow. It must not be treated only as a filter or reporting feature. It creates a replenishment loop from stock-level rules through WO, PO, or JO creation and back to an updated stock balance.

Build:

- Inventory master
- Stock balance
- Stock ledger
- Goods receipt
- Material issue
- Transfer
- Adjustment
- Min/max alerts
- Purchase orders
- Job orders
- Vendor material issue and return

Exit criteria:

- Every stock change creates a transaction.
- Inventory balance can be reconstructed from the ledger.
- A shortage can create a PO, JO, or WO.
- Receiving updates stock and related order status.

---

### Phase 6 — Work orders and production

**Goal:** Execute planned manufacturing work.

Build:

- Work order creation
- Work order release
- Operation sequence
- Operator assignment
- Material issue
- Operation start, pause, and complete
- Quantity reporting
- Scrap and rejection recording
- Production dashboard
- Supervisor control tower

Exit criteria:

- A planner can release a work order.
- An operator can execute an operation.
- The system tracks planned, in-progress, completed, rejected, and remaining quantities.
- Production status is visible to planning and management.

---

### Phase 7 — Quality and corrective action

**Goal:** Control quality at incoming, in-process, and final stages.

Build:

- Inspection plans
- Inspection execution
- Test results
- Pass/fail decisions
- Non-conformance
- Root cause
- Corrective action
- Preventive action
- Verification
- Quality dashboards

Exit criteria:

- Failed inspections block the appropriate downstream step.
- Corrective actions have owners and due dates.
- Re-inspection and closure are traceable.

---

### Phase 8 — Assembly and dispatch

**Goal:** Complete finished product delivery.

Build:

- Assembly order
- Assembly material issue
- Assembly progress
- Assembly checklist
- Assembly completion
- Serial number capture
- Accessory checklist
- Dispatch document checklist
- Dispatch completion

Exit criteria:

- Only released and quality-cleared work can enter assembly.
- Dispatch cannot complete while mandatory checks are open.
- Finished product traceability is complete.

---

### Phase 9 — Flow 3: Customer complaints, documents, reporting, and control tower

**Goal:** Deliver the complete customer complaint-to-closure flow and provide management visibility.

This phase is the complete third business flow. Complaints must have their own register, risk assessment, investigation, communication timeline, corrective/preventive actions, effectiveness verification, and closure. They must also link back to the order, product, serial, quality, production, dispatch, supplier, and non-conformance history where applicable.

Build:

- Customer complaint register
- Complaint investigation
- Customer communication timeline
- Complaint risk alerts
- Document management
- Management dashboards
- Lead-time reports
- Shortage reports
- Quality reports
- Capacity reports
- Audit reports

Exit criteria:

- Complaints link to customer, order, product, and corrective action.
- Management can see bottlenecks without opening every transaction.
- Reports agree with transactional data.

---

### Phase 10 — Migration, pilot, and rollout

**Goal:** Move from the old application to the redesigned application safely.

Activities:

- Clean and map legacy data.
- Load master data first.
- Reconcile record counts and totals.
- Pilot with one department or product family.
- Run old and new systems in parallel where necessary.
- Collect user feedback.
- Fix critical workflow gaps.
- Train users by persona.
- Execute go-live checklist.
- Monitor adoption and defects.

Exit criteria:

- Business owner signs off migrated data.
- Pilot users complete core workflows.
- Support and rollback plans are ready.

---

## 11. Screen-by-Screen Product Blueprint

### Home / Dashboard

Purpose: Show the user's work and business risks.

Users: All users, with role-specific content.

Should show:

- Tasks requiring action
- Orders waiting for the user's department
- Open shortages
- Delayed work orders
- Quality holds
- Complaint alerts
- Capacity risks
- Recent activity

Next data movement:

```text
Dashboard → task, order, shortage, quality, complaint, or capacity detail
```

### My Work

Purpose: Give each user one prioritized work queue.

Actions:

- Open task
- Update status
- Add comment
- Attach document
- Complete task
- Escalate or reassign where permitted

### Orders

Purpose: Manage customer demand from entry to completion.

Actions:

- Create order
- Add customer and product lines
- Submit for review
- Track approval stages
- Open related documents and tasks
- View fulfillment progress

### Order Detail

Purpose: Provide one complete view of an order.

Sections:

- Order summary
- Customer and delivery information
- Lines and quantities
- Approval timeline
- Material status
- Work order status
- Quality status
- Assembly and dispatch status
- Documents
- Activity history

### Sales Review

Purpose: Confirm commercial and customer requirements.

Output: Sales approval, rejection, or clarification request.

### Finance Review

Purpose: Validate payment, credit, pricing, and commercial conditions.

Output: Finance approval, rejection, or hold.

### Engineering Review

Purpose: Confirm product, technical, drawing, and design requirements.

Output: Engineering approval and design inputs.

### Planning Workbench

Purpose: Turn approved demand into a manufacturing plan.

Actions:

- Review BOM and routing
- Check material availability
- Check capacity
- Create or release work orders
- Trigger make/buy/subcontract decisions

### BOM Explorer

Purpose: Explain what is required to make a product and identify shortages.

Actions:

- Select order or product
- Expand BOM levels
- Compare required and available quantity
- Create WO, PO, or JO for shortages

### Inventory

Purpose: Maintain item masters and stock visibility.

Actions:

- Search items
- View balances
- Receive materials
- Issue materials
- Transfer stock
- Adjust stock with reason
- View ledger

### Min/Max Alerts

Purpose: Identify inventory below policy levels.

Actions:

- Filter by alert type, item type, category, location, and fulfillment method
- Review shortage details
- Create replenishment action

### Purchase Orders

Purpose: Buy required material from suppliers.

Actions:

- Create PO
- Add items and quantities
- Submit for approval
- Receive goods
- Track open and closed quantities

### Job Orders

Purpose: Send work or material to subcontract vendors.

Actions:

- Create JO
- Select vendor
- Issue material
- Track vendor work
- Record return and completion

### Work Orders

Purpose: Authorize and track internal manufacturing work.

Actions:

- Create work order
- Assign routing
- Release work
- Assign operations
- Monitor production
- Close work order

### Production Execution

Purpose: Let operators and supervisors record real production activity.

Actions:

- Start operation
- Pause operation
- Record good quantity
- Record rejected quantity
- Record scrap
- Complete operation

### Capacity Planning

Purpose: Compare planned work with available work-center capacity.

Actions:

- View load by work center
- Identify overloads
- Reschedule operations
- Reassign work
- Review future capacity

### Quality Inspections

Purpose: Validate materials, operations, and finished products.

Actions:

- Create inspection
- Enter measurements and results
- Pass or fail
- Place material on hold
- Create non-conformance

### Non-Conformance and Corrective Action

Purpose: Resolve quality failures and prevent recurrence.

Actions:

- Record issue
- Identify root cause
- Assign corrective action
- Assign preventive action
- Verify effectiveness
- Close issue

### Assembly

Purpose: Complete final assembly after production and quality clearance.

Actions:

- Issue components
- Track progress
- Complete checklist
- Record serials
- Complete assembly

### Dispatch

Purpose: Release completed product to the customer.

Actions:

- Verify accessories
- Verify documents
- Verify serials
- Complete dispatch
- Record dispatch date and reference

### Customer Complaints

Purpose: Manage the customer feedback and resolution lifecycle.

Actions:

- Register complaint
- Assign owner
- Investigate
- Record action
- Send customer updates
- Track risk
- Confirm closure

### Documents

Purpose: Store controlled business and quality documents.

Actions:

- Upload
- Link to a transaction
- Review
- Approve
- Version
- Download

### Reports and Control Tower

Purpose: Provide management-level visibility.

Suggested views:

- Order aging
- On-time delivery
- Open shortages
- Inventory risk
- Work-center utilization
- Production progress
- Quality failures
- Open corrective actions
- Complaints by severity and age

### Administration

Purpose: Configure the system safely.

Actions:

- Add and deactivate users
- Assign roles
- Create departments
- Assign screen access
- Configure checklists
- Configure statuses and reasons
- Manage master data
- Review audit logs

---

## 12. User Stories

### Authentication and access

**US-001 — Sign in**

As a user, I want to sign in securely so that I can access my assigned work.

Acceptance criteria:

- Valid credentials create a session.
- Invalid credentials show a clear error.
- Unauthenticated users cannot open protected screens.
- The sidebar shows only permitted links.

**US-002 — Assign screen access**

As an administrator, I want to assign screens and departments to a user so that access matches their responsibility.

Acceptance criteria:

- Admin can select a user.
- Admin can select screens.
- Admin can select departments.
- Changes are saved and audited.
- The user sees changes after the next access refresh or sign-in.

### Orders

**US-003 — Create customer order**

As a sales user, I want to create an order so that customer demand enters the manufacturing workflow.

Acceptance criteria:

- Customer is required.
- At least one valid order line is required.
- Quantity must be positive.
- The order receives a unique reference.
- The order starts in Draft or Submitted status.

**US-004 — Review order**

As an approver, I want to review an order and approve or return it so that incomplete demand does not enter planning.

Acceptance criteria:

- Approver sees relevant fields and documents.
- Approver can approve, reject, or request clarification.
- A reason is required for rejection or return.
- The decision is recorded in history.

### Planning and materials

**US-005 — Explode BOM**

As a planner, I want to explode the BOM so that I know the material requirement for an order.

Acceptance criteria:

- All BOM levels are visible.
- Required quantity is calculated.
- Available and allocated quantities are shown.
- Shortage quantity is calculated.
- The calculation identifies the source order.

**US-006 — Resolve shortage**

As a planner, I want to create a WO, PO, or JO from a shortage so that material demand can be fulfilled.

Acceptance criteria:

- The action opens the correct creation screen.
- Component information is prefilled.
- Shortage quantity is carried forward.
- The source order remains linked.

### Inventory and procurement

**US-007 — Receive material**

As a storekeeper, I want to record a goods receipt so that stock becomes available.

Acceptance criteria:

- Supplier and PO are selected.
- Received quantity cannot exceed permitted quantity without an override.
- A stock transaction is created.
- PO received quantity is updated.
- The receipt is auditable.

**US-008 — Issue material**

As a storekeeper, I want to issue material to a work order so that production can consume stock.

Acceptance criteria:

- Item and work order are linked.
- Quantity cannot exceed available stock without authorization.
- The stock ledger is updated.
- Work order material status is updated.

### Production

**US-009 — Execute operation**

As an operator, I want to start and complete an operation so that production progress is recorded.

Acceptance criteria:

- Operator sees assigned operations.
- Start time is recorded.
- Good and rejected quantities are recorded separately.
- Completion updates the work order.
- The next operation becomes available when rules permit.

### Quality

**US-010 — Record inspection**

As a quality user, I want to record inspection results so that non-conforming output is controlled.

Acceptance criteria:

- Required test fields are visible.
- Results can be entered.
- Pass/fail decision is mandatory.
- Failed results can create non-conformance.
- Quality status is visible to production and planning.

**US-011 — Close corrective action**

As a quality manager, I want to verify corrective action so that recurring problems are controlled.

Acceptance criteria:

- Owner and due date are required.
- Evidence can be attached.
- Effectiveness can be recorded.
- Closure requires verification.

### Assembly and dispatch

**US-012 — Complete assembly**

As an assembly user, I want to issue components and complete the assembly checklist so that finished goods are ready for dispatch.

Acceptance criteria:

- Required components are visible.
- Material issue is recorded.
- Checklist completion is required.
- Serial numbers can be recorded.
- Assembly cannot complete while blocking issues remain.

**US-013 — Dispatch order**

As a dispatch user, I want to verify dispatch requirements so that only complete and approved products leave the facility.

Acceptance criteria:

- Quality clearance is confirmed.
- Required documents are checked.
- Accessories are checked.
- Dispatch reference and date are recorded.
- Dispatch status updates the customer order.

### Complaints and management

**US-014 — Resolve complaint**

As a customer service user, I want to track complaint investigation and communication so that customers receive timely resolution.

Acceptance criteria:

- Complaint can be assigned to an owner.
- Investigation steps can be marked complete.
- Customer communication dates are recorded.
- Risk alerts identify serious open complaints.
- Closure requires confirmation.

**US-015 — Monitor operations**

As a manager, I want a control tower so that I can identify delays and risks early.

Acceptance criteria:

- Open orders and overdue work are visible.
- Material shortages are visible.
- Quality holds are visible.
- Capacity overloads are visible.
- Metrics link to the underlying records.

---

## 13. Functional Requirements

### Identity and security

- Secure authentication.
- Session expiry and logout.
- Role and permission management.
- Department-level access.
- API authorization on every protected mutation.
- Audit logs for sensitive actions.
- No client-only security decisions.

### Data integrity

- Unique business references.
- Required-field validation.
- Positive quantity validation.
- Valid status transitions.
- Referential integrity.
- No deletion of referenced transactional masters.
- Idempotency for receiving, issuing, and posting transactions.

### Workflow

- Every workflow has defined states.
- Every state has permitted transitions.
- Blocked transitions show the reason.
- Every pending action has an owner.
- Due dates can generate reminders.
- Related records remain linked.

### Search and filtering

- Search by code, name, customer, supplier, order, and status.
- Filters must update results immediately or through an explicit Apply action.
- Empty results must be distinguishable from loading and error states.
- Filter selections should be shareable through URL parameters where useful.

### Documents

- Upload and download controlled documents.
- Link documents to business records.
- Restrict access according to the parent record.
- Preserve document version history.

---

## 14. Data Movement Rules

```text
Order data flows forward through approvals.
Approval data unlocks planning.
Planning creates demand.
Demand reads inventory and capacity.
Shortages create procurement or production actions.
Stock transactions change availability.
Work orders consume materials and produce progress.
Quality decisions control downstream release.
Assembly creates dispatch-ready output.
Dispatch closes the operational order.
Complaints create a feedback and corrective-action loop.
```

### Event examples

| Event | Trigger | Result |
|---|---|---|
| Order submitted | Sales submits order | Approval tasks created |
| Order approved | Required approver approves | Next stage unlocked |
| Shortage detected | Demand exceeds available stock | Alert and fulfillment options created |
| PO received | Storekeeper posts receipt | Stock and PO quantities updated |
| Operation completed | Operator reports completion | Next operation enabled |
| Inspection failed | Quality records failure | Hold and non-conformance created |
| Corrective action closed | Quality verifies action | Issue becomes closed |
| Assembly completed | Checklist and materials complete | Dispatch becomes available |
| Complaint escalated | Risk or age threshold reached | Manager notification created |

---

## 15. Reporting and KPIs

### Order KPIs

- Orders received
- Orders by stage
- Approval turnaround time
- Order aging
- On-time delivery
- Orders at risk

### Planning KPIs

- Open shortages
- Shortage value
- Material readiness
- Capacity utilization
- Work orders waiting for release

### Inventory KPIs

- Stock value
- Below-minimum items
- Stockouts
- Inventory turns
- Aged stock
- Receiving accuracy

### Production KPIs

- Planned versus actual quantity
- Output by work center
- Schedule adherence
- Downtime
- Scrap and rejection
- Work order aging

### Quality KPIs

- First-pass yield
- Inspection failures
- Non-conformances by cause
- Corrective action aging
- Repeat failures

### Customer KPIs

- Open complaints
- Complaint response time
- Complaint resolution time
- Complaints by severity
- Repeat complaints

---

## 16. Migration Plan

### Migration stages

1. Inventory current tables and screens.
2. Define the target data model.
3. Map legacy fields to target fields.
4. Clean duplicates and invalid values.
5. Import master data.
6. Import open transactional records.
7. Import required historical records.
8. Reconcile counts, balances, and totals.
9. Validate with business owners.
10. Freeze legacy changes during final cutover.
11. Load final delta.
12. Start production use.

### Migration controls

- Preserve original IDs in a legacy reference field.
- Keep a migration error report.
- Never silently discard records.
- Record source and import timestamp.
- Reconcile stock balances before go-live.
- Reconcile open orders and open purchase orders.
- Obtain sign-off by business area.

---

## 17. Testing Strategy

### Unit testing

Test:

- Quantity calculations
- BOM explosion
- Stock balance calculations
- Status transition rules
- Permission checks
- Alert calculations
- Due-date rules

### Integration testing

Test:

- Authenticated API requests
- Database writes
- Stock and order updates
- PO receipt updates
- Quality holds
- Complaint updates
- Document permissions

### End-to-end testing

Test the following complete journey:

```text
Create order
  → Approve order
  → Explode BOM
  → Detect shortage
  → Create PO or WO
  → Receive or produce material
  → Execute production
  → Pass quality
  → Complete assembly
  → Dispatch order
```

Also test:

- Failed quality flow
- Complaint resolution flow
- Unauthorized access
- Department-specific sidebar access
- Browser refresh during login
- Empty, loading, and error states

### User acceptance testing

Each persona should complete a role-specific scenario using realistic data. Acceptance must be signed off by the product owner and client representative.

---

## 18. Rollout Plan

### Pilot

- Select one department or product family.
- Import a controlled data set.
- Train pilot users.
- Run real work for a defined period.
- Record issues daily.

### Phased rollout

1. Administration and master data
2. Sales and approvals
3. Planning and inventory
4. Procurement and work orders
5. Production and quality
6. Assembly and dispatch
7. Complaints and reporting

### Go-live checklist

- Users and roles loaded.
- Master data approved.
- Open orders reconciled.
- Inventory reconciled.
- Open POs and JOs reconciled.
- Documents migrated.
- Support contacts published.
- Backup and rollback confirmed.
- Training complete.
- Product owner sign-off received.

---

## 19. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Unclear business statuses | Rework and disputes | Approve status dictionary early |
| Poor master data | Broken downstream workflows | Clean and govern master data |
| Too many screens | Low adoption | Use role-based workspaces |
| Weak permissions | Security exposure | Enforce authorization in APIs |
| Incorrect inventory migration | Production disruption | Reconcile opening balances |
| Duplicate data entry | Inconsistent records | Link records through IDs |
| Hidden exceptions | Workflow failure | Interview users and map edge cases |
| Over-customization | High maintenance cost | Configure common rules, limit one-off logic |
| No audit trail | Compliance and trust issues | Record business events and changes |
| Inadequate training | Low adoption | Persona-based training and pilot |

---

## 20. Definition of Done

The redesigned application is ready for production when:

- All MVP workflows are implemented.
- Every protected screen and API is authorized.
- Master data is approved and migrated.
- Open transactions reconcile with the legacy system.
- Critical end-to-end scenarios pass.
- Users can complete their work without workarounds.
- Reports match transactional data.
- Audit trails exist for approvals and stock changes.
- The product owner and client sign off.
- Support, backup, monitoring, and rollback procedures are documented.

---

## 21. Client Presentation Story

Present the redesigned application in this order:

1. **The problem** — information is distributed across departments and follow-up is difficult.
2. **The solution** — one connected manufacturing workflow with ownership and traceability.
3. **The order journey** — show an order moving from request to dispatch.
4. **The material journey** — show BOM demand, inventory, shortage, PO/JO/WO, and receipt.
5. **The production journey** — show routing, capacity, execution, and progress.
6. **The quality journey** — show inspection, failure, corrective action, and release.
7. **The customer journey** — show complaint registration through closure.
8. **The management view** — show risks, delays, shortages, quality, and KPIs.
9. **The rollout plan** — explain phased implementation and controlled migration.
10. **The decision required** — confirm scope, priorities, terminology, and success criteria.

---

## 22. Final Recommended Build Sequence

```text
1. Discovery and process approval
2. Architecture and security foundation
3. Authentication, users, roles, and departments
4. Master data
5. Orders and approvals
6. Planning, BOM, and routing
7. Inventory and stock ledger
8. Purchase and job orders
9. Work orders and capacity
10. Production execution
11. Quality and corrective action
12. Assembly and dispatch
13. Complaints and documents
14. Reporting and control tower
15. Migration and pilot
16. Training and rollout
17. Continuous improvement
```

This sequence ensures that every later module receives reliable data from the modules built before it. It also allows the product owner to demonstrate business value early while reducing the risk of rebuilding core data structures later.
