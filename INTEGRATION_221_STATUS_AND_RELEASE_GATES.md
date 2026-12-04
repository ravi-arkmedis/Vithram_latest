# Vithram ERP Update 221 — Exact receipt limits and reconciliation checks

**Status: partial development increment. NOT development complete; NOT deployed or runtime tested.**

## Implemented in this increment
- `scripts/221_grn_claim_integrity_and_stock_reconciliation.sql` checks that the combined quantity of non-draft GRNs linked to **one exact purchase-order source claim** never exceeds the released quantity. Database triggers cover inserts, modifications, deletions, and the GRN header's draft-to-created status change. Competing claims for the same Item are checked separately.
- Read-only `oc_receipt_source_integrity` and `oc_item_source_reconciliation` views expose source over-issue, over-reservation, and differences that need investigation; neither creates a second ledger nor adjusts an Inventory balance.
- Read-only `oc_opening_stock_source_gaps` lists actual opening stock transaction IDs without misrepresenting them as GRNs.
- All prior code and migrations 204–220 are preserved.

## Not yet implemented — must remain open
1. **Physical Opening Stock / Stock Correction reservation and Assembly issue**: the existing transaction requires `inventory_stock_sources.id` (a genuine posted GRN receipt). Opening stock has an `inventory_stock_transactions.id`, not a receipt source, so further design and transactional implementation are required.
2. **Replacement PO for a partially received cancelled claim**: cancelled claim quantity minus exact saved effective GRN receipts must be offered as the single source-linked replacement quantity and validated at release. Current 215 release uses original Stock Need/Customer Shortage quantities and may block rather than support this case.
3. **GRN duplicate Item, different claims**: current `grn_save_receipt` collects items by code. The database safeguard rejects ambiguous claim attribution; the form and atomic save must be extended to accept one row per chosen source claim and persist each ID.
4. **Physical GRN → QC → Stores → Inventory → OC issue/return reconciliation**: read-only views alone do not prove all flow paths work. Source-specific balances and traceability still need controlled database integration tests.

## Deployment and testing
- Apply migrations **204–221 sequentially**, in a **backed-up test Supabase database**, only after validating the prerequisite schema. Migration 203 was previously reported as applied.
- Run `SELECT * FROM public.po_exact_receipt_reconciliation WHERE reconciliation_state <> 'ATTRIBUTED';`
- Run `SELECT * FROM public.po_unattributed_receipts;`
- Run `SELECT * FROM public.oc_receipt_source_integrity WHERE reconciliation_state <> 'MATCHED';`
- Compare item current/reserved/available with Stores receipt sources and opening transactions before trusting any source-level balance.
- Integration tests have **not** been executed: no live Supabase connection or test dataset was used.

## Warning
Do **not** treat Update 221 as the final Vithram BA delivery. Source-sensitive transactions must not be enabled on production merely because a static check or ZIP validation passed.
