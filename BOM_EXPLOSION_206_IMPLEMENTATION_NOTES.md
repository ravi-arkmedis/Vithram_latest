# Vithram BOM Explosion — OC-line revision selection and unit Assembly Orders

## Baseline
Built from `Vithram_ERP_BOM_Unique_Components_20261129.zip`. Includes Phase 1 and the Product/Customized Product Master and OC finalization updates already in that ZIP.

## New migration (DO NOT RUN UNTIL CONSOLIDATED DEPLOYMENT)
`206_bom_explosion_line_confirmation_unit_assembly.sql`

**Execution order in test Supabase:** 203 already applied, then **204**, **205**, **206**. Back up test data first. 206 deliberately does not overwrite existing `order_bom` records and conservatively backfills only unambiguous single-line, standard-BOM historical orders.

## Implemented code paths
- New `/api/bom/lines` GET: preserves individual OC Product lines and looks up saved revisions by the *exact* finished identity. Customized IDs cannot inherit the standard BOM. Shows missing BOM independently per line.
- `/api/bom/lines/confirm` POST: atomic SQL confirmation; saves the OC ID + zero-based line index + finished-item ID + BOM Master ID + revision + order qty + row snapshot; locks the used master revision. Repeated same confirmation is idempotent; switching a confirmed revision is rejected.
- `/api/bom/lines/assemblies` POST: atomic, retry-safe creation of one durable assembly order per finished unit, with stored linking table and per-unit components (excluding Packing Materials). No inventory transactions are written. Existing Amend OC guard blocks after assembly orders are created.
- New BOM Explosion interface: order selector, separate line selector, candidate revision selection, explicit confirmation, single-level per-component grid, three count cards, consistent Shortage Summary, linked unit order numbers, no Create PO/WO/JO shortcuts, no Regenerate button.
- New OC `/api/orders` creation no longer auto-links/latest-revision-locks or seeds `order_bom` planning rows; only explicit Planning confirmation does so. Existing orders retain their old `order_bom` data.
- Legacy `/api/bom/regenerate` POST returns HTTP 410 instead of destructively rewriting planned rows.

## Critical remaining integration work — NOT COMPLETE
These must be addressed before calling this entire BA package production-ready:
1. **Physical reservation event sourcing:** The GET endpoint reads linked assembly material issue/reservation rows and current Inventory available stock, but no dedicated new OC-line/BOM-line stock reservation write path exists in this increment. Do not treat the Reserved/Issued/Shortage columns as fully reconciled against all legacy Stores transactions or corrections until source-linked reservations and issue forms are implemented and tested. The 'Qty to order' computation net of active linked PO/WO is also **not implemented**.
2. **Customer Shortage selection in normal PO/WO forms:** Must be updated to consume confirmed OC-line component requirements; prior form routes may expect legacy `order_bom` records and may not work for new OCs.
3. **Issue to Assembly:** The new strict source-aware reservation-gated Issue action is **not implemented**; no unsafe free-stock shortcut is offered. This depends on the later BA ISSUE TO ASSEMBLY specification.
4. **Assembly Orders wider list/detail change:** The pasted source explicitly says the full corrected Assembly Orders list/detail block remains unpasted. This increment creates and links unit orders but does not redesign that wider screen.
5. **User authorization:** Authentication is checked. Confirm/create operations still need a verified Planning permission role check and deployment-time row-level authorization audit.
6. **OC amendments after BOM confirmation:** Amendment safeguards for changing an already-confirmed OC Product line need a controlled policy; production-use Amend OC blocking occurs after Assembly Order creation as specified.
7. **Legacy multi-line orders:** Migration doesn't invent missing line identities for ambiguous historical `order_bom` headers. Those must be reviewed and explicitly confirmed.

## Test checklist (Not run)
1. Standard OC with two lines: each selects its own BOM; no cross-line leakage; repeated same finished code remains distinct.
2. Customized OC line without custom BOM: “BOM not yet available”; cannot confirm; cannot silently use source standard BOM.
3. One revision: opening preview does not lock it; leaving/reopening still Unconfirmed. Confirm explicitly and reopen Confirmed.
4. Several revisions: choose older rev, confirm; new rev saved later doesn't switch existing OC.
5. Confirmed row: Req = BOM qty × saved OC line qty. Card totals count components, not units. Preview does not cause DB changes.
6. Confirmed quantity-3 line: Create Assembly Orders → Cancel: no rows; Confirm → three saved one-unit orders, no inventory mutation. Repeat: same three.
7. Packing Material: visible in BOM planning but excluded from per-unit assembly component requirements.
8. Verify historical single-line orders against existing `order_bom` and actual saved revision after migration.
9. Verify after refresh no extra orders, changes to confirmed BOM, stock ledger or reservations.
10. Security, stock corrections, PO/WO coverage, reservation and actual assembly issue integration: **not run / not complete**.

## Verification performed
- Transpilation syntax diagnostics for updated TypeScript/TSX files.
- ZIP integrity check.
- No live Supabase migration execution, application runtime, integration or accounting test.
