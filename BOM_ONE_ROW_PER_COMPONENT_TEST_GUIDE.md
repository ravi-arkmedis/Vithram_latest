# Vithram ERP — One Row per Component — Test Guide

## Implemented behavior

- All four BOM editor paths (New, Edit, New Revision, Customized Create/Edit/Revision) share the rule that a resolved Inventory component can appear only once per saved BOM revision.
- `Add Item`: selecting an already-added component highlights its existing row, scrolls to it, focuses its Quantity field, and does not add a second row. Other newly selected components may still be added.
- `Change Item`: cannot change a component into one already represented by another row.
- Save rejects repeated component identity regardless of distinct BOM Line Nos. The previous warning/"Save anyway" bypass was removed.
- Excel/CSV preview resolves active Item Codes to Inventory IDs, flags **every** repeated component row with the Excel row numbers, and disables workbook Save. Import API also rejects duplicates before the atomic import RPC.
- Database trigger blocks duplicate codes/IDs on newly created or modified BOM component arrays; unchanged historical rows are not rewritten. The lock and source revision behavior is unchanged.
- A BOM line Quantity is the total quantity of that component required **for one finished product**. No quantities are automatically summed.

## Deployment

1. Preserve the previous Phase 1 and customized-product changes (included in this package).
2. When ready for the consolidated Supabase deployment, apply pending `204_oc_customized_config_atomic_finalization.sql` and then `205_bom_one_row_per_component.sql` after the already applied `203_bom_phase1_integrity_atomic_import.sql`.
3. Start the updated application code. **Do not test customized OC finalization before 204 is applied.**

## Manual and customized editor tests — NOT RUN

1. New BOM: add Item A once, set line 1 Qty 4. Use Add Item, select Item A again. It must focus line 1 Quantity and never append a duplicate.
2. Add Item: select Item A (already added) together with new Item B. Item A remains one row; Item B gets one new row.
3. Change Item on Item B to Item A. Existing Item A row should be focused; Item B remains unchanged.
4. Edit an unused BOM revision: verify same behavior and saved quantity. Verify previous revision remains unchanged when using New Revision.
5. Customized BOM: verify copied component rows, Add Item and Remove selected are unchanged except duplicates blocked. Source standard BOM is never altered.
6. Attempt duplicate row through a direct API request using different line numbers but the same linked Inventory ID; expect HTTP error, no changes.

## Excel/CSV tests — NOT RUN

1. Import a sheet with Item A twice on different BOM Line Nos. and Item B once. Preview must flag **both** Item A Excel rows, display actual source row numbers and prevent Save of the entire workbook.
2. Correct source workbook: one row for Item A with complete per-product Qty 4; retain Item B; import and reopen. Each Item appears once; quantities and drawing fields are preserved.
3. Try direct import API request with repeated Item IDs, bypassing UI; server must reject before atomic RPC.
4. Ensure a used BOM revision cannot be edited/import-overwritten. Create New Revision instead.

## Existing-data caveat

Existing saved historical BOMs are not migrated or rewritten. A previously saved BOM that contains duplicate components needs Engineering review before saving a new editable revision: consolidation must be explicit, preserving drawing details and intended quantity.

## Verification performed during packaging

TypeScript/TSX transpilation syntax checks for the three modified source files passed. Full dependency build, deployed app tests, Supabase migration execution and acceptance tests have not been run.
