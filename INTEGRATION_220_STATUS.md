# Integration Update 220 — exact receipt attribution and cancellation repair

## Implemented in this increment

- `scripts/220_po_exact_receipt_cancellation_repair.sql` replaces the cancellation function from Migration 218. It measures real GRN receipts by the exact persisted `po_source_claim_id` introduced in 219, instead of aggregating same-Item receipts once for every need. Multiple need claims for the same Item may therefore remain distinct.
- The revised cancellation function blocks if any saved non-Draft GRN line for that Item is unattributed, or if an existing header-only GRN lacks receipt-line records. It preserves all-or-nothing cancellation and existing order/claim history.
- Read-only `po_exact_receipt_reconciliation` displays each claim's ordered, received and remaining figures and flags unattributed same-Item receipts or overreceipts.
- No historical receipt/source identity is fabricated, no inventory stock is posted, and no existing balances are rewritten by this migration.

## NOT completed (do not certify or release)

1. The GRN form still aggregates repeated PO Item Codes into one row. An explicit one-need-per-receipt-line selection with atomic per-claim caps is needed before receiving a PO with multiple needs for the same Item can be supported safely. Migration 219 rejects ambiguous receipts instead of assigning them silently.
2. Cancelled PO replacement for ONLY the exact unfulfilled amount is not implemented. Migration 218 still intentionally prevents previously received quantities from being reordered as a full source need. The PO Draft form, release function and source-claim quantity calculations must be changed together.
3. Opening Stock and source-unallocated Stock Correction are genuine Inventory stock transactions, but existing `inventory_stock_sources` mandates actual GRN/Stores receipt foreign keys. This increment deliberately does not create fictional GRN references or allocate them to Assembly. A separate non-GRN source model and corresponding atomic reserve/issue/correct transactions are needed.
4. Full live end-to-end receipt/QC/Stores/WO/JO/Assembly/Inventory reconciliation is **not run**: no connected test Supabase database or saved fixture was used. Passing static checks cannot prove transactional balances.

## Migration deployment

203 was previously executed according to user. 204–219 are pending. Apply 220 AFTER 219, on a backed-up test database, only once all connected changes are ready for testing. Read the SQL and investigate diagnostic views before enabling physical transactions. Existing BA tests remain not run.
