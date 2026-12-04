-- ============================================================
-- Vithram OS - Script 105
-- Adds an ETA (turnaround time) to checklist items so each checklist
-- can show a deadline measured from the order's creation date, and
-- highlight it in red once that deadline has passed.
--
-- eta_value: a plain number (e.g. 2)
-- eta_unit:  the unit that number is measured in — 'minutes' | 'hours' | 'days'
--
-- Both columns are nullable — items without an ETA behave exactly as
-- before (no deadline shown). Safe to re-run.
-- ============================================================

-- 1. Master checklist templates (Admin Settings → Checklist Management)
ALTER TABLE public.checklist_items
  ADD COLUMN IF NOT EXISTS eta_value INT,
  ADD COLUMN IF NOT EXISTS eta_unit TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'checklist_items_eta_unit_check'
  ) THEN
    ALTER TABLE public.checklist_items
      ADD CONSTRAINT checklist_items_eta_unit_check
      CHECK (eta_unit IS NULL OR eta_unit IN ('minutes', 'hours', 'days'));
  END IF;
END $$;

-- 2. Per-order checklist snapshot (copied from checklist_items when an order is created)
ALTER TABLE public.order_checklists
  ADD COLUMN IF NOT EXISTS eta_value INT,
  ADD COLUMN IF NOT EXISTS eta_unit TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_checklists_eta_unit_check'
  ) THEN
    ALTER TABLE public.order_checklists
      ADD CONSTRAINT order_checklists_eta_unit_check
      CHECK (eta_unit IS NULL OR eta_unit IN ('minutes', 'hours', 'days'));
  END IF;
END $$;
