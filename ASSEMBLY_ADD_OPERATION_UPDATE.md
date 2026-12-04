# Assembly Progress — Add / Manage Operations

Updated 2026-11-23. Based on Vithram_ERP_Assembly_Availability_Fixed_20261123.zip.

## Changes
- `components/screens/assembly/AssemblyProgress.tsx`: a visible `+ Add / Manage Operations` action in the Assembly Operations heading opens the existing operation editor directly within the Progress page. Use `Back to Progress` to return to the progress table.
- `components/screens/assembly/AssemblyOrderDetail.tsx`: exports the already implemented `AssemblyOperationsTab` for reuse; it continues to serve the Assembly Order Details page.
- The editor creates, edits, and deletes eligible operations using the existing `/api/assembly/operations` API and refreshes the operation list.

## No database migration
No changes to database tables, existing assembly orders, material issues, inventory, or completed GRNs. This update does not invent manufacturing operations, or automatically create them from the BOM. The user defines genuine **assembly** steps manually for the current order.

## Verification in Replit
1. Deploy updated project. Open Assembly > Assembly Progress > ASM-2026-0001.
2. Click **+ Add / Manage Operations**. A real Add Operation button and editor should appear.
3. Add a real assembly operation (not Turning/Milling unless actually part of product assembly), supply a name, optional work centre/operator, and save.
4. Return to Progress and verify the operation is listed at Pending before starting it.
5. Existing 10-shaft material issue should remain untouched. Check the stock posting separately.

Note: Code was parsed/transpiled for syntax; no live Replit/Supabase integration or full Next.js build was performed in this container.
