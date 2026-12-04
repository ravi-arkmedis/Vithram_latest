# Vithram OS — November 13 baseline + Advanced Flash Reports

**Source:** `001-nov13-vithram-os.zip` (November 13).  
**Patch:** `Vithram_Flash_Patch_NEW.zip` (originally October 28).  
**Status:** Source integration completed; database migration and live validation NOT performed.

## What changed
This release modifies ONLY the existing Flash Reports screen, Flash form, Flash API, and the Sidebar. New Flash components, routes, server helper and migration were added. No manufacturing module files were changed.

## Safe installation
1. Back up the existing application, code, Supabase schema, and data. Test against `Vithram_Backup` first.
2. Extract the merged ZIP into a **new working directory**, not over the existing running application.
3. Supply your environment variables from a trusted location. The original `.env` was deliberately **excluded** from this deliverable because it may contain credentials. Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or the baseline's configured public key), `SUPABASE_SERVICE_ROLE_KEY`.
4. Confirm `scripts/056_flash_reports.sql` has been applied to the test database, and that `flash_reports`, `profiles`, `user_screen_access`, `job_orders`, and `work_orders` exist. Do not blindly rerun `056` because its policies are not idempotent.
5. **Review** and apply `scripts/201_flash_workflow_on_nov13.sql` **once** to the confirmed test database. It is the original patch's `057_flash_workflow.sql` renumbered to avoid collision with the November baseline's `057_ecr_reports.sql`. It is not a replacement for ECR migration 057.
6. Grant named Flash approvers `/dashboard/flash-reports/approve`, and ensure they can access `/dashboard/flash-reports`. Use the application's approved access controls or reviewed SQL. Approval rights are separate from the owner role.
7. Install dependencies using the existing lockfile and run application build and authenticated workflow tests in the test environment before deployment.
8. Test old Flash Reports: list, view, PDF; then creation, coordinator assignment, actions, completion, confirmation, approval, send-back, notifications, and optional JO/WO links. Regression-test manufacturing modules separately.

## Functional process
Create report → coordinator → corrective actions → assignees report done → coordinator confirms → requests approval → explicitly authorized approver closes or sends back. Sequential Flash numbers `FR-YYMM-01` are assigned on successful save by the database. A report may reference a JO and show the parent WO. Alerts are in-app polling only. All related manufacturing records are read-only references: Flash Reports don't change WO, JO, GRN, QC, BOM, or inventory.

## Compatibility caveats
The original Flash patch targeted October 28, so merged code still requires runtime/schema confirmation against November 13. Flash-specific `flash_reports` RLS policies and privileges are changed by the SQL migration: validate with real accounts in a cloned database. The JO picker loads up to 1,000 latest JOs. No migrations or production data were modified during packaging.

## Integrator file manifest
- `app/api/flash-reports/[id]/route.ts`
- `app/api/flash-reports/[id]/workflow/route.ts`
- `app/api/flash-reports/notifications/route.ts`
- `app/api/flash-reports/options/route.ts`
- `app/api/flash-reports/route.ts`
- `components/layout/Sidebar.tsx`
- `components/screens/FlashReports.tsx`
- `components/screens/flash-reports/FlashNotificationBell.tsx`
- `components/screens/flash-reports/FlashReportSheet.tsx`
- `components/screens/flash-reports/FlashWorkflowPanel.tsx`
- `lib/flash-reports/server.ts`
- `scripts/201_flash_workflow_on_nov13.sql`
