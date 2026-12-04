-- ============================================================
-- Vithram Operating System - ECN dynamic fields migration
-- Run this manually in your Supabase SQL editor, AFTER 058_ecn_reports.sql.
--
-- Adds an editable Doc No / Rev No / Rev Date header to the Engineering
-- Change Note form, and converts the "Decision on Existing Level Parts"
-- and "Action plan on Latest Drg. Level received" tables from a fixed set
-- of rows into dynamic, user-editable row lists (any number of rows can
-- be added/removed, and the row labels start blank for the user to fill).
--
-- Purely additive — every existing column on public.ecn_reports is left
-- untouched. The old fixed columns (action_1_present_status,
-- action_2_present_status, existing_stock_decision, drawing_status,
-- feasibility_study_target/actual, subcontractor_dev_target/actual,
-- test_plan_correction_target/actual, first_supply_target/actual) simply
-- stop being written to by the updated form; nothing is dropped and no
-- existing data or functionality is broken.
-- ============================================================

ALTER TABLE public.ecn_reports
  ADD COLUMN IF NOT EXISTS doc_no   TEXT NOT NULL DEFAULT 'DES/R/08',
  ADD COLUMN IF NOT EXISTS rev_no   TEXT NOT NULL DEFAULT '00',
  ADD COLUMN IF NOT EXISTS rev_date TEXT NOT NULL DEFAULT '01.12.2022';

-- Dynamic replacement for the old fixed action_1/action_2/existing_stock_decision/
-- drawing_status columns. Shape: [ { "action": "...", "present_status": "..." } ]
ALTER TABLE public.ecn_reports
  ADD COLUMN IF NOT EXISTS decision_rows JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Dynamic replacement for the old fixed feasibility_study_*/subcontractor_dev_*/
-- test_plan_correction_*/first_supply_* columns. Shape:
-- [ { "activity": "...", "target_date": "...", "actual_date": "..." } ]
ALTER TABLE public.ecn_reports
  ADD COLUMN IF NOT EXISTS action_plan_rows JSONB NOT NULL DEFAULT '[]'::jsonb;
