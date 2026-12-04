-- Sales Quotation: SQ Number mode (Automatic / Manual) and Grand Total Round Off.
-- Safe to re-run. Only adds columns/indexes; no existing data is changed except
-- tagging quotations that already exist as 'manual' (their numbers were typed by hand).

-- 1. SQ Number mode ------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales_quotations' AND column_name = 'sq_number_mode'
  ) THEN
    ALTER TABLE public.sales_quotations ADD COLUMN sq_number_mode TEXT;
    -- Every quotation created before this script had its SQ Number typed by hand.
    UPDATE public.sales_quotations SET sq_number_mode = 'manual';
    ALTER TABLE public.sales_quotations ALTER COLUMN sq_number_mode SET DEFAULT 'automatic';
    ALTER TABLE public.sales_quotations ALTER COLUMN sq_number_mode SET NOT NULL;
    ALTER TABLE public.sales_quotations
      ADD CONSTRAINT sales_quotations_sq_number_mode_check CHECK (sq_number_mode IN ('automatic', 'manual'));
  END IF;
END $$;

-- 2. Round Off -----------------------------------------------------------
ALTER TABLE public.sales_quotations
  ADD COLUMN IF NOT EXISTS round_off_mode TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS grand_total_before_round_off TEXT,
  ADD COLUMN IF NOT EXISTS round_off_adjustment TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_quotations_round_off_mode_check'
  ) THEN
    ALTER TABLE public.sales_quotations
      ADD CONSTRAINT sales_quotations_round_off_mode_check CHECK (round_off_mode IN ('none', 'down', 'up'));
  END IF;
END $$;

-- 3. SQ Number uniqueness -------------------------------------------------
-- Amendment versions share their quotation's SQ Number, so only the original
-- (root) version of each quotation is constrained. If older data already has
-- duplicate numbers the index is skipped (the API still blocks new duplicates).
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_quotations_sq_number
    ON public.sales_quotations (lower(btrim(sq_number)))
    WHERE root_id IS NULL AND sq_number IS NOT NULL AND btrim(sq_number) <> '';
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Skipped uq_sales_quotations_sq_number: existing duplicate SQ Numbers found. Resolve them and re-run.';
END $$;
