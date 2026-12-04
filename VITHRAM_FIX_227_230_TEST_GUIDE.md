# Vithram ERP — Local UAT release 227–230

**Test release; not production-approved. No SQL has been executed.**

## Installation

1. Back up the intended **test** Supabase database. Confirm migrations through 226 are present, including 214 and 216.
2. Copy the included application files to matching relative paths in your **local** project. Do not delete unrelated files.
3. If **none** of 227, 228, or 229 was executed, run `scripts/227_228_229_230_CONSOLIDATED_LOCAL_TEST.sql` **once** in the backed-up test database.
4. If 227–229 already ran successfully, run **only** `scripts/230_assembly_reduction_only_correction.sql`. If partially applied, stop and verify migration state before execution; do not blindly re-run combined SQL.
5. Restart the local Next.js app, clear stale UI, and use a dedicated test OC and units.
6. **Do not deploy to Utho** until all checks below pass, including normal JO receipts and stock/ledger reconciliation.

## Assembly changes (230)

* `Assembly Orders` list/detail: **Completed** has green text/badge; **Not completed** has a neutral badge.
* Saved issue history: displays `Opening Stock` or the actual saved `GRN-...` reference, the source-specific issue quantity and the saved issuer's display name. Missing historical linkage remains `Source not traceable`, never guessed.
* Completion `By` shows the saved completing user's profile name (not viewer).
* Correct Assembly Issue is removed from Assembly Orders View; the original and correction history remain read-only. Correction history shows source, before, after, returned qty, reason, actor and timestamp.
* BOM Explosion → Component Details → Correct Assembly Issue: choose an eligible incomplete Assembly Order's saved issue, enter a **lower** effective quantity for the SAME source, and provide a Reason. Increases and source replacement are rejected at the API and database. Later material handovers are separate new `Issue to Assembly` transactions.
* Inventory Master → Stock History: `issue_to_assembly` event displays **Issue to Assembly**, while `stock_correction` retains **Stock Correction**. Historical unlinked stock corrections are not reclassified by guesswork.

## UAT tests

1. Open ASM-2026-0006 original Opening Stock issue. It must read **Opening Stock**, exact 1 No., without a new movement. Open multi-source ASM-2026-0008: `Opening Stock — 1 No.` plus `GRN-2026-00035 — 1 No.`; total issued still 2, remaining 0.
2. Issue as User A; complete as User B; reopen as User C. `Actor` is A and `By` is B; saved timestamps are unchanged.
3. Completed/Not completed badges work consistently in list and detail.
4. Open inventory stock history for Component B. The saved `issue_to_assembly` event must read `Issue to Assembly`. Genuine `stock_correction` remains separately labeled. If legacy entry lacks linkage, report it—do not relabel blindly.
5. Isolated incomplete unit: require 2 Nos, issue 2 from one reserved source. Physically return 1, then BOM Explosion correction 2→1 with Reason. Current +1, Reserved +1, Available unchanged. Reopen issue and correction audit; effective Issued=1, Remaining=1, BOM Issued decreases 1, BOM Reserved increases 1, Shortage unchanged.
6. Attempt 1→2 increase, change original source, repeated same request and correcting completed/cancelled unit: all must be blocked/no second inventory movement. Later issue the returned 1 as a **new** Issue to Assembly and verify quantities once.
7. Rerun 227–229 UAT: rework GRN, invoice-number duplicate checks, Debit Note QC IST date, customer shortage and stock source tests, plus normal PO/JO receipt regression.

## Known limitations / verification gates

* Source references and actor names depend on immutable saved source links and existing `profiles` records. Missing historical records are not fabricated.
* No live Supabase database was available to execute the atomic SQL function or replay production UAT records. Only syntax and static source inspection have been performed.
* The final acceptance requires database save, inventory reconciliation, duplicate/retry simulation, and a clean local build before any production promotion.
