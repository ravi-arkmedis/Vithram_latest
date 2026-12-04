# Min Max Alerts — Update 211: Implementation and test notes

## Implemented

- Retained Planning > Min Max Alerts, corrected title and description.
- Item-wide list and pagination (one row per inventory Item ID), with the requested fifteen columns. Removed location/receipt columns, checkboxes, and direct PO/WO/JO shortcuts.
- Alert classification computed from Inventory Available Stock, with the five mutually exclusive threshold cases and level-order warning. Six matching Item-count cards, color legend and filters.
- Filter-aware counts and Refresh using the existing Inventory Items API. Refresh has no transactional side effects.
- Read-only Item Information, stock levels, source-derived On Order / Pending QC / WIP / Ready for Stores quantities. Unknown source-load values remain 'Unavailable', not fabricated zero.
- Read-only Preferred Method. Confirm Replenishment generates one Stock Need No. by atomic database function; duplicate active confirmations blocked. No additional order needed stores reason and prevents repeat for unchanged/improved condition. Correct Need Quantity retains the same number and an audit trail while not linked.
- New Min Max active-item badge in the sidebar, independent of page filters.

## New migration (pending)

`211_min_max_planning_stock_needs.sql`, run **after 204–210**. It creates the stock-need and review-event tables, the stock need number sequence, a partial unique index for active stock needs, an authenticated RPC with row locking, and read policies. This does not change Inventory stock balances.

## Known incomplete integration — NOT ACCEPTED, do not use as production replenishment process

1. PO Stock Replenishment source selection, linked Draft item row, exact saved quantity/source, release recheck, duplicate claim prevention, cancellation and receipt progress.
2. WO Stock Order source selection, route and source link on Draft, release recheck/claim, cancellation/replacement, and progress display.
3. Display of an actual linked PO or WO and its GRN/Stores/execution progress in the Min Max panel. Update 211 only shows 'Awaiting order' for new needs, and no Draft as an order.
4. Integration of confirmed Stock Needs and physical Inventory supply-stage movements with the same saved source ID.
5. Permission enforcement to limit Confirm/Correct/No additional to authorized Planning users (the RPC requires authentication; finer role authorization must be completed before production).
6. Entire acceptance testing including SQL migration execution, full Next.js build, Inventory/Min Max values reconciliation, multi-user races, and PO/WO/GRN end-to-end testing.
7. Notification suppression/delivery based on saved 'No additional order' decisions: the decision is persisted but notification changes are not yet implemented.

## Safety

- No separate stock ledger was created. Only Planning decision tables were added.
- The interface cannot directly create PO/WO/JO or move stock.
- Do not execute 211 alone before installing other pending migrations, and do not deploy the current aggregate source to production without validating all pending source-dependent workflows.

## Proposed final acceptance checks

1. With Min=2, Reorder=5, values Available 1/2/3/5/6 display five distinct alerts; Min=Reorder resolves equality to At Min.
2. Reservations affect Available, not Current; summary cards and badge count Items once across multi-location stock.
3. Filter Category/Type/Method/Alert, navigate pages, mutate Inventory in source, Refresh without losing applied filters.
4. Review displays authoritative Item figures and stages; source error is shown as Unavailable.
5. Confirm Replenishment 10 Nos, reopen and verify one Stock Need No. and audit; attempt duplicate confirmation.
6. Record No additional order with required reason; verify no new Stock Need; attempt duplicate with unchanged alert.
7. Correct quantity 10 to 12 with reason; verify same Stock Need No. and old/new audit trail.
8. Separately verify PO/WO integration (still blocked in this update).
