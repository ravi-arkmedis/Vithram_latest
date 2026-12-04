# Assembly Order — Customer Order Auto-fill (23 Nov 2026)

Based on Vithram_BOM_Summary_Fixed_GRN_Routing_Patched.zip. Retains its GRN routing/BOM changes.

## Changes
- `app/dashboard/assembly/assembly-orders/page.tsx`: customer order selection; product selection for orders with multiple product BOMs; auto customer/product/quantity/UOM/delivery date; all components and live stock readiness; auto Assembly Order numbering; editable priority/team/notes.
- `app/api/assembly/customer-order-preview/route.ts` (new): authenticated read-only source-of-truth preview from `orders`, `order_bom`, `order_bom_items` and `inventory_items`.
- `lib/assembly-order-preview.ts` (new): shared server logic; uses the Customer Order BOM snapshot rather than latest BOM Master revision. Never writes inventory.
- `app/api/assembly/route.ts`: optional new order-driven creation path, ignoring client-supplied customer/product/quantity/BOM data, revalidating readiness, blocking duplicate coverage and persisting `sub_components` for the existing Assembly Material Issue screen. Legacy creation callers unchanged.

## Database
No new SQL or migrations required **for this Assembly Order UI change** if existing 031/035 Assembly and 015 BOM migrations are already installed. The previous GRN Fix 200 SQL is still separately required for that prior GRN fix, if not installed.

## Acceptance test
1. Ensure customer order `OC_22nd Nov` has its frozen `order_bom` and `order_bom_items`, and 10 shafts available in Inventory Master.
2. Assembly → Assembly Orders → Create. Select `OC_22nd Nov`; select `Prod_Nov22_test` if needed.
3. Verify customer `RK_test`, assembly qty 2, component `TEST26-SHAFT-001` qty per product 5, required 10, available 10, shortage 0.
4. Click Create once; new Assembly Order must have product details and `sub_components` matching the BOM, and material issue screen must show 10 shafts planned. It MUST NOT deduct stock just by creating the order.
5. Reopen Create for the same OC/product: duplicate full-quantity assembly should be blocked.
6. Negative test: if component stock is insufficient, Create must be blocked.

## Limitations / next issue
- The existing `assembly/material-issue` POST endpoint is a distinct workflow and was NOT altered here; audit that it posts inventory movements and prevents repeated issues before confirming material issue.
- A rare race between two simultaneous create requests may need a database-level uniqueness/idempotency constraint for production-grade enforcement. This patch checks existing orders on the server but does not add an index.
- Verified by TypeScript syntax transpilation of changed files. Full `tsc`/build was not executable in the provided archive because `node_modules` is absent; install dependencies and run the project's build in Replit.
- Preview requires a saved Customer Order BOM; it never silently substitutes a current/changed BOM Master.
