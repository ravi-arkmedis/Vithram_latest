# Increment 208 — safe OC source reservation foundation

## Implemented
- Adds exact OC confirmation + BOM Line No. + Item + actual stock source reservation identity table. No manufactured reservation values.
- Provides authenticated, read-only issue eligibility API for a selected confirmed OC component, excluding Packing Material and completed/cancelled units.
- Returns only same-line saved source reservation records. Explicitly disables physical posting until unified stock transactions exist.

## NOT implemented / DO NOT TEST AS PASSED
- Source-aware Reserve Stock creation; atomic physical Issue to Assembly; correction; source-level Current/Reserved movement; Stock History reconciliation.
- The Customer Shortage PO/WO specifications and Product Testing sub-tab. Their downstream exact saved-need and issue dependencies must be implemented before testing.
- An active Issue to Assembly button would be unsafe at this stage and has intentionally not been exposed.

## Migrations
203 already applied; install 204,205,206,207,208 **in order** in a backed-up test database when final integration is ready. No migrations applied from this package.

## Safety
Table is read-only to authenticated clients, with no INSERT/UPDATE permissions or write RPC. Viewing cannot move stock.
