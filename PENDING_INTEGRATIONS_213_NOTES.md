# Pending integrations — Increment 213

## Completed in code
- Explicit `Confirm Customer Shortage` action for a *confirmed* OC Product line's exact BOM Line No.
- Server-side transactional RPC uses stored BOM component snapshot, active Inventory Item, saved UOM and Preferred Fulfillment Method; creates one persisted Planning need. Duplicate confirmation is idempotent.
- Source-linked reservation quantities are used once when calculating the currently uncovered physical requirement. The confirmation does not make a PO/WO, reserve or issue stock.
- BOM Explosion reloads and displays the saved Planning need; PO Customer Shortage source picker can now list a Purchase-method confirmed need once migration 213 has run.

## Safety and remaining work
- This step is **not** full PO/WO release implementation. The saved `qty_to_order` is a Planning confirmation snapshot, not a verified continuously reconciled calculation of active unposted PO/WO coverage. Customer Shortage PO Release remains deliberately blocked in the existing code.
- OC-specific Reserve Stock, Issue to Assembly, source-level corrections, and stock-history reconciliation remain unimplemented.
- The confirmation endpoint verifies Planning role/department, owner role, or an explicit BOM Explosion screen-access grant. Verify the actual permission assignments in the test environment.
- No runtime Supabase tests, database migrations or BA acceptance checks were run. Do not use this increment in production.
- Execute migrations 204 through 213 in numerical order on a backed-up TEST database; 203 was previously applied. Verify earlier dependencies (including 201/202 before 212) separately.
