# Integration 214 — Exact OC source reservations and one-unit Issue to Assembly

## Code changes
- New transactional Postgres functions to **Reserve Stock** from an existing posted Inventory receipt source against an exact confirmed OC/BOM line, and to **Issue to Assembly** from an existing saved reservation for one OC-linked one-unit Assembly Order.
- Saves one immutable OC source-linked issue record per selected reserved source and one linked `assembly_material_issues` entry per source. Idempotent request key prevents reposting.
- Uses Inventory's existing `inventory_items.current_stock`, `reserved_stock`, `available_stock`. There is **no separate Item stock balance**. Reservation changes Reserved +Q / Available -Q; issue changes Current -Q / Reserved -Q / Available unchanged.
- `BOM Explosion` now calculates Reserved = original allocation minus issued and Issued = issued allocation, per exact confirmed OC/BOM line. Physical shortage remains unchanged when reserved stock is issued.
- Adds authenticated API routes for eligible posted receipt sources, and atomic Reserve/Issue actions; a modal provides explicit stock source quantities and per-unit selection.
- Guards source-verified issue rows from direct alteration, allowing only atomic insert and eventual audited correction.

## Still pending, must not be presented as complete
- **Correct Assembly Issue**: original immutable records are retained; no correction endpoint is enabled.
- **Opening-stock/stock-correction as sources**: this increment only accepts actual posted receipt-source IDs. Do not invent opening-source IDs or imply they are selectable.
- Dynamic active linked PO/WO coverage; source-aware PO/WO release, Stock Need PO/WO releases, order progress and final reconciliation.
- Full role matrix and live application/database acceptance tests are not run.
- Existing `inventory_stock_source_balances` view does not yet expose OC allocations in its legacy `eff_...` columns; the new reservation selector subtracts OC allocation explicitly. Inventory's authoritative Item balances **are** updated atomically. Broader Inventory detail/source presentation still requires reconciliation.
- No migrations have been executed. Apply 214 only AFTER 204–213 in a backed-up test database and only if Inventory migrations 158/200 and Flash dependencies are installed.

## Developer testing sequence
1. Create confirmed OC BOM line with 4 bolts per unit; create 3 one-unit Assembly Orders; use an actual posted receipt source of at least 5 bolts.
2. Reserve 3 bolts and then 2 bolts from two eligible posted sources. Assert Item Current unchanged, Reserved +5 and Available -5; source free reflects OC reservations.
3. Issue 2+1 to Unit 1 with one request key. Assert Item Current -3, Reserved -3 and Available unchanged; the other two units untouched; BOM row Required 12, Issued 3, Reserved 2, Shortage 7.
4. Retry the same request key: no additional issue or stock movement; re-open both unit and BOM views and compare exact saved source IDs.
5. Try zero, excess, other-OC reservation, cancelled unit, Packing Material, invalid UOM and stale source: no writes.
6. Confirm unit completion remains blocked until the full per-unit requirement has source-verified issues.

**This is development code with syntax checks only; stock/accounting behavior is not certified until a controlled, database-backed test passes.**
