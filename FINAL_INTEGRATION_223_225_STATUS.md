# Vithram ERP — remaining integration phase (223–225)

## Implemented in this increment

- **223 — Exact PO claim GRN lines:** separate receipt entry for multiple confirmed source needs that share the same Item, keyed by actual purchase-order source claim. GRN Draft/Create/Amend goes through the original atomic save RPC, now amended to persist `po_source_claim_id` on each row. Per-claim receipt limits are rechecked inside the transaction. GRN QC and Stores records still use each specific `grn_line_items.id`.
- **224 — Partial-receipt replacement PO:** Purchase selectors subtract quantities from saved cancelled-order events and show only remaining quantities. Release revalidates the exact saved need, original quantity, previous received balance and competing active claims within the database transaction. Cancelled orders remain in history.
- **225 — Read-only PO/GRN/Stores trace:** shows received, accepted, posted and source identities per exact PO source claim / GRN line; flags over-posting and Item mismatch without altering stock.

## Important remaining work and risks — not completed

- **Opening Stock and Stock Correction as OC Assembly reservation/issue sources.** The current physical issue model still requires a real `inventory_stock_sources` row backed by a GRN and Stores transaction. Opening Stock is tracked in `inventory_stock_transactions`; correction allocations may be assigned to an Item-wide opening pool. Reusing the GRN table with invented IDs is unsafe. Needs a separate transaction-source allocation and atomic Issue/Correct pathway.
- **Verified reconciliation through live QC and Stores:** The original QC and Stores rows retain the GRN line ID, and the new read-only view traces it to the original PO claim. But database execution and actual GRN→QC→Stores scenarios have not been performed; no claim of end-to-end reconciliation is made.
- **Full cross-module reconciliation:** The existing read-only views from 221 and new 225 provide detection, not proof of balance consistency. Controlled posted source transactions must be tested in Supabase.
- **Historical unattributed receipts:** still explicitly blocked rather than guessed. Manual reconciliation is required for affected old rows before replacement.

## Preconditions and test gates

- Migration 203 reported applied previously; 204–225 are pending. 222 is code-only and has no migration. Apply in ascending order to a backed-up TEST Supabase database only.
- Verify original migrations 120, 158, 159, 200, 201, 202 are installed before the dependent migrations.
- Test GRN same-Item PO with two different source claims and a partial receipt on just one claim.
- Test a cancelled PO of 10 with 4 created receipts: replacement Draft must offer only 6, and competing/stale release must fail.
- Verify source IDs remain on GRN lines, QC results and posted Stores transaction records.
- Verify source and Item stock totals after Reserve, Issue and Correction using saved events. Never infer missing Opening Stock origin as a GRN.

**Verification in the working container:** TypeScript syntax and one mocked same-Item GRN claim separation test were run. No Supabase SQL execution or application end-to-end acceptance test has been performed. This is not a final production release.
