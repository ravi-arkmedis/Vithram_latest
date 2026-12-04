# Vithram ERP — Final Job Order GRN receipt fix

## Root cause
`scripts/140_grn_qc_corrections_and_jo_destination.sql` defined `grn_jo_destination()` using `work_order_operation_executions`. The current outsourced Job Order flow saves its immutable WO operation sequence in `work_order_routing_operations`, and JOs/sending entries refer to the exact row UUIDs. The execution table is optional and empty for the affected WOs. Consequently the destination returned UNKNOWN for the already-QC-approved final GRN.

The correct repair is NOT to fabricate execution rows or override completed WO/GRN history. It is to resolve destination from the verified frozen routing table, consistently with the later scripts 184/187/199.

## Files changed
- `scripts/200_fix_grn_jo_destination_frozen_wo_route.sql` **new**: replaces the outdated `grn_jo_destination` function; uses `grn_jo_trace` to fail closed if exact JO/WO/operation/sending links do not resolve, checks for ambiguous sequences, and determines next-process use from recorded sends. No rows are mutated.
- `app/api/grn/[id]/route.ts`: fail closed on destination RPC errors or missing destination.
- `lib/grn-jo-progress.ts`: block the stock receipt action when its destination RPC is missing/errors/unknown.

## Installation
1. Back up the existing Supabase database and use a test environment first.
2. Apply the new codebase ZIP to Replit / deploy the changed code.
3. Run only `scripts/200_fix_grn_jo_destination_frozen_wo_route.sql` in the **correct Supabase project's SQL editor** after scripts 184, 187, 199 (and prerequisites). This is a database function migration and must be executed: deploying frontend files alone does not replace the database function.
4. The read-only verification SELECT at the end of the migration must report: GRN-2026-00012 = `NEXT_PROCESS` and GRN-2026-00013 = `STORES`, and `source_resolved = true` for both. If not, DO NOT proceed; inspect `source_reasons`.
5. Open final GRN-2026-00013 and verify receipt-ready quantity is 8 and prior stock posting is 0. Use **Receive into Stock** once and inspect Stores history and Inventory Master: expected shaft current stock 2 -> 10, ready for stores 8 -> 0, subject to existing reservations / other movements.
6. Verify that GRN-2026-00012 (Turning) cannot receive directly into Stores; and repeating GRN-2026-00013 receipt cannot post a second time.

## Scope and limitations
- This fix targets the final-GRN destination blocker. It does not initialize the unused execution table for WOs or redesign execution tracking; those are distinct concerns and are not required for outsourced JO GRN posting.
- No direct access to your live Supabase or Replit deployment was used. The migration and code patch must be applied in your environment and validated against live test data.
- No GRN, QC, JO, WO, audit, stores transaction, or inventory record was manually updated.
