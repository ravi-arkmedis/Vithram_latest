# Vithram ERP — Development Increment 218: Safe Cancellation & Source-Claim History

## Scope implemented in code
- Source-linked PO cancellations now call `cancel_source_linked_purchase_order` from the existing status endpoint. The database locks the PO and its source claims; records the actor, reason, original quantity, actual effective non-Draft GRN receipts and unfulfilled balance; cancels every claim and the PO together. It does **not** change GRN, QC or Inventory balances.
- Source-linked WO cancellations now call `cancel_source_linked_work_order` from the existing Work Order actions endpoint after its usual lifecycle-capability check. The database rechecks that no Stores material issue or JO exists and then atomically changes WO status, source claims and need history. No stock mutation.
- On cancellation, a linked Min Max Stock Need returns to *Awaiting order*, retaining historical claim and cancellation events. A zero-receipt source can be manually reordered through the original release validation; draft is never an active claim.
- A database trigger blocks replacing a cancelled PO-linked source with physical receipts, because the older release function would otherwise claim its original full quantity. This is intentionally a safety restriction, **not** completed partial-receipt replacement functionality.

## Remaining BA work (not implemented / blocked)
1. Receipt attribution where distinct OC/BOM needs refer to the same Item on one PO; existing GRN line uses Item Code but not source claim ID. No source-key backfill or inferred mapping performed.
2. **Partial receipt replacement**: exact line-level GRN attribution and release of *only* still-unfulfilled balance remain blocked by the trigger; full zero-receipt replacement remains possible.
3. Opening Stock and source-aware Stock Correction as eligible OC reservation sources: existing `inventory_stock_sources` requires an actual GRN and Stores receipt, so this increment does not create imaginary GRN/heat references.
4. Inventory/GRN/QC/Stores/JO and per-unit stock reconciliations require a database with actual transactions. Not run.
5. Application end-to-end acceptance, role/permission audit and historical Assembly links: Not run.

## Deployment
- Requires all prior migrations through **217**. New migration: `scripts/218_source_linked_order_cancellation.sql`.
- Execute against a backed-up **test** Supabase database. Do not run pending migrations on production.
- Recheck old Work Order cancellation and Purchase Order cancellation permission matrices.

## Controlled test cases
- Released stock-need PO, no GRN: cancel with reason; check PO Cancelled, claim Cancelled, Stock Need Awaiting order and one cancellation event. Retry must be idempotent. Create a replacement only after checking eligibility.
- Released PO with one Item and effective GRN of 4/10: cancel; retain GRN and report 6 unfulfilled. The attempted replacement must **fail safely** until balance-aware ordering is available.
- Released PO with two needs sharing an Item and at least one actual GRN: cancel must block, not guess which need received what.
- Released WO before Stores/JO: cancellation releases claim and preserves reason/history. After any Stores material issue or JO: cancellation must reject without partial state changes.
- Cross-check Inventory Current/Reserved/Available and Stock History before and after cancellation: cancellation must cause no movement.

## Verification performed
- Modified API TypeScript files parsed with globally installed TypeScript; no syntax diagnostics.
- No Supabase database connected; SQL migration and actual business-flow tests **not run**.
