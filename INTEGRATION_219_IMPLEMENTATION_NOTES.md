# Update 219 — GRN exact PO-need traceability (partial completion of remaining BA work)

Added `scripts/219_grn_exact_po_need_attribution.sql`: a source-claim identifier for saved GRN item lines, automatic attribution only if uniquely provable from the exact PO/Item, explicit rejection of ambiguous same-Item PO receipts, a read-only reconciliation view and an unattributed historical receipt view. Stores receipt now checks attribution before stock posting. GRN creation passes an explicit `po_source_claim_id` when supplied. Historical records are not overwritten.

**Pending:** the GRN user interface must present the exact claim choice when one PO has multiple needs for the same Item; currently ambiguous saving is deliberately blocked. Source-aware replacement PO quantity and release, Opening Stock/Stock Correction reservations, and live end-to-end Inventory reconciliation remain unimplemented. The new view is a diagnostic, not proof of reconciled balances.

**Testing:** only static parsing and archive integrity performed. Apply in test DB after 218. Do not deploy this alone to production.
