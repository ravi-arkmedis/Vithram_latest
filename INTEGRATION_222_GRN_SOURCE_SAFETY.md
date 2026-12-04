# Update 222 — Exact PO claim receipt safety

## Implemented
- Added `checkPoReceiptSourceSafety` in `lib/grn-receipts.ts`.
- For Customer Shortage and Stock Replenishment POs, require actual saved PO source claims before the legacy GRN save path may proceed.
- Detect multiple claims for the same Inventory Item, including the case where two different OC product/BOM lines need the identical component. Block Draft/Create/Amend rather than combine and misattribute these requirements under one Item Code.
- Return the specific blocked item code to the GRN page and surface a clear warning before the operator attempts to save.
- Fail closed when the claim lookup fails. Direct/Manual PO flow is unchanged.
- Five isolated JavaScript checks pass for eligibility, duplicate item, missing claims, manual PO and lookup failure. TypeScript syntax parsing of three changed files passed.

## Still unimplemented — do not treat as acceptance-passed
1. A claim-aware GRN transaction and UI able to receive the same Inventory Item on **separate PO-claim rows**, preserving each claim ID through GRN, QC and Stores stock sources.
2. Opening Stock and Stock Correction source reservations and issues (these use actual Inventory transaction IDs, not the GRN receipt-source table).
3. Replacement PO after partial receipt/cancellation using the remaining exact claimed balance.
4. End-to-end Inventory reconciliation with saved Supabase records, including GRN, QC, Stores posting, OC reservations, unit issues and corrections.

## Deployment
- Update 222 adds no migration of its own. Historical migrations 204–221 remain pending, with 203 previously reported executed.
- Do not deploy GRN receiving changes without running all applicable prior migrations in a backed-up **test** database first.
- Full build / Supabase runtime / end-to-end tests were not executed in this environment.
