# Vithram — Customized Product Master (First View)

## Scope
Added a read-only **Customized Product Master** section immediately after **Product Master** in Master Data. Reads `customized_item_configs` created by saving new customized Product lines in Customer Orders. BOM status is derived from **saved customized BOMs only** in `bom_master` (`bom_kind = customized`) matching the configuration UUID or exact case-insensitive Customized Item ID. This does not count standard source BOMs.

No new product identities, BOMs, mapping records or database migrations are created by this screen. No create/edit/link buttons were added. Existing Product Master remains unchanged.

## Files changed
- `components/screens/MasterDataScreen.tsx`
- `app/api/orders/customized-master/route.ts` (new, authenticated read-only API)

## Database prerequisites
Existing schema scripts `143_oc_quotation_link_and_customized_items.sql` and `195_bom_master_customized_product_bom.sql` must already have been installed in Supabase. Phase 1 script 203 remains applicable. No additional SQL is required for this section.

## Tests to perform
1. Save new customized OC line with a unique Customized Item ID, Description, and source Product. Open Master Data: the new record appears exactly once beneath Product Master, with `BOM not yet created`.
2. Save a new OC using the same existing Customized Item ID (choose saved configuration) and change **only the order-line** Description. Refresh Customized Product Master: same ID appears once with original reusable Description.
3. Open BOM Master, click `Create Customized Product BOM` on the matching standard BOM row, choose the saved Customized Item ID, and save the separate customized BOM. Refresh Master Data: its status becomes `BOM saved`, with no extra manual linking. Verify the standard BOM stayed unchanged.
4. Cancel or fail a customized BOM save for another ID: its status must stay `BOM not yet created`.
5. Check normal Product Master still contains only manually-maintained standard Product records and has not gained the customized ID.
6. Search by Customized Item ID, description and standard Product; refresh data and confirm statuses remain accurate.

## Important limits
- This is source code, not a confirmed live deployment. No Supabase connection or end-to-end browser test was performed in this environment.
- No code was changed to the Customer Order create/reuse logic or customized BOM create logic. Their existing data contracts are used.
