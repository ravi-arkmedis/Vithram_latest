# Vithram ERP — BOM Phase 1: Integrity & Revision Safety

**Baseline:** `Vithram_ERP_Product_Testing_Add_Reading_Fixed_20261125(1).zip`.
**Scope:** BOM data integrity, OC-linked revision protection, atomic Excel import, authoritative Product/Inventory validation.
**No production database changes were executed during preparation of this ZIP.**

## Deployment order (important)

1. **Backup the current Supabase database** and keep your current deployed code/ZIP for rollback. Test on the backup/staging project first.
2. In Supabase SQL Editor, verify the prerequisites are present: `bom_master`, `product_master`, `inventory_items`, `order_bom`, `bom_master.locked_by_oc`, `order_bom.bom_master_id`, and migration 195 if customized BOMs are being used.
3. Execute **`scripts/203_bom_phase1_integrity_atomic_import.sql`** once. It creates a lock-protection trigger and an atomic import RPC. It does not update old BOM records.
4. Deploy this updated codebase with your existing environment configuration. **Do not deploy code before migration 203** if Excel imports must remain available: the new import path correctly fails closed until the RPC exists.
5. Perform controlled test cases below using test-only product/order records.

## Implemented changes

- New BOM, Edit BOM and customized BOM already share Inventory validation (`lib/bom-master-server.ts`). BOM component identities and UOM are re-read from active Inventory, not accepted from user typing. Now also reject `Infinity` quantities.
- Create/Edit API now strictly requires real Date and Rev Date values; both must be valid calendar dates.
- Editing standard BOM no longer substitutes an arbitrary client-supplied Product ID if its saved linked Product is missing. Old incomplete records must be corrected via controlled data repair or a new linked revision, rather than silently reassigned by editing.
- Existing standard revision cannot silently acquire/change its Rev No during Edit. New BOM/New Revision still obtain system-assigned numeric revisions.
- Edit/Delete requests filter for unlocked BOMs at update/delete time, not only pre-check. Migration 203 adds a DB-level trigger blocking changes/deletions to an OC-used revision, even if an app caller bypasses those APIs.
- OC BOM lookup uses the exact `product_id`, instead of an OR with `product_code` which might select a mislinked legacy BOM. The latest created revision is selected. Older Product-Code-only BOMs should be linked explicitly in Product Master before OC use.
- Multi-sheet Excel import now invokes `bom_import_atomic` in one Postgres transaction; if any sheet fails, *every sheet in that workbook rolls back*. It retains full API-side per-sheet Inventory and Product validation and retries neither partial inserts nor compensating deletes.

## Controlled acceptance tests

| # | Test | Expected result |
|---|---|---|
| 1 | New standard BOM with blank Date | Save blocked; `Date is required.` |
| 2 | New standard BOM with blank Rev Date or impossible date | Save blocked; useful validation error |
| 3 | Edit an unused standard BOM with valid dates and active inventory item | Same Product ID/Rev No remains; edit saved |
| 4 | New BOM using unknown/inactive Inventory item, mismatched Item Code or UOM, or zero/nonfinite quantity | Save blocked; no partial BOM rows |
| 5 | Create first BOM for Product then New Revision | System numbers start `00`, then `01` |
| 6 | Create OC using a BOM, then attempt Edit/Delete that adopted revision (via UI and API) | Both refused; older OC continues to use same `bom_master_id`/Rev No |
| 7 | Create new revision after OC has used old revision | New revision saves; old one unchanged; new OC can use new revision |
| 8 | Import valid workbook containing several sheets | Every BOM saves, Product/Inventory links and Revs are correct |
| 9 | Import workbook where second sheet contains invalid UOM/unknown Item Code | Entire workbook rejected in validation; zero saved |
| 10 | Force a DB-level failure on a later sheet after an earlier sheet would insert (e.g. controlled RLS/constraint test) | Entire transaction rolls back; zero BOMs saved |
| 11 | Try saving with body Product Code/Name changed, Item Name/Material/UOM changed | Saved values are fetched from Product/Inventory Master; conflicting Item Code/UOM rejected |
| 12 | Existing customized BOM edit | Existing customized identity/revision preserved; dates and Inventory rules applied |

## Important limits / follow-up

- Build/runtime tests have **not** been executed against your Supabase. Only offline TypeScript syntax checks were completed; this ZIP has no `node_modules`.
- Database trigger protection works **only after migration 203**. Test on staging before production.
- OC BOM generation in existing code is deliberately *non-blocking* when planning fails; this Phase 1 change does **not** redesign Order Creation as a single transaction.
- The original source's standard create/revision numbering uses a read-then-insert with a unique-index retry. Multi-sheet imports are atomic, but manual revision creation is not yet a fully database-serialized assignment; concurrent manual writes should be included in later load testing.
- Legacy BOMs with `product_id = NULL` will no longer be silently treated as a Product's BOM by new OCs. Review and link legacy records in a controlled migration if needed.
- The BA's populated Excel **re-import editing of the *same unused revision*** is outside this safety patch; the current import API creates fresh revisions. Test and implement this separate workflow after Phase 1 safety tests if required.
- Customized Product Master, Product Master BOM-status display, and UI/PDF polish remain in later phases.
