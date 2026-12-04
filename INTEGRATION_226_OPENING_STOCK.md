# Update 226 — Genuine Opening Stock for OC reservations and Assembly issue

## Changes
- Preserves genuine Opening Stock transactions as first-class Inventory source identities, without creating a GRN or Stores receipt.
- Historical opening transactions are backfilled by exact transaction UUID. New opening-stock transactions automatically register their real source record.
- Existing OC reservation/issue/correction functions can reference that source using the same UUID link and the same Inventory Item totals.
- Existing stock corrections allocated as `opening` are included in the opening source effective balance, and original correction transactions remain unchanged.
- Opening Stock is clearly labeled in the Assembly source pickers, and a read-only reconciliation view identifies unassigned balances.

## Deployment
Apply scripts 204–225 first in the prescribed dependency order, then `scripts/226_opening_stock_sources_oc_assembly.sql` to a backed-up test database. No migration executed in this development environment.

## Limitations and final acceptance checks
- This implementation uses the existing `inventory_stock_source_balances` ledger view; validate it against genuine opening and correction postings on Supabase.
- Reconcile historical opening adjustments and negative corrections; the diagnostic view flags discrepancies and must not be treated as an automatic fix.
- Test partial multi-source reservation, issue, correction, retry, and Completed Assembly restrictions with both real opening and received sources.
- Supabase runtime migrations and complete end-to-end QA were not run.
- Opening Stock transactions already posted with zero quantities or broken Item links are excluded, not invented.
