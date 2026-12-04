# Product Master — BOM status column (29 November 2026)

## Changes

- Existing **Master Data → Product Master** includes a read-only **BOM** column immediately after the Product Master Revision column.
- **BOM saved** appears only where `bom_master.bom_kind = 'standard'` and `bom_master.product_id = product_master.id` for a persisted BOM record.
- Otherwise, **BOM not yet created**.
- Product name, Product Family, Product Master Revision, and customized BOMs do not affect this status.
- No extra Create BOM, Link BOM, or Edit Product BOM controls were introduced.
- `GET /api/admin/products` now returns `bom_saved` per product. Its BOM lookup is paginated; it reports an error rather than falsely displaying no BOM if the lookup fails.
- Refresh on Product Master reloads status after any BOM is saved. No DB migration is needed with the existing schema from script 195.

## Acceptance test (manual; NOT RUN)

1. Open Master Data. `TEST29-PUMP`, which has a saved standard BOM, should display **BOM saved**. A newly saved standard Product with no BOM should display **BOM not yet created**.
2. Create a standard BOM manually for the second Product, return to Master Data, click Product Master Refresh, and verify only that Product's status updates.
3. Repeat for a third standard Product via Excel import. Verify only the matching Product ID's status changes.
4. Open New BOM for a Product without a BOM and Cancel; verify its status remains unchanged.
5. Attempt an invalid BOM save, then refresh Product Master; the status must still read **BOM not yet created**.
6. Open Edit Product. Confirm no BOM-assignment controls were added and the Product Master Revision still means Product Revision, not BOM Rev No.
7. If customized BOMs exist, confirm a customized-only BOM does not mark its source standard Product as having a standard BOM.

## Scope and verification

- Source-file TypeScript/TSX syntax checked; full Next.js build not run because project dependencies are not installed in the provided source tree.
- Live Supabase verification and acceptance tests remain to be completed by the user.
- This package builds on **Vithram_ERP_Customized_Product_Master_First_View_20261129.zip** and retains Phase 1 and the Customized Product Master first view.
