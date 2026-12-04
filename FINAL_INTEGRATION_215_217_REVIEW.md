# Vithram ERP — Development increments 215–217 (test deployment pending)

**Baseline:** 214. **New migrations:** 215, 216, 217. These build on migrations 204–214, none of which has been executed in this environment. Migration 203 was previously reported as executed by the user. **No end-to-end database tests or live stock movements have been run.**

## Increment 215 — Purchase Orders
- Customer Shortage: the exact Planning-approved component need(s) selected in Section 2 create separate source-linked PO Item rows. The saved Item and full quantity are locked; Purchase enters Rate, GST and Delivery Date per row. Deselecting a need removes only its linked row; changing OC clears previous selections.
- Stock Replenishment: selects one eligible confirmed Purchase Stock Need and creates one source-linked PO Item. Draft saves the source and commercial fields without claiming stock or supply.
- `release_source_linked_purchase_order` locks the PO and each source need and validates exact OC, source identity, Item, UOM, full quantity, positive rate, current physical shortage or Stock Need quantity, and existing claims. Claims and release are all-or-nothing. Supplier remains PO-specific. No GRN/QC/Stores/stock mutation at release.
- `purchase_order_source_claims` records the exact released source. `min_max_stock_needs` changes to Linked on valid Stock Replenishment PO release.
- Inaccurate or stale saved Drafts are rejected at Release, not silently corrected.

## Increment 216 — Correct Assembly Issue and Inventory audit
- One-unit Assembly View has a **Correct Assembly Issue** dialog for source-verified issues on incomplete units. Correction requires original issue, latest version, actual sources and quantities (including zero), and a Reason.
- Original `assembly_material_issues` / `oc_assembly_source_issues` records are retained. `oc_assembly_effective_sources` tracks current actual allocations and immutable `oc_assembly_issue_corrections` tracks corrections.
- Database checks exactly the same unit/OC/BOM component, UOM, reserved source, per-unit requirement and other issues; locks rows, rejects stale versions and duplicate submissions. Correcting sources without changing total quantity does not change Item-wide Current, Reserved or Available.
- Both BOM reserved/issued and unit completion now consume corrected quantities; `complete_confirmed_unit_assembly` still requires every non-packing component fully issued and does not move stock.
- `oc_assembly_stock_events` appends OC reservation, issue and correction stock effects, and Inventory Stock History reads this append-only record; it is **not** a second stock balance.
- The existing receipt-source selector accepts real posted GRN/heat sources. Opening Stock and transaction-backed Stock Correction sources still need a separately verified source representation; this package intentionally does not invent them.

## Increment 217 — Work Orders
- Explicit Customer Shortage and Stock Order selectors show Planning-confirmed saved needs and their OC/BOM or Stock Need identity, only for valid Production fulfillment methods.
- Saved Drafts retain `customer_shortage_need_id` or `stock_need_id`; source component and full quantity fill read-only fields. Direct / Manual work remains separate. Routing, operations, materials and normal planning rules are still derived from their authoritative existing modules.
- `release_source_linked_work_order` validates source, exact Item/quantity/UOM, current confirmation and physical shortage, routing, material plan, owner/dates and active claims in one database transaction. It records a distinct claim; no JO or stock movement occurs upon release.
- For source-linked WO creation or update, a failed release **retains a Draft** and does not create an active claim. Source lookup is a selection, not an automatic release.
- Min Max Review displays only an exact released linked PO/WO, with PO receipts from effective created GRNs and WO completed quantity from Work Order. An unrelated same-Item PO/WO is never treated as the need's order.

## Still incomplete / requiring further development
1. Eligible Opening Stock and source-aware stock-correction reservations; GRN/heat sources work only for eligible posted receipt sources.
2. Source-linked PO/WO cancellation and replacement with accurate net unfulfilled quantities, including partially received POs and production-output/JO restrictions.
3. Stores/JO/WO execution chain reconciliation and source-specific history on every connected GRN/QC/Stores/production path (no live database checks performed).
4. True line-level GRN receipt attribution when a Customer Shortage PO has two distinct OC needs for the **same Item Code**; existing delivery summaries aggregate by Item Code and need further source-key refinement.
5. Inventory stage totals (On Order, Pending QC, WIP, Ready for Stores) and the wider downstream stock report reconciliation need database-backed verification.
6. Approval / role matrices and authorized historical Assembly report links need a final permissions audit.

## Required verification before calling it complete
- Confirm migration 201/202 prerequisites and earlier Inventory migrations 158/200, then apply 204–217 **in ascending order on a backed-up test database**. Migration 215 PO release function checks WO claims added by 217, so do not exercise 215 release before 217 is installed.
- Reconcile one Item's `Current`, `Reserved`, `Available`, a real GRN/heat source, an OC reservation, a partial issue, source-only correction, correction to zero and Complete Assembly. Verify History and exact same-OC source use.
- Test two simultaneous PO/WO Drafts claiming one shortage/Stock Need: only one release may succeed.
- Test source quantity correction after Draft: stale release must fail with no new claim, stock change or PO/WO release.
- Test retest-linked Product Testing eligibility after fully issued and explicitly completed unit. Flow/Hydro remain separate.
- Run all BA acceptance cases and regression tests. The developer-level TypeScript parsing check is **not** a functional acceptance test.
