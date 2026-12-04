# Product Testing — Flow & Hydro — Increment 209

## Changes
- Separate OC Product line selector, preserving repeated product codes and displaying the saved line type.
- Component lines are not eligible for pump testing.
- Exact completed one-unit Assembly Order selector from the saved OC line and Unit No.
- New reports are stored in `product_unit_test_reports`, not existing historical report tables.
- Flow Test TST/R/01: 10 default reading rows, 8 columns, editable value fields and Add Row.
- Hydro Test TST/R/02: 5 initial rows (existing default), editable readings and Add Row.
- Save leaves an attempt Not completed; Complete Test records manually chosen Passed/Failed plus actor/time.
- Retest permitted after Failed, preserving the earlier report. Gate eligibility requires a completed Passed Flow AND a completed Passed Hydro on the SAME assembly unit.
- Vector-text A4 PDFs generated with jsPDF and autoTable, automatic pagination and repeated headings.
- Legacy `test_report_product1` and `hydro_test_report_sheets` tables, APIs and Documents Hub interfaces remain untouched, and old reports are NOT included in unit eligibility.

## Deployment order
Previously installed 203; install pending 204, 205, 206, 207, 208, THEN `scripts/209_product_testing_unit_flow_hydro.sql`. Apply migrations to a BACKED-UP TEST Supabase database. Install dependencies and deploy matching application code. Do not run 209 against older schemas.

## Acceptance checks — NOT RUN
1. One OC with a Product line and Component line: Component says Testing not required. Repeated product codes must show separate line numbers.
2. No completed units: cannot create reports. Complete one unit; Refresh, select exact unit. Sibling incomplete unit must remain unavailable.
3. Flow Test: 10 initial rows and 8 columns. Edit all ten value fields, add row 11, save, reopen: values persist and status Not completed.
4. Hydro Test: independently save rows and additional row; status Not completed.
5. Complete Flow Passed, Hydro Failed; eligibility remains false. New Hydro retest save stays incomplete; Complete retest Passed: eligibility true. Both Hydro attempts must remain visible.
6. Repeat/invalid Complete request cannot change completed result or create duplicate completion; save after Passed is blocked.
7. Download new Flow/Hydro PDFs and verify A4 size, selectable text, all saved entered fields, proper page breaks and repeated table headings.
8. Check old reports through Documents Hub; they must remain unchanged and cannot qualify a new unit.

## Dependencies / limitations
- Requires a previously **Completed** unit from the new one-unit Assembly workflow. The stock issue/correction dependencies from increments 207/208 are **not completed**; therefore Product Testing cannot be exercised end-to-end until they are finished.
- No actual database connectivity or runtime tests performed in this environment. The TypeScript source files were syntax-transpiled but this ZIP lacks installed npm packages for a full Next.js type-check/build.
- New reports use a dedicated data storage and PDF layout rather than retroactively updating older report schemas.
- This increment records eligibility only and does not launch or complete a next process.
