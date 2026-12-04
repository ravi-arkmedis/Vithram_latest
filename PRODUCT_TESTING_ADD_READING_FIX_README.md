# Vithram ERP — Product Testing Add Reading Fix (25 November 2026)

## Cause
The Add Reading button in `components/screens/testing/TestingQCDetail.tsx` was wired to toggle the modal, but the modal rendered only when `parameters.length > 0`. For a new testing order with no test plan parameters, clicking the button silently did nothing. The Test Plan tab offered no way to add parameters.

## Fix
- Add a Test Parameter action on the Test Plan tab, with parameter name, required value, optional range, method, UOM, and mandatory flag.
- Add a validated, authenticated `POST /api/testing-qc/[id]` request with `type: parameter` using existing `testing_parameters` table, no schema migration.
- If Add Reading is clicked with no parameters, navigate to Test Plan, open the parameter form, and explain the prerequisite rather than silently doing nothing.
- Once a test parameter exists, Add Reading opens its existing modal.
- Reading save now validates required fields and displays API failures rather than closing on any response.
- The backend verifies readings reference a parameter belonging to the same testing order.

## Test
1. Deploy updated project and restart Next.js.
2. Open the testing record for ASM-2026-0002; choose Add Reading. It should navigate to Test Plan, show an explanatory message and Add Test Parameter form if there are zero parameters.
3. Enter actual authorized test specification(s) appropriate for Prod_Nov25; save each parameter.
4. In Test Execution click Add Reading. The dialog should open and allow a measured result. Save and refresh; verify reading and status.
5. Verify a failed API response displays an error and does not close the dialog.

No existing records are deleted or modified by the patch itself. No stock movements are made. No database migration is needed if testing_parameters and testing_readings already exist.

## Verification scope
Modified TS/TSX files were syntax-transpiled. Full Next.js build and integration checks with the user's Supabase were not available in this environment.
