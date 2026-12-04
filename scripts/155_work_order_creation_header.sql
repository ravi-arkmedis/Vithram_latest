-- =============================================================
-- 155_work_order_creation_header.sql
-- Run manually in the Supabase SQL Editor.
--
-- Work Order creation (Sections 1 and 2):
--   * wo_number_mode  : 'automatic' | 'manual'  (retained on save/reopen)
--   * creation_reason : "Reason for Creating Work Order" (Direct / Manual)
--
-- Existing rows are NOT modified in value: they become 'automatic' by default
-- and keep their historical source_type / status values untouched.
-- =============================================================

ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS wo_number_mode TEXT NOT NULL DEFAULT 'automatic';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'work_orders_wo_number_mode_check'
  ) THEN
    ALTER TABLE public.work_orders
      ADD CONSTRAINT work_orders_wo_number_mode_check
      CHECK (wo_number_mode IN ('automatic', 'manual'));
  END IF;
END $$;

ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS creation_reason TEXT;

-- -------------------------------------------------------------
-- Harden the EXISTING automatic numbering (same WO-YYYY-NNNNN format and
-- same MAX+1 allocation). The only change: manually typed numbers that do
-- not match WO-YYYY-<digits> are ignored when working out the next number,
-- so a manual number such as "WO-2026-ABC" can never break automatic numbering.
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION generate_wo_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  yr   text := to_char(now(), 'YYYY');
  seq  int;
BEGIN
  SELECT COALESCE(MAX(
    CAST(regexp_replace(wo_number, '^WO-[0-9]{4}-', '') AS int)
  ), 0) + 1
  INTO seq
  FROM work_orders
  WHERE wo_number ~ ('^WO-' || yr || '-[0-9]{1,9}$');

  NEW.wo_number := 'WO-' || yr || '-' || LPAD(seq::text, 5, '0');
  RETURN NEW;
END;
$$;

-- -------------------------------------------------------------
-- Case-insensitive uniqueness of WO numbers (the existing UNIQUE constraint is
-- case-sensitive). Skipped with a notice if historical data already clashes.
-- -------------------------------------------------------------
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS uq_work_orders_wo_number_ci
    ON public.work_orders (lower(wo_number));
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Case-insensitive unique index skipped: existing WO numbers differ only by case.';
END $$;
