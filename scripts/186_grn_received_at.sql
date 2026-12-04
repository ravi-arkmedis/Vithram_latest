-- ============================================================
-- 186_grn_received_at.sql
-- Run manually in the Supabase SQL Editor AFTER 133 and 185.
-- Safe to run again. No existing row is modified or deleted. No existing function or trigger is replaced.
--
-- GRN - actual recording date/time of a created receipt
--
-- grn.received_at
--   The moment a GRN stopped being a Draft (Create GRN). A Draft that is saved again keeps received_at NULL;
--   when that same Draft is converted to Created the time is stamped once and never changed afterwards
--   (later amendments, QC and stock receipt do not touch it).
--   grn.created_at is NOT suitable: for a converted Draft it holds the time the Draft was first saved.
--   Receipts created before this script keep received_at NULL; the form falls back to created_at for them.
--
-- Saving a receipt never touches Current Stock, QC results or Job Order completion.
-- ============================================================

ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS received_at timestamptz;

CREATE OR REPLACE FUNCTION public.trg_grn_set_received_at() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.received_at IS NULL
     AND NEW.status IS DISTINCT FROM 'Draft'
     AND (TG_OP = 'INSERT' OR OLD.status IS NOT DISTINCT FROM 'Draft') THEN
    NEW.received_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grn_set_received_at ON public.grn;
CREATE TRIGGER grn_set_received_at
  BEFORE INSERT OR UPDATE ON public.grn
  FOR EACH ROW EXECUTE FUNCTION public.trg_grn_set_received_at();
