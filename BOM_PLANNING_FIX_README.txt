VITHRAM ERP — BOM PLANNING FIX (22 NOV 2026)
Source: Vithram_Nov13_Advanced_FlashReports_Integrated (1).zip

CHANGED
1. app/api/orders/route.ts
   - New Customer Order BOM lines use their linked BOM Master revision rows.
   - Removes the old physical inventory subtraction performed during order creation.
2. app/api/bom/regenerate/route.ts
   - Regeneration uses the saved BOM Master revision pinned on the Customer Order.
   - Removes physical inventory subtraction.
   - Validates BOM rows/items before deleting existing planned rows.
   - Returns an error instead of silently clearing when no component rows are available.
3. lib/order-bom-planning.ts (new)
   - Shared saved-BOM quantity resolution and shortage computation.
   - Legacy product mapping remains a fallback ONLY when no BOM Master exists.
   - Avoids stock writes and treats outsourced Production as to_be_built.
4. tests/bom-planning-regression.cjs (new)
   - Regression tests for order qty 2 x BOM qty 5, available 2, shortage 8.

NOT CHANGED
- Existing data, Supabase schema, stock transaction history, QC, GRN, JO, WO,
  Flash Reports, and other application features.

IMPORTANT DEPLOYMENT/TEST CAUTIONS
- This code patch does not automatically restore any existing incorrectly deducted inventory.
  Reconcile TEST26-SHAFT-001's +2 opening-stock movement against its current stock
  using a controlled stock correction after confirming the deployed version and ledger.
- Test both creation of a NEW Customer Order and regeneration of an EXISTING Order BOM.
- The Supabase service calls that delete/reinsert order_bom_items are not one atomic
  database transaction. Concurrent regeneration and mid-write failures still need
  a database RPC/transaction hardening follow-up if the app is used under load.
- BOM Master rows are the source for the selected product component requirements;
  legacy inventory parent_id hierarchy is NOT inferred as additional BOM components
  when a saved BOM Master is present.
- No production database or running application was accessed during testing.
- TypeScript syntax validation and isolated regression tests passed.
- Full next build was not run because node_modules were not provided in the archive.
