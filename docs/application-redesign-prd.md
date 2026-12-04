# Vithram OS Application Redesign PRD

**Document type:** Product Requirements Document, workflow specification, and data-flow guide  
**Audience:** Product owner, client stakeholders, business analysts, UX/design, engineering, QA, implementation team  
**Status:** Proposed redesign based on the current application  
**Source of truth:** Current screens, routes, APIs, and documented business behavior in this repository  

> This document explains the current product in simple language and defines a recommended redesign direction. Items marked **Recommended**, **Assumption**, or **Open decision** must be confirmed with the client before implementation.

---

## 1. Executive Summary

Vithram OS is a manufacturing operations platform. It connects customer orders, approvals, engineering, planning, materials, inventory, procurement, production, quality, assembly, dispatch, documents, and customer complaints in one operating flow.

The redesign should make the product easier to understand and operate by:

- Showing users only the work relevant to their role and department.
- Turning the order into the central business record.
- Showing the next action clearly at every stage.
- Replacing disconnected screens with guided workflows.
- Making status, ownership, delays, shortages, risks, and approvals visible.
- Preserving audit history for important actions.
- Reducing duplicate data entry.
- Providing simple dashboards for operators and decision-makers.

### Product vision

> One reliable operational view of every customer order, from initial request through production, quality, assembly, dispatch, and closure.

---

## 2. Business Problem

The current application contains the required operational areas, but a new user may need to understand many separate screens before knowing what to do next. Important information can be distributed across orders, tasks, departments, inventory, work orders, quality, assembly, and documents.

The redesign should solve these problems:

| Problem | User impact | Redesign response |
|---|---|---|
| Too many separate screens | Users do not know where to start | Add role-based home pages and guided next actions |
| Status is distributed | Managers cannot see the complete order state | Add an order lifecycle timeline |
| Same information can be entered more than once | Data inconsistency and wasted effort | Reuse order, item, customer, and BOM data |
| Shortages are discovered late | Production delays | Show material readiness and shortages earlier |
| Tasks and approvals are separate from the order | Ownership is unclear | Put tasks, approvals, comments, and documents in context |
| Permission behavior is difficult to explain | Users see too much or too little | Make permissions explicit and visible to administrators |
| Exceptions are not always surfaced early | Delays become escalations | Add alerts for risk, overdue work, shortages, and quality failures |

---

## 3. Goals and Success Measures

### Business goals

1. Give every user a clear starting point.
2. Reduce time spent finding an order or task.
3. Make the complete order lifecycle visible.
4. Improve on-time production and dispatch.
5. Detect material shortages before production is blocked.
6. Make quality failures and corrective actions traceable.
7. Give management a reliable operational summary.
8. Reduce training time for new users.

### Product success measures

The following targets are recommended and require client confirmation:

| Measure | Recommended target |
|---|---:|
| New user can find assigned work | Under 2 minutes |
| User can identify the next action on an order | Under 30 seconds |
| Orders with a visible owner and status | 100% |
| Orders with missing required approvals visible | 100% |
| Material shortages visible before release | 100% where data is available |
| Quality failures linked to corrective action | 100% |
| Important status changes with audit records | 100% |
| Client-facing operational dashboard availability | Every business day |

### Non-goals for the first redesign release

- Replacing the accounting or payroll system.
- Replacing supplier or customer portals unless explicitly approved.
- Automating every approval without business rules.
- Changing manufacturing policy without client sign-off.
- Introducing advanced forecasting before baseline data quality is proven.

---

## 4. Scope

### In scope

- Authentication and user access.
- Role and department-based navigation.
- Customer order lifecycle.
- Sales, finance, engineering, and planning approvals.
- BOM and material requirement analysis.
- Inventory and min-max alerts.
- Work orders, purchase orders, and job orders.
- Routing, work centers, capacity, and production execution.
- Quality inspection and corrective action.
- Assembly, material issue, progress, and completion.
- Dispatch readiness and completion.
- Customer complaints and communication milestones.
- Tasks, comments, documents, and audit history.
- Administration and configuration.
- Reports, alerts, and dashboards.

### Out of scope unless approved

- Financial accounting ledger.
- Payroll and attendance.
- Customer self-service portal.
- Supplier self-service portal.
- Full transport management.
- AI forecasting and optimization.
- Mobile offline mode.

---

## 5. Personas and Responsibilities

| Persona | Main responsibility | Primary needs |
|---|---|---|
| Administrator | Configure users, departments, permissions, and master data | Control, security, configuration, audit |
| Sales user | Register customer requests and orders | Fast order entry, customer context, status visibility |
| Finance user | Review commercial and financial conditions | Approval queue, exceptions, payment information |
| Engineering user | Validate technical requirements and design inputs | Drawings, specifications, BOM, revisions |
| Planner | Convert approved demand into executable work | BOM, shortages, routing, capacity, dates |
| Inventory user | Maintain stock and material movement | Balances, locations, receipts, issues, alerts |
| Procurement user | Purchase or subcontract missing materials | Supplier data, open requirements, delivery status |
| Production supervisor | Manage released work and shop-floor progress | Workload, operations, delays, completion |
| Operator | Execute assigned operations | Simple instructions, quantity, time, quality checks |
| Quality user | Inspect, hold, release, and manage corrective action | Inspection plans, results, non-conformance, CAPA |
| Assembly user | Issue materials and complete assembly | Assembly order, checklist, progress, completion |
| Dispatch user | Prepare and release completed orders | Quality release, documents, serials, accessories |
| Manager | Monitor business performance and risks | KPIs, bottlenecks, overdue work, exceptions |
| Product owner | Own requirements and priorities | Traceability, usability, client outcomes |

---

## 6. Role and Permission Model

### Current-state behavior

The application uses authentication, user profiles, roles, departments, and screen-access assignments. The sidebar uses the authenticated user's role and assigned screens to determine what is shown. Department-specific access can further limit visible department links.

### Recommended redesign

Use four explicit permission layers:

1. **Authentication:** Is the user signed in?
2. **Role:** What type of work can the user perform?
3. **Department:** Which organizational data can the user see?
4. **Action permission:** Which actions can the user perform, such as approve, edit, release, close, or administer?

```mermaid
flowchart TD
    USER[User] --> AUTH{Signed in?}
    AUTH -->|No| LOGIN[Login]
    AUTH -->|Yes| ROLE[Role permissions]
    ROLE --> DEPT[Department scope]
    DEPT --> SCREEN[Screen access]
    SCREEN --> ACTION[Action permissions]
    ACTION --> RESULT[Allowed page and actions]
```

### Recommended permission rules

- A user should not see a screen they cannot use.
- Hiding a link must not be the only security control; APIs must enforce permissions too.
- Owners and administrators should have explicit elevated access, not accidental access.
- Every permission change should record who changed it and when.
- A permission preview should show an administrator the exact sidebar a user will see.

---

## 7. Recommended Information Architecture

### Primary navigation

```text
Home
My Work
Orders
Planning
Materials
Production
Quality
Assembly
Dispatch
Customer Complaints
Documents
Reports
Administration
```

### Proposed navigation behavior

- **Home:** Personal work, urgent alerts, and key metrics.
- **My Work:** Tasks, approvals, and assigned actions.
- **Orders:** Search and monitor the complete order lifecycle.
- **Planning:** BOM, shortages, routing, and capacity.
- **Materials:** Inventory, stores, receipts, issues, and alerts.
- **Production:** Work orders and operations.
- **Quality:** Inspections, testing, non-conformance, and CAPA.
- **Assembly:** Assembly orders and material issue.
- **Dispatch:** Dispatch-ready orders and completion.
- **Complaints:** Customer complaints and closure.
- **Documents:** Controlled documents and records.
- **Reports:** Management and operational reporting.
- **Administration:** Users, roles, departments, and master data.

### Navigation design principle

The sidebar should remain role-aware, but users should also be able to reach related records through contextual links. For example, an order should link to its BOM, work order, purchase order, quality record, assembly record, documents, and dispatch record.

---

## 8. End-to-End Business Workflow

```mermaid
flowchart TD
    A[Customer request] --> B[Create order]
    B --> C[Sales review]
    C --> D[Finance review]
    D --> E[Engineering review]
    E --> F[Planning]
    F --> G[BOM and material check]
    G --> H{Material ready?}
    H -->|Yes| I[Create or release work order]
    H -->|No| J[Create PO, JO, or WO]
    J --> K[Receive or produce material]
    K --> I
    I --> L[Routing and capacity]
    L --> M[Production execution]
    M --> N[Quality inspection]
    N --> O{Pass?}
    O -->|No| P[Non-conformance and CAPA]
    P --> N
    O -->|Yes| Q[Assembly]
    Q --> R[Dispatch readiness]
    R --> S[Dispatch]
    S --> T[Order completed]
```

### Simple explanation for the client

1. A customer order is registered.
2. The responsible departments review it.
3. Planning checks what must be made and what materials are required.
4. If materials are missing, the system supports purchase, subcontracting, or internal production.
5. Production executes the approved work.
6. Quality checks the result.
7. Assembly completes the product where required.
8. Dispatch verifies the final requirements and completes the order.
9. The system retains the related records and history.

### The three business flows

The redesigned product must present three connected flows clearly to users and clients.

#### Flow 1: Customer order to dispatch

```text
Order creation → Sales → Finance → Engineering → Planning
  → BOM / routing → Material check
  → Make / Buy / Subcontract
  → Production → Quality → Assembly → Dispatch → Closure
```

- **Make:** create and execute an internal Work Order.
- **Buy:** create a Purchase Order, receive the material, and update stock.
- **Subcontract:** create a Job Order, issue material to the vendor, and record the return.

#### Flow 2: Min-Max replenishment

```text
Stock balance → Min/max comparison → Alert
  → Filter and review → Make / Buy / Subcontract
  → WO / PO / JO → Receipt or completion → Alert resolved
```

This flow operates independently of customer orders and protects production continuity by replenishing items before they become critical shortages.

#### Flow 3: Customer complaint to closure

```text
Complaint registration → Risk assessment → Owner assignment
  → Acknowledgement → Investigation → Root cause
  → Corrective / preventive action → Effectiveness verification
  → Customer resolution → Closure
```

Complaints must be linkable to the affected customer, order, product, serial number, work order, inspection, dispatch, supplier, or existing non-conformance record. The complaint flow is a first-class product flow, not an optional notes page.

---

## 9. Screen-by-Screen Product Catalog

Each screen should answer five questions:

1. Why does this screen exist?
2. Who uses it?
3. What data does it receive?
4. What action can the user take?
5. Where does the data go next?

### 9.1 Authentication screens

#### Login

- **Purpose:** Sign the user into the application.
- **Primary user:** All users.
- **Inputs:** Email and password.
- **Actions:** Sign in, navigate to signup or password recovery if available.
- **Output:** Authenticated session and dashboard redirect.
- **Next data movement:** User profile and screen assignments are loaded.

#### Signup

- **Purpose:** Create a user account.
- **Primary user:** New user or administrator-assisted user.
- **Inputs:** Registration details.
- **Actions:** Submit registration.
- **Output:** Auth account; profile setup may require administrator configuration.
- **Next data movement:** User can log in after account creation.

---

### 9.2 Home and dashboard screens

#### Dashboard

- **Purpose:** Give the user an operational starting point.
- **Primary user:** All authenticated users.
- **Inputs:** User role, department, assigned tasks, current orders, alerts.
- **Actions:** Open assigned work, review alerts, navigate to modules.
- **Output:** Personalized overview.
- **Next data movement:** Links to the relevant module or record.

#### My Tasks

- **Purpose:** Show work assigned to the current user.
- **Primary user:** All operational users.
- **Inputs:** Assigned tasks, due dates, status, priority.
- **Actions:** Open task, update status, comment, attach documents.
- **Output:** Updated task state and activity history.
- **Next data movement:** Task status and activity APIs.

#### All Tasks

- **Purpose:** Show broader task activity.
- **Primary user:** Supervisors, managers, administrators.
- **Inputs:** Tasks across users and departments.
- **Actions:** Search, filter, review ownership, open task details.
- **Output:** Workload and accountability view.
- **Next data movement:** Task, comments, activity, and document records.

---

### 9.3 Order screens

#### Orders List

- **Purpose:** Search and monitor customer orders.
- **Primary user:** Sales, managers, planners, department users.
- **Inputs:** Order records, customer, status, dates, product.
- **Actions:** Search, filter, open order, review status.
- **Output:** Order list and lifecycle entry point.
- **Next data movement:** Selected order detail.

#### New Order

- **Purpose:** Register a new customer requirement.
- **Primary user:** Sales.
- **Inputs:** Customer, product, quantity, dates, commercial and technical information.
- **Actions:** Create, save, submit, attach documents.
- **Output:** New order with initial status.
- **Next data movement:** Sales review and department checklists.

#### Order Details

- **Purpose:** Provide the single operational view of an order.
- **Primary user:** All permitted users.
- **Inputs:** Order data, approvals, tasks, documents, production records, quality records.
- **Actions:** Review status, update assigned area, open linked records.
- **Output:** Current order state and next action.
- **Next data movement:** Linked module records.

#### Order Progress / Status

- **Purpose:** Show progress across departments.
- **Primary user:** Managers, sales, planners, client-facing teams.
- **Inputs:** Checklist completion, approvals, work order state, quality, assembly, dispatch.
- **Actions:** Review bottleneck and owner.
- **Output:** Lifecycle timeline.
- **Next data movement:** Department or exception screen.

---

### 9.4 Phase 1 approval screens

#### Sales Check

- **Purpose:** Confirm the order is commercially complete.
- **Primary user:** Sales.
- **Inputs:** Customer, product, order details, commercial requirements.
- **Actions:** Complete checklist, approve, return, add comments.
- **Output:** Sales approval status.
- **Next data movement:** Finance review or returned order.

#### Finance Check

- **Purpose:** Confirm financial readiness.
- **Primary user:** Finance.
- **Inputs:** Payment terms, commercial conditions, credit-related information.
- **Actions:** Review, approve, reject, request clarification.
- **Output:** Finance approval status.
- **Next data movement:** Engineering or returned order.

#### Engineering

- **Purpose:** Confirm technical feasibility.
- **Primary user:** Engineering.
- **Inputs:** Product requirements, drawings, specifications, customer inputs.
- **Actions:** Review, record technical decisions, approve, request changes.
- **Output:** Engineering approval and technical records.
- **Next data movement:** Planning and BOM.

#### Planning

- **Purpose:** Convert approved demand into a manufacturing plan.
- **Primary user:** Planner.
- **Inputs:** Approved order, BOM, routing, material, dates, capacity.
- **Actions:** Plan, create work orders, identify shortages, assign dates.
- **Output:** Executable plan.
- **Next data movement:** BOM explosion, inventory, work orders, procurement.

---

### 9.5 Department screens

#### Department Command Center

- **Purpose:** Give a department a focused view of its work.
- **Primary user:** Department members and supervisors.
- **Inputs:** Department assignment, orders, tasks, progress.
- **Actions:** Review orders, open tasks, update departmental work.
- **Output:** Department workload and status.
- **Next data movement:** Department order or task.

#### Department Orders

- **Purpose:** Show orders requiring that department's work.
- **Primary user:** Department users.
- **Inputs:** Orders filtered by department.
- **Actions:** Open order, complete department actions, review blockers.
- **Output:** Department progress.
- **Next data movement:** Order checklist and activity history.

#### Department Tasks

- **Purpose:** Show tasks for a selected department.
- **Primary user:** Department users and supervisors.
- **Inputs:** Department tasks, owners, due dates, priority.
- **Actions:** Update status, assign, comment, attach documents.
- **Output:** Updated task record.
- **Next data movement:** Task activity and order progress.

---

### 9.6 BOM and planning screens

#### BOM Explosion

- **Purpose:** Break a product into required components and identify shortages.
- **Primary user:** Planners, engineering, inventory, procurement.
- **Inputs:** Order, product, BOM versions, quantities, inventory balances.
- **Actions:** Expand levels, select component, review shortage, create WO/PO/JO.
- **Output:** Requirement and shortage analysis.
- **Next data movement:** Work order, purchase order, or job order creation.

#### Routing Master

- **Purpose:** Define how a product is manufactured.
- **Primary user:** Engineering, planning, production administrators.
- **Inputs:** Operations, sequence, work center, standard time.
- **Actions:** Create, edit, version, approve routing.
- **Output:** Reusable routing.
- **Next data movement:** Work order operations and capacity planning.

#### Capacity Planning

- **Purpose:** Compare planned work with available work-center capacity.
- **Primary user:** Planners and production managers.
- **Inputs:** Work orders, operations, work centers, dates, capacity.
- **Actions:** Review load, reschedule, reassign, prioritize.
- **Output:** Capacity plan and bottleneck visibility.
- **Next data movement:** Production schedule.

---

### 9.7 Materials and inventory screens

#### Inventory Master

- **Purpose:** Maintain item master data.
- **Primary user:** Inventory, planning, procurement, administrators.
- **Inputs:** Code, name, type, category, UOM, location, min/max, method.
- **Actions:** Create, edit, view, classify, configure stock rules.
- **Output:** Reusable item record.
- **Next data movement:** BOM, inventory transactions, alerts, procurement.

#### Inventory Dashboard

- **Purpose:** Show current material position for production.
- **Primary user:** Inventory, planning, production.
- **Inputs:** Balances, reservations, issues, receipts, shortages.
- **Actions:** Review, filter, investigate, open item detail.
- **Output:** Inventory readiness view.
- **Next data movement:** Material movement or planning action.

#### Min-Max Alert

- **Purpose:** Identify items below minimum level or otherwise at risk.
- **Primary user:** Inventory and procurement.
- **Inputs:** Item levels, balances, type, category, location, fulfillment method.
- **Actions:** Filter, review, create WO/JO/PO.
- **Output:** Actionable replenishment alert.
- **Next data movement:** Work order, job order, or purchase order.

#### Stores

- **Purpose:** Manage store and location operations.
- **Primary user:** Stores and inventory.
- **Inputs:** Items, locations, receipts, issues, transfers.
- **Actions:** Receive, issue, transfer, adjust, review balance.
- **Output:** Updated stock transaction and balance.
- **Next data movement:** Production, procurement, or inventory report.

#### Goods Receipt Note

- **Purpose:** Record material received against procurement.
- **Primary user:** Stores and procurement.
- **Inputs:** PO, supplier, received items, quantity, inspection information.
- **Actions:** Receive, accept, hold, record discrepancy.
- **Output:** GRN and inventory update.
- **Next data movement:** Inventory and purchase order status.

#### WIP

- **Purpose:** Track material and work in progress.
- **Primary user:** Production, stores, planners.
- **Inputs:** Work order, operation, quantity, movement.
- **Actions:** Issue, transfer, review, reconcile.
- **Output:** WIP balance and movement history.
- **Next data movement:** Next production operation or completion.

---

### 9.8 Procurement screens

#### Purchase Order List

- **Purpose:** Monitor purchase orders.
- **Primary user:** Procurement, stores, managers.
- **Inputs:** PO records, supplier, status, dates, items.
- **Actions:** Search, filter, open, update status.
- **Output:** Procurement status.
- **Next data movement:** PO detail and GRN.

#### Purchase Order Create

- **Purpose:** Purchase missing or replenishment material.
- **Primary user:** Procurement.
- **Inputs:** Source shortage, supplier, item, quantity, price, required date.
- **Actions:** Create, save, submit, approve where configured.
- **Output:** Purchase order.
- **Next data movement:** Supplier delivery and GRN.

#### Job Order List/Create

- **Purpose:** Manage subcontracting or vendor processing.
- **Primary user:** Procurement and production planning.
- **Inputs:** Component, vendor, quantity, process, required date.
- **Actions:** Create, issue material, track vendor processing, record return.
- **Output:** Job order and material movement.
- **Next data movement:** Inventory, vendor return, production.

#### JO Material Issue

- **Purpose:** Send material to a vendor against a job order.
- **Primary user:** Stores and procurement.
- **Inputs:** JO, item, quantity, vendor.
- **Actions:** Issue material and record movement.
- **Output:** Vendor material issue.
- **Next data movement:** Vendor processing and return.

#### Vendor Return

- **Purpose:** Record material or completed work returned by a vendor.
- **Primary user:** Stores and procurement.
- **Inputs:** JO, vendor, returned quantity, condition.
- **Actions:** Receive, inspect, record discrepancy.
- **Output:** Return record and stock update.
- **Next data movement:** Production or quality.

---

### 9.9 Work order and production screens

#### Work Order List

- **Purpose:** Monitor executable manufacturing work.
- **Primary user:** Planning, production, supervisors.
- **Inputs:** Work orders, product, quantity, status, dates.
- **Actions:** Search, filter, open, release, review progress.
- **Output:** Work order control view.
- **Next data movement:** Work order detail and operations.

#### Work Order Create

- **Purpose:** Create internal manufacturing work.
- **Primary user:** Planner or production planner.
- **Inputs:** Product/component, quantity, source order, routing, dates.
- **Actions:** Create, assign routing, save, release.
- **Output:** Work order.
- **Next data movement:** Routing operations, capacity, production.

#### Routing Operations

- **Purpose:** Define executable steps for a work order.
- **Primary user:** Planner and production supervisor.
- **Inputs:** Routing, operations, sequence, work centers, standard times.
- **Actions:** Create, edit, sequence, assign.
- **Output:** Work order operation list.
- **Next data movement:** Capacity and execution.

#### Operation Execution

- **Purpose:** Record actual production work.
- **Primary user:** Operator and supervisor.
- **Inputs:** Work order, operation, quantity, time, result, remarks.
- **Actions:** Start, pause, complete, reject, record output.
- **Output:** Operation execution record.
- **Next data movement:** Next operation, WIP, quality.

#### Production Work Orders

- **Purpose:** Give production a focused view of released work.
- **Primary user:** Production supervisor and operator.
- **Inputs:** Released work orders and operation status.
- **Actions:** Prioritize, execute, update progress, escalate delay.
- **Output:** Production progress.
- **Next data movement:** Quality and completion.

---

### 9.10 Quality screens

#### Quality Dashboard

- **Purpose:** Show quality workload, holds, failures, and trends.
- **Primary user:** Quality manager and quality users.
- **Inputs:** Inspections, failures, NCRs, CAPA, status.
- **Actions:** Review risk and open records.
- **Output:** Quality control view.
- **Next data movement:** Inspection, NCR, CAPA.

#### Quality Inspection

- **Purpose:** Perform and record inspection.
- **Primary user:** Quality inspector.
- **Inputs:** Product, operation, inspection plan, criteria, measurements.
- **Actions:** Record results, pass, fail, hold, release.
- **Output:** Inspection record.
- **Next data movement:** Assembly or non-conformance.

#### Testing and QC

- **Purpose:** Record detailed tests and quality results.
- **Primary user:** Quality and testing users.
- **Inputs:** Test type, sample, measurements, acceptance criteria.
- **Actions:** Execute test, record result, approve, reject.
- **Output:** Test result and quality decision.
- **Next data movement:** Release or corrective action.

#### Non-conformance and CAPA

- **Purpose:** Manage failed quality results and corrective actions.
- **Primary user:** Quality, engineering, production.
- **Inputs:** Failure, root cause, action, owner, due date.
- **Actions:** Assign, investigate, correct, verify, close.
- **Output:** Closed or open quality exception.
- **Next data movement:** Re-inspection and order status.

---

### 9.11 Assembly screens

#### Assembly Orders

- **Purpose:** Manage products ready for assembly.
- **Primary user:** Assembly supervisor.
- **Inputs:** Released work, product, quantity, components.
- **Actions:** Open, assign, start, track.
- **Output:** Assembly order.
- **Next data movement:** Material issue and progress.

#### Assembly Material Issue

- **Purpose:** Issue required components to assembly.
- **Primary user:** Stores and assembly.
- **Inputs:** Assembly order, component, quantity, location.
- **Actions:** Issue, confirm, report shortage.
- **Output:** Material movement.
- **Next data movement:** Assembly progress.

#### Assembly Progress

- **Purpose:** Track assembly completion.
- **Primary user:** Assembly operators and supervisors.
- **Inputs:** Assembly order, completed quantity, defects, remarks.
- **Actions:** Start, update, pause, complete steps.
- **Output:** Progress record.
- **Next data movement:** Assembly completion.

#### Assembly Completion

- **Purpose:** Confirm assembly is complete.
- **Primary user:** Assembly supervisor and quality.
- **Inputs:** Completed quantity, checklist, remarks, quality status.
- **Actions:** Complete, hold, return for correction.
- **Output:** Completed assembly record.
- **Next data movement:** Dispatch.

#### Assembly Control Tower

- **Purpose:** Show assembly status and exceptions.
- **Primary user:** Assembly manager and operations manager.
- **Inputs:** Assembly orders, progress, material status, holds.
- **Actions:** Monitor, prioritize, escalate.
- **Output:** Assembly control view.
- **Next data movement:** Work order or dispatch.

---

### 9.12 Dispatch screens

#### Dispatch List

- **Purpose:** Show orders ready or approaching dispatch.
- **Primary user:** Dispatch and operations.
- **Inputs:** Completed production, quality release, assembly, documents.
- **Actions:** Search, filter, open dispatch record.
- **Output:** Dispatch queue.
- **Next data movement:** Dispatch detail.

#### Dispatch Detail

- **Purpose:** Complete final dispatch checks.
- **Primary user:** Dispatch user.
- **Inputs:** Order, product, accessories, documents, serials, quality status.
- **Actions:** Verify, record, dispatch, hold.
- **Output:** Dispatch confirmation.
- **Next data movement:** Completed order and customer communication.

---

### 9.13 Customer complaint screens

#### Customer Complaints

- **Purpose:** Register, investigate, communicate, and close complaints.
- **Primary user:** Customer service, quality, managers.
- **Inputs:** Customer, order, product, complaint, severity, owner.
- **Actions:** Register, select, investigate, record actions, update communication milestones, close.
- **Output:** Complaint record and risk view.
- **Next data movement:** Investigation, CAPA, customer communication, closure.

#### Investigation and Action

- **Purpose:** Track the investigation and action plan for a complaint.
- **Primary user:** Quality, engineering, department owner.
- **Inputs:** Root cause, findings, containment, corrective action, preventive action, target date.
- **Actions:** Mark supported steps done, update action fields, assign owner.
- **Output:** Investigation status.
- **Next data movement:** Complaint status, CAPA, closure.

#### Customer Communication Timeline

- **Purpose:** Prove that the customer was kept informed.
- **Primary user:** Customer service and quality.
- **Inputs:** Acknowledgement, investigation start, interim update, resolution, closure confirmation.
- **Actions:** Mark milestone complete, record date, add communication evidence.
- **Output:** Communication timeline.
- **Next data movement:** Complaint closure.

#### Complaint Risk Alerts

- **Purpose:** Highlight open and severe complaints.
- **Primary user:** Managers, quality, customer service.
- **Inputs:** Complaint status, severity, age, due date.
- **Actions:** Review, prioritize, escalate.
- **Output:** Risk queue.
- **Next data movement:** Complaint detail and investigation.

---

### 9.14 Document screens

#### Documents

- **Purpose:** Store, find, review, and link operational documents.
- **Primary user:** All permitted users.
- **Inputs:** Document type, file, order, task, product, version, owner.
- **Actions:** Upload, view, download, review, approve, version.
- **Output:** Controlled document record.
- **Next data movement:** Linked order, task, quality, engineering, or dispatch record.

---

### 9.15 Administration screens

#### User Administration

- **Purpose:** Create and maintain users.
- **Primary user:** Administrator.
- **Inputs:** Name, email, role, department, active status.
- **Actions:** Create, edit, disable, assign permissions.
- **Output:** User profile and access scope.
- **Next data movement:** Authentication and sidebar permissions.

#### Department Administration

- **Purpose:** Maintain organizational departments.
- **Primary user:** Administrator.
- **Inputs:** Department name, code, active status.
- **Actions:** Create, edit, activate, deactivate.
- **Output:** Department master data.
- **Next data movement:** User assignment and department navigation.

#### Screen Access Administration

- **Purpose:** Give a user access to screens and departments.
- **Primary user:** Administrator.
- **Inputs:** User, screen, department.
- **Actions:** Assign, remove, review, save.
- **Output:** Explicit access assignments.
- **Next data movement:** Sidebar and API authorization.

#### Checklist Administration

- **Purpose:** Configure checklist items for operational reviews.
- **Primary user:** Administrator or process owner.
- **Inputs:** Department, checklist, item, order, active status.
- **Actions:** Create, edit, deactivate, reorder.
- **Output:** Reusable checklist configuration.
- **Next data movement:** Approval and department screens.

#### Master Data Administration

- **Purpose:** Maintain products, operations, work centers, and other reusable data.
- **Primary user:** Administrator, engineering, planning.
- **Inputs:** Master data attributes.
- **Actions:** Create, edit, activate, version.
- **Output:** Reusable operational definitions.
- **Next data movement:** BOM, routing, production, capacity, and inventory.

---

## 10. User Stories and Acceptance Criteria

### Epic A: Access and navigation

#### US-A01: Sign in

**As a user, I want to sign in securely so that I can access my work.**

Acceptance criteria:

- Valid credentials create a session.
- Invalid credentials show a clear error.
- An authenticated user reaches the dashboard.
- A signed-out user cannot access protected dashboard screens.

#### US-A02: See only relevant navigation

**As a user, I want to see only the screens assigned to me so that the application is not confusing.**

Acceptance criteria:

- The sidebar reflects role and explicit screen assignments.
- Department-specific assignments limit department links.
- The sidebar does not briefly display unrestricted links during loading.
- The API also prevents unauthorized actions.

#### US-A03: Preview permissions

**As an administrator, I want to preview a user's access so that I can verify permissions before saving.**

Acceptance criteria:

- Admin can select a user.
- Admin can see roles, departments, and screens.
- Admin can see the resulting sidebar.
- Changes are auditable.

---

### Epic B: Order management

#### US-B01: Register an order

**As a sales user, I want to register a customer order so that downstream teams can process it.**

Acceptance criteria:

- Required customer, product, quantity, and date fields are validated.
- The order receives a unique identifier.
- The order has an initial status.
- The order is visible to authorized users.

#### US-B02: Review an order

**As a manager, I want to see the complete order timeline so that I know what is blocking delivery.**

Acceptance criteria:

- The page shows current status and owner.
- It shows completed and pending departments.
- It links to tasks, documents, BOM, work orders, quality, assembly, and dispatch.
- Overdue or blocked steps are visible.

#### US-B03: Approve an order stage

**As a department owner, I want to approve or return an order so that the process can move forward safely.**

Acceptance criteria:

- Only authorized users can approve.
- Required checklist items must be complete before approval.
- Return requires a reason.
- Approval records user, date, and comments.

---

### Epic C: Planning and materials

#### US-C01: Explode a BOM

**As a planner, I want to see all components required for an order so that I can plan material correctly.**

Acceptance criteria:

- The correct BOM version is loaded.
- Multi-level components can be expanded.
- Required quantity is calculated.
- Available stock and shortage quantity are visible.

#### US-C02: Create a shortage action

**As a planner, I want to create a WO, PO, or JO from a shortage so that the shortage is actionable.**

Acceptance criteria:

- The action button opens the correct create page.
- Component and shortage data are prefilled.
- The user can review before saving.
- The source order remains linked.

#### US-C03: Filter min-max alerts

**As an inventory user, I want to filter alerts so that I can focus on the materials requiring action.**

Acceptance criteria:

- Alert type, item type, category, location, and method filters work together.
- Clearing filters restores the full result set.
- The result count updates.
- Create actions retain item context.

---

### Epic D: Procurement and production

#### US-D01: Create a purchase order

**As a procurement user, I want to create a PO for missing material so that production is not delayed.**

Acceptance criteria:

- PO can be created from a shortage or directly.
- Supplier, item, quantity, and required date are recorded.
- PO status is visible.
- Receipt can be linked back to the PO.

#### US-D02: Create a work order

**As a planner, I want to create a work order so that internal manufacturing can begin.**

Acceptance criteria:

- Product, quantity, source order, routing, and dates are recorded.
- Work order can be released only when required data is complete.
- Operations are generated or assigned.
- Work order progress is visible.

#### US-D03: Record an operation

**As an operator, I want to record completed work so that production progress is accurate.**

Acceptance criteria:

- Operator sees assigned operation instructions.
- Start and completion are recorded.
- Quantity and rejects can be captured.
- Next operation becomes available according to the workflow.

---

### Epic E: Quality and assembly

#### US-E01: Complete an inspection

**As a quality inspector, I want to record inspection results so that only acceptable work proceeds.**

Acceptance criteria:

- Inspection criteria are visible.
- Measurements and result are recorded.
- Failed results create or link to a non-conformance.
- Passed results release the next stage.

#### US-E02: Manage corrective action

**As a quality owner, I want to assign and verify corrective action so that quality problems are resolved.**

Acceptance criteria:

- Root cause, action, owner, and due date are recorded.
- Overdue actions are visible.
- Verification is required before closure.
- History is retained.

#### US-E03: Complete assembly

**As an assembly supervisor, I want to issue materials and complete assembly so that the order can move to dispatch.**

Acceptance criteria:

- Required materials are visible.
- Material issue is recorded.
- Assembly progress is captured.
- Completion requires required checklist items.

---

### Epic F: Dispatch and complaints

#### US-F01: Dispatch an order

**As a dispatch user, I want to verify final requirements so that the correct product reaches the customer.**

Acceptance criteria:

- Quality release is visible.
- Required documents and accessories are checked.
- Serial numbers can be recorded.
- Dispatch creates a final event and completion status.

#### US-F02: Register a complaint

**As a customer service user, I want to register a complaint so that it can be investigated and resolved.**

Acceptance criteria:

- Customer, order, product, severity, description, and owner can be recorded.
- Complaint receives an identifier.
- Open complaints appear in the risk view.
- Investigation and communication actions are available.

#### US-F03: Close a complaint

**As a quality or customer service user, I want to close a complaint only after resolution and customer confirmation.**

Acceptance criteria:

- Required investigation actions are complete.
- Resolution communication is recorded.
- Customer closure confirmation is recorded where required.
- Closure is auditable.

---

## 11. Functional Requirements

### FR-001 Authentication

The system shall authenticate users and protect dashboard routes and API actions.

### FR-002 User profiles

The system shall maintain user name, email, active status, role, and department scope.

### FR-003 Screen access

The system shall allow administrators to assign and remove screen access for each user.

### FR-004 Order record

The system shall maintain one primary order record connected to related operational records.

### FR-005 Lifecycle status

The system shall show order status, current stage, owner, next action, and blockers.

### FR-006 Checklists

The system shall support configurable checklists for approval and operational stages.

### FR-007 BOM analysis

The system shall calculate component requirements and compare them with available inventory.

### FR-008 Shortage actions

The system shall support creating work, purchase, or job orders from identified shortages.

### FR-009 Inventory transactions

The system shall record receipts, issues, returns, transfers, and adjustments.

### FR-010 Procurement

The system shall maintain purchase orders, job orders, supplier processing, and receipts.

### FR-011 Production

The system shall support routing, work centers, operations, execution, and completion.

### FR-012 Quality

The system shall support inspections, results, non-conformance, CAPA, and re-inspection.

### FR-013 Assembly

The system shall support material issue, progress, checklist, completion, and control views.

### FR-014 Dispatch

The system shall support readiness checks, documents, accessories, serials, and dispatch completion.

### FR-015 Complaints

The system shall support complaint registration, investigation, communication, risk, and closure.

### FR-016 Documents

The system shall link documents to orders, tasks, products, inspections, and other records.

### FR-017 Auditability

The system shall record important create, update, approval, release, rejection, and closure events.

---

## 12. Cross-Cutting Requirements

### Usability

- Use plain labels and consistent actions.
- Show a clear primary action.
- Use consistent status colors and names.
- Preserve filters when navigating back.
- Provide empty, loading, success, and error states.
- Make tables searchable and usable on smaller screens where required.

### Accessibility

- Use semantic headings, labels, buttons, and form controls.
- Provide keyboard access.
- Maintain readable contrast.
- Do not rely on color alone for status.
- Provide accessible loading and error messages.

### Security

- Validate the session on every protected API route.
- Enforce permissions server-side.
- Scope user data by user and department.
- Validate all input on the server.
- Use parameterized queries.
- Do not expose service-role credentials to the browser.
- Record security-sensitive administrative actions.

### Performance

- Load summary data before secondary detail data.
- Paginate large tables.
- Use caching for stable master data.
- Avoid refetching unrelated modules.
- Show progress for long operations.

### Reliability

- Use optimistic UI only where rollback is safe.
- Preserve user input when a request fails.
- Prevent duplicate submissions.
- Use idempotency for important creation operations where required.
- Show the last successful save time when useful.

---

## 13. Data Flow

### General data movement

```mermaid
flowchart LR
    USER[User action] --> UI[Screen]
    UI --> VALIDATE[Client validation]
    VALIDATE --> API[Next.js API route]
    API --> AUTH[Session and permission check]
    AUTH --> SERVERVALIDATE[Server validation]
    SERVERVALIDATE --> DB[Supabase database]
    DB --> RESPONSE[JSON response]
    RESPONSE --> STATE[React state or SWR cache]
    STATE --> UI
```

### Order-centered data flow

```mermaid
flowchart TD
    ORDER[(Order)] --> APPROVAL[(Approvals)]
    ORDER --> TASK[(Tasks)]
    ORDER --> DOC[(Documents)]
    ORDER --> BOM[(BOM requirements)]
    BOM --> MATERIAL[(Inventory availability)]
    MATERIAL --> PO[(Purchase order)]
    MATERIAL --> JO[(Job order)]
    MATERIAL --> WO[(Work order)]
    WO --> ROUTING[(Routing operations)]
    ROUTING --> EXECUTION[(Production execution)]
    EXECUTION --> QUALITY[(Quality inspection)]
    QUALITY --> ASSEMBLY[(Assembly)]
    ASSEMBLY --> DISPATCH[(Dispatch)]
    ORDER --> COMPLAINT[(Customer complaint)]
```

### Event flow recommended for redesign

```mermaid
flowchart TD
    EVENT[Business event] --> RECORD[Record status change]
    RECORD --> TIMELINE[Order timeline]
    RECORD --> NOTIFY[Notification or alert]
    RECORD --> AUDIT[Audit trail]
    RECORD --> KPI[Reporting metrics]
```

Examples:

- Order approved.
- Material shortage identified.
- Purchase order created.
- Work order released.
- Operation completed.
- Inspection failed.
- CAPA overdue.
- Assembly completed.
- Dispatch completed.
- Complaint closed.

---

## 14. Domain Model

```mermaid
erDiagram
    USER ||--o{ SCREEN_ACCESS : receives
    USER }o--|| ROLE : has
    USER }o--|| DEPARTMENT : belongs_to
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--o{ ORDER_TASK : has
    ORDER ||--o{ ORDER_DOCUMENT : has
    ORDER ||--o{ BOM_REQUIREMENT : creates
    BOM_REQUIREMENT }o--|| ITEM : references
    ITEM ||--o{ INVENTORY_TRANSACTION : has
    BOM_REQUIREMENT ||--o{ SHORTAGE_ACTION : creates
    SHORTAGE_ACTION }o--o| WORK_ORDER : creates
    SHORTAGE_ACTION }o--o| PURCHASE_ORDER : creates
    SHORTAGE_ACTION }o--o| JOB_ORDER : creates
    WORK_ORDER ||--o{ WORK_ORDER_OPERATION : contains
    WORK_ORDER_OPERATION }o--|| ROUTING_OPERATION : uses
    WORK_ORDER_OPERATION }o--|| WORK_CENTER : runs_at
    WORK_ORDER_OPERATION ||--o{ OPERATION_EXECUTION : records
    OPERATION_EXECUTION ||--o{ QUALITY_INSPECTION : produces
    QUALITY_INSPECTION }o--o| NON_CONFORMANCE : creates
    NON_CONFORMANCE ||--o{ CAPA_ACTION : contains
    WORK_ORDER }o--o| ASSEMBLY_ORDER : creates
    ASSEMBLY_ORDER ||--o{ MATERIAL_ISSUE : requires
    ASSEMBLY_ORDER }o--o| DISPATCH : becomes
    ORDER ||--o{ CUSTOMER_COMPLAINT : may_have
    CUSTOMER_COMPLAINT ||--o{ COMPLAINT_ACTION : contains
    CUSTOMER_COMPLAINT ||--o{ CUSTOMER_COMMUNICATION : contains
```

### Data ownership principles

| Data | System owner | Primary consumers |
|---|---|---|
| User and role | Administration | Authentication, sidebar, APIs |
| Department | Administration | Users, navigation, workload |
| Customer order | Sales/order management | All downstream areas |
| BOM | Engineering/planning | Planning, inventory, procurement |
| Item master | Inventory/master data | BOM, stock, procurement, production |
| Inventory balance | Stores/inventory | Planning, BOM, production |
| Routing | Engineering/planning | Work orders, capacity, production |
| Work order | Planning/production | Operations, quality, assembly |
| Inspection result | Quality | Release, NCR, dispatch |
| Assembly record | Assembly | Dispatch |
| Dispatch record | Dispatch | Order closure, customer communication |
| Complaint | Customer service/quality | Investigation, CAPA, management |
| Document | Owning department | Linked business records |

---

## 15. Status and State Requirements

Every major business record should have:

- Status.
- Status history.
- Current owner.
- Department.
- Created date.
- Last updated date.
- Due date where applicable.
- Blocking reason where applicable.
- Next action.

### Recommended status vocabulary

| Domain | Suggested statuses |
|---|---|
| Order | Draft, Submitted, Under Review, Approved, In Progress, On Hold, Completed, Cancelled |
| Task | Pending, In Progress, Blocked, Completed, Cancelled |
| Work order | Draft, Released, In Progress, Paused, Completed, Closed, Cancelled |
| PO | Draft, Submitted, Approved, Partially Received, Fully Received, Closed, Cancelled |
| JO | Draft, Issued, In Process, Returned, Accepted, Closed |
| Inspection | Pending, In Progress, Passed, Failed, On Hold |
| CAPA | Open, Assigned, In Progress, Pending Verification, Verified, Closed |
| Complaint | Registered, Acknowledged, Investigating, Action in Progress, Resolved, Closed |
| Dispatch | Not Ready, Ready, On Hold, Dispatched, Cancelled |

> **Open decision:** The client must approve the final status vocabulary and who can transition each status.

---

## 16. Notifications and Alerts

### Recommended alerts

- New task assigned.
- Approval waiting for user action.
- Approval returned with comments.
- Order overdue.
- Material below minimum.
- Material shortage blocks an order.
- Purchase order delivery overdue.
- Work order operation delayed.
- Capacity overload.
- Quality inspection failed.
- CAPA due or overdue.
- Assembly material missing.
- Dispatch readiness incomplete.
- Complaint response overdue.

### Notification principles

- Every alert should link to the record requiring action.
- Alerts should have severity: informational, warning, urgent.
- Users should not receive alerts for screens they cannot access.
- Alerts should be dismissible but remain available in history.
- Critical alerts should have an owner and due date.

---

## 17. Reporting and KPI Requirements

### Management dashboard

Recommended metrics:

- Open orders.
- Orders by lifecycle stage.
- Overdue orders.
- Orders blocked by approval.
- Material shortages.
- Open work orders.
- Production completion rate.
- Capacity utilization.
- Quality pass rate.
- Open non-conformances.
- Overdue CAPA actions.
- Assembly backlog.
- Dispatch-ready orders.
- Open customer complaints.
- Complaint aging.

### Operational dashboard

Recommended views:

- My tasks due today.
- Department workload.
- Work-center bottlenecks.
- Material issues.
- Inspection queue.
- Assembly queue.
- Dispatch queue.

### KPI definitions must include

- Name.
- Business meaning.
- Formula.
- Data source.
- Refresh frequency.
- Owner.
- Target.
- Warning threshold.

---

## 18. Recommended Redesign Screens

### Phase 1: Foundation

1. Login and session handling.
2. Role-aware home dashboard.
3. My Work page.
4. Unified order list.
5. Unified order detail and timeline.
6. Administration and permissions.

### Phase 2: Planning and materials

1. BOM explorer.
2. Material readiness view.
3. Min-max alerts.
4. Inventory master.
5. Procurement workbench.
6. Work order creation.

### Phase 3: Execution

1. Capacity planner.
2. Production workbench.
3. Operator operation screen.
4. Quality workbench.
5. CAPA workbench.
6. Assembly workbench.
7. Dispatch workbench.

### Phase 4: Service and optimization

1. Complaint workbench.
2. Documents and records.
3. Management dashboards.
4. Notifications center.
5. Audit and reporting.

---

## 19. Proposed Redesign of the Order Detail Page

The order detail page should become the main navigation hub.

```text
Order header
├── Customer and product summary
├── Current status
├── Owner and due date
├── Risk and blockers
└── Next action

Lifecycle timeline
├── Sales
├── Finance
├── Engineering
├── Planning
├── Materials
├── Production
├── Quality
├── Assembly
└── Dispatch

Related work
├── Tasks
├── Documents
├── BOM
├── Shortages
├── Work orders
├── Purchase orders
├── Job orders
├── Inspections
├── Assembly
└── Dispatch

Activity
├── Comments
├── Status history
└── Audit events
```

This reduces the need for users to search across unrelated screens.

---

## 20. Validation Requirements

### Order validation

- Customer is required.
- Product is required.
- Quantity must be positive.
- Required date cannot be invalid.
- Required approval fields must be complete.

### Inventory validation

- Item must exist.
- Quantity must be positive.
- Issue cannot exceed available quantity unless an approved exception exists.
- Location must be valid.

### Procurement validation

- Supplier is required.
- Item and quantity are required.
- Quantity must be positive.
- Source requirement should be linked where applicable.

### Production validation

- Work order must be released before execution.
- Operation must be assigned to a valid work center.
- Completion quantity must be valid.
- Reject quantity cannot exceed processed quantity.

### Quality validation

- Inspection criteria must be present.
- Failed inspection requires reason.
- CAPA closure requires verification.

### Dispatch validation

- Required quality release must be complete.
- Required documents must be present.
- Serial numbers must be recorded where applicable.

---

## 21. Exception Workflows

### Approval returned

```text
Approval returned
  ↓
Reason recorded
  ↓
Assigned owner notified
  ↓
Correction made
  ↓
Resubmitted for approval
```

### Material shortage

```text
Shortage identified
  ↓
Planner selects make, buy, or subcontract
  ↓
WO, PO, or JO created
  ↓
Material received or produced
  ↓
Requirement rechecked
  ↓
Work released
```

### Quality failure

```text
Inspection fails
  ↓
Work placed on hold
  ↓
Non-conformance created
  ↓
Root cause identified
  ↓
Corrective action assigned
  ↓
Verification completed
  ↓
Re-inspection
```

### Complaint escalation

```text
Complaint becomes overdue or high risk
  ↓
Manager alert
  ↓
Owner reassigned or escalated
  ↓
Customer communication updated
  ↓
Resolution confirmed
```

### Capacity overload

```text
Capacity overloaded
  ↓
Planner reviews work-center load
  ↓
Reschedule, split, outsource, or add capacity
  ↓
Plan updated
  ↓
Affected users notified
```

---

## 22. Audit Trail Requirements

Record the following events:

- Login and logout where required by policy.
- User created, changed, disabled.
- Permission assigned or removed.
- Order created or changed.
- Approval submitted, approved, returned, or rejected.
- BOM changed or version selected.
- Shortage identified.
- WO, PO, or JO created.
- Inventory received, issued, transferred, adjusted, or returned.
- Operation started, paused, completed, or rejected.
- Inspection passed, failed, or placed on hold.
- CAPA created, assigned, verified, or closed.
- Assembly started or completed.
- Dispatch released or cancelled.
- Complaint created, updated, escalated, resolved, or closed.
- Document uploaded, versioned, approved, or archived.

Each audit event should contain:

```text
Event type
Record type and ID
User
Timestamp
Old value
New value
Reason or comment
Source screen
```

---

## 23. API and Integration Model

### Non-technical explanation

The screen is the place where the user works. The API is the controlled doorway between the screen and the database. The database stores the official record. Authentication confirms who is using the system, and permissions determine whether that user can perform the requested action.

```mermaid
flowchart LR
    SCREEN[Application screen] --> API[Controlled API doorway]
    API --> AUTH[Who is the user?]
    AUTH --> PERM[Can they perform this action?]
    PERM --> DATABASE[Official business record]
    DATABASE --> API
    API --> SCREEN
```

### Current API families

| API family | Responsibility |
|---|---|
| `/api/auth` | Session and authentication-related actions |
| `/api/orders` | Order records and order lifecycle data |
| `/api/tasks` | Tasks, status, comments, activity, documents |
| `/api/departments` | Department data and department workload |
| `/api/admin` | Users, departments, screen access, configuration |
| `/api/inventory` | Items, lookup data, balances, movement, alerts |
| `/api/bom` | BOM and component requirements |
| `/api/work-orders` | Work orders, operations, execution |
| `/api/purchase-orders` | Purchase order creation and status |
| `/api/job-orders` | Job orders, material issue, vendor return |
| `/api/quality` | Inspections, results, non-conformance, CAPA |
| `/api/assembly` | Assembly orders, issue, progress, completion |
| `/api/dispatch` | Dispatch readiness and completion |
| `/api/complaints` | Customer complaints and updates |
| `/api/documents` | Documents and linked records |
| `/api/reports` | Reporting and metrics where configured |

> The exact endpoint list may grow as the redesign is implemented. The business contract should be defined by behavior, validation, permissions, and data ownership rather than by URL alone.

---

## 24. Migration Strategy

### Phase 0: Confirm business rules

- Confirm lifecycle statuses.
- Confirm roles and department ownership.
- Confirm approval sequence.
- Confirm make/buy/subcontract rules.
- Confirm quality release rules.
- Confirm dispatch prerequisites.
- Confirm complaint closure requirements.

### Phase 1: Data quality and foundation

- Clean duplicate users and departments.
- Confirm item and product identifiers.
- Confirm BOM version rules.
- Confirm routing and work-center data.
- Identify missing historical records.
- Define audit requirements.

### Phase 2: Build the unified shell

- Role-aware home.
- My Work.
- Unified order search.
- Unified order detail.
- Permission administration.

### Phase 3: Migrate operational workbenches

- Planning and materials.
- Procurement.
- Production.
- Quality.
- Assembly.
- Dispatch.
- Complaints.

### Phase 4: Reporting and optimization

- Management dashboards.
- Alerts and notifications.
- KPI reporting.
- Audit reporting.
- Process improvement.

### Migration principles

- Do not delete historical data without an approved archive plan.
- Preserve identifiers where possible.
- Run old and new workflows in parallel during pilot where needed.
- Validate counts and totals after migration.
- Keep a rollback plan for every release.

---

## 25. Testing Strategy

### Functional testing

- Create and update each primary record.
- Validate required fields and invalid inputs.
- Test each status transition.
- Test approval and return paths.
- Test shortage actions.
- Test receipt and inventory updates.
- Test production and quality flows.
- Test complaint closure.

### Permission testing

For every role:

- Confirm visible sidebar links.
- Confirm hidden links cannot be opened directly.
- Confirm API rejects unauthorized actions.
- Confirm department-specific access.
- Confirm owner/admin access.
- Confirm disabled users cannot sign in.

### Data integrity testing

- Order totals and quantities remain consistent.
- BOM requirements calculate correctly.
- Stock balances reconcile with transactions.
- Work order quantities match execution.
- Quality release controls downstream progression.
- Complaint closure requires required milestones.

### User acceptance testing

Each department should test:

1. A normal successful flow.
2. An incomplete record.
3. An overdue record.
4. A rejected or failed record.
5. A correction and resubmission.

### Regression testing

Every release should test:

- Login.
- Sidebar permissions.
- Dashboard load.
- Order creation.
- Inventory lookup and filtering.
- WO/PO/JO creation.
- Quality and assembly transitions.
- Dispatch completion.
- Complaints.

---

## 26. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Unclear status definitions | Different teams interpret progress differently | Approve a status dictionary |
| Poor master data | Incorrect BOM, inventory, and planning results | Data cleanup before migration |
| Permission misconfiguration | Users cannot work or see too much | Permission preview and role test matrix |
| Duplicate records | Conflicting order or item information | Define unique identifiers |
| Incomplete historical data | Reports are unreliable | Mark data confidence and migration cutoff |
| Users bypass workflow | Records become incomplete | Enforce required transitions and APIs |
| Too many alerts | Users ignore important issues | Severity, ownership, and alert rules |
| Scope expansion | Redesign delays | Prioritized roadmap and change control |
| Client terminology differences | Training confusion | Confirm glossary during workshops |

---

## 27. Open Decisions for Product Owner and Client

1. What is the official order lifecycle?
2. Which departments are mandatory for each order type?
3. Who can approve, return, release, hold, and close each record?
4. When should a work order be released?
5. What is the official make/buy/subcontract decision rule?
6. Can negative inventory ever be allowed?
7. What quality checks are mandatory before assembly?
8. What documents are mandatory before dispatch?
9. Which complaint milestones are mandatory for closure?
10. Which notifications are email, in-app, or both?
11. What are the official KPIs and target values?
12. Which records require electronic signatures?
13. What data must be retained, archived, or deleted?
14. Are supplier and customer portals required later?
15. Which screens should be combined in the redesign?
16. Which historical data must be migrated?
17. What are the business calendars, holidays, and working shifts?
18. What is the escalation period for overdue work?

---

## 28. Client Demonstration Narrative

A product owner can present the application in this order:

### Step 1: Start with the order

“Every customer order becomes the central record. The system shows who owns it, what stage it is in, and what must happen next.”

### Step 2: Show approvals

“Sales, finance, engineering, and planning each complete their responsibilities before manufacturing work is released.”

### Step 3: Show material readiness

“The BOM converts the product into component requirements. The system compares those requirements with inventory and highlights shortages.”

### Step 4: Show shortage action

“A planner can create a work order, purchase order, or job order directly from the shortage, carrying the component and quantity into the next screen.”

### Step 5: Show production

“Once the plan and materials are ready, work orders and routing operations guide production execution.”

### Step 6: Show quality

“Quality records the inspection result. Failed work is placed into a corrective-action path rather than silently moving forward.”

### Step 7: Show assembly and dispatch

“After quality release, assembly records material issue and progress. Dispatch verifies documents, accessories, serials, and final readiness.”

### Step 8: Show complaints and management

“Complaints have their own investigation, customer communication, risk, and closure flow. Management can see exceptions and performance across the business.”

### Step 9: Explain permissions

“Users see the work relevant to their role and department, while administrators control access and retain the ability to audit changes.”

---

## 29. Training Plan

### New user training

1. Log in and understand the home page.
2. Find My Work.
3. Search for an order.
4. Understand status and next action.
5. Complete a task or checklist.
6. Add a comment or document.
7. Use alerts and filters.
8. Know when to escalate.

### Department training

Each department should receive:

- Role-specific screen walkthrough.
- Normal workflow example.
- Exception workflow example.
- Required fields and statuses.
- Escalation process.
- Reporting responsibilities.

### Administrator training

- User creation.
- Role and department setup.
- Screen access assignment.
- Checklist configuration.
- Master data maintenance.
- Audit and troubleshooting.

---

## 30. Glossary

| Term | Meaning |
|---|---|
| BOM | Bill of Materials; components required to make a product |
| CAPA | Corrective and Preventive Action |
| GRN | Goods Receipt Note |
| JO | Job Order, usually for subcontracting or vendor processing |
| PO | Purchase Order |
| WO | Work Order for internal production |
| WIP | Work in Progress |
| NCR | Non-Conformance Record |
| UOM | Unit of Measure |
| Routing | Ordered manufacturing operations |
| Work center | Resource or production area where an operation occurs |
| Min level | Minimum desired inventory level |
| Max level | Maximum desired inventory level |
| Screen access | Permission to view or use an application screen |
| Department scope | Organizational area whose work a user can access |
| Inspection release | Quality approval allowing work to continue |
| Traceability | Ability to follow a record and its history through the process |
| Audit trail | History of important changes and actions |

---

## 31. Definition of Done for the Redesign

The redesign is ready for client acceptance when:

- Users can sign in and see an accurate role-based home page.
- Every active order has a visible lifecycle, owner, status, and next action.
- Department approvals are clear and auditable.
- BOM requirements and shortages are understandable.
- WO, PO, and JO creation retains source context.
- Inventory movements reconcile with balances.
- Production progress is visible by operation.
- Failed quality results cannot silently proceed.
- CAPA actions have owners and due dates.
- Assembly and dispatch prerequisites are visible.
- Complaints can be investigated, communicated, resolved, and closed.
- Documents are linked to the records they support.
- Administrators can verify user access.
- APIs enforce permissions independently of the UI.
- Core reporting uses agreed KPI definitions.
- Business users complete UAT for normal and exception flows.

---

## 32. Final Summary

Vithram OS should be redesigned around the customer order and the actions needed to complete it. The most important experience is not a collection of independent screens; it is a connected operational journey:

```text
Customer request
→ Order
→ Approval
→ Planning
→ Material readiness
→ Production
→ Quality
→ Assembly
→ Dispatch
→ Completion
```

Every step should have:

```text
A responsible owner
A clear status
A next action
A due date
A record of evidence
A visible exception path
```

That structure will allow the product owner to explain the application simply to a client, while giving the redesign team enough detail to convert the current system into a clearer, more connected, and more scalable product.
