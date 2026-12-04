# OC Customized Product Master — Finalization Change (29 November 2026)

## Purpose
The reusable customized-product identity must be created only when the final **Create Order** transaction succeeds, never during draft auto-save or quotation-to-OC preparation. One saved Item ID stays reusable; later OC line descriptions can differ without changing the master.

## Changed files
- `app/api/orders/route.ts`: adds stricter source standard Product check for reused identities; replaces sequential OC insert + best-effort customized master insert with one database RPC. On successful final save the OC line now stores the `customConfigId` of its newly created master record.
- `scripts/204_oc_customized_config_atomic_finalization.sql`: transactional function with validated source Product, saved first description, unique reusable identity, and explicit service-role-only execution.

## Prerequisites
1. Back up TEST Supabase database.
2. Apply existing script `143_oc_quotation_link_and_customized_item_configs.sql` (or equivalent 143 file) if not yet installed.
3. In Supabase **SQL Editor**, run `scripts/204_oc_customized_config_atomic_finalization.sql`.
4. Deploy/run this ZIP's application code. Do not deploy the code before migration 204, because **all new Customer Orders** now call this function.
5. Use a test database. Do not use real customer orders for negative tests.

## Acceptance checks — NOT RUN

### Test 1 — Draft vs final save
- Open manual New OC, choose a standard Product and configure a NEW Customized Item ID `CUST-TEST29-A` with description `Special Test Pump`.
- Allow auto-save; Resume the draft. Check Customized Product Master. Expected: **no record** yet.
- Click **Create Order**, complete valid fields. Expected: finalized OC and exactly one customized master record. Both must have the same ID and source standard Product. BOM not required; standard Product Master unchanged.
- Reopen the OC line and inspect `customConfigId` if available in API/database.

### Test 2 — Quotation preparation and invalid final save
- Open a quotation-to-OC form with a NEW customized ID. Auto-save without finalizing. Expected: no master record and no OC.
- Force a controlled invalid final save (e.g. invalid amount or duplicate OC number). Expected: no new OC or customized master record; draft still present.
- Correct inputs; finalize. Expected: one master record and OC, quotation remains unchanged except for its normal existing OC link.

### Test 3 — Reuse
- Create a second OC, select existing `CUST-TEST29-A` from configuration selection (not type it as new). Change order Description/Qty/Price. Finalize.
- Expected: both OC lines link to the **same** configuration ID; master Description and standard source remain from the **first** OC; the second OC retains its own order-specific wording and amounts.
- Attempt to type existing ID as a *new* ID. Expected: rejection.

### Test 4 — Database transaction rollback
- Using a TEST-only controlled conflict (e.g. duplicate customized ID in concurrent save), verify a configuration insert failure rolls back its OC insertion as well. This cannot be fully established from form validation alone.

## Scope limits
- No draft autosave code, quotation GET, or standard Product Master creation rules were modified.
- No customized BOM is created by Customer Order. BOM linking remains in BOM Master.
- The system continues seeding checklist/BOM planning AFTER the final transaction as it did before; those downstream tasks are intentionally non-blocking and are not within the OC+master atomic transaction.
- Existing OC amendment route was not changed by this package; this requirement specifically targets **Create Order**.
- No live tests were executed; TypeScript syntax and ZIP integrity checked only.
