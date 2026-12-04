-- ============================================================
-- 133_grn_receipt_sequence.sql
-- Run manually in the Supabase SQL Editor.
--
-- Adds grn.receipt_seq: the order in which GRNs were CREATED (a Draft has none until it is created).
-- "Previously Received" on a GRN is the total of the GRNs with a lower receipt_seq for the same PO,
-- so it never depends on the editable GRN Date and never includes the GRN itself.
--
-- Additive only: no quantities, statuses, QC results or stock transactions are changed.
-- Safe to run more than once. Until this is run the app falls back to created_at for ordering.
-- ============================================================

CREATE SEQUENCE IF NOT EXISTS public.grn_receipt_seq;

ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS receipt_seq bigint;

-- Existing created GRNs: number them in the order they were created.
WITH base AS (
  SELECT coalesce(max(receipt_seq), 0) AS m FROM public.grn
),
ordered AS (
  SELECT g.id, row_number() OVER (ORDER BY g.created_at, g.id) AS rn
    FROM public.grn g
   WHERE g.status <> 'Draft' AND g.receipt_seq IS NULL
)
UPDATE public.grn g
   SET receipt_seq = (SELECT m FROM base) + o.rn
  FROM ordered o
 WHERE g.id = o.id;

SELECT setval('public.grn_receipt_seq', coalesce((SELECT max(receipt_seq) FROM public.grn), 0) + 1, false);

-- A GRN gets its number once, at the moment it stops being a Draft. Later edits, amendments,
-- QC and stock receipt never change it.
CREATE OR REPLACE FUNCTION public.trg_grn_assign_receipt_seq() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM 'Draft' AND NEW.receipt_seq IS NULL THEN
    NEW.receipt_seq := nextval('public.grn_receipt_seq');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grn_assign_receipt_seq ON public.grn;
CREATE TRIGGER grn_assign_receipt_seq
  BEFORE INSERT OR UPDATE ON public.grn
  FOR EACH ROW EXECUTE FUNCTION public.trg_grn_assign_receipt_seq();

CREATE INDEX IF NOT EXISTS idx_grn_po_receipt_seq ON public.grn (source_id, receipt_seq);

-- Check: every created GRN has a number (expect 0 rows).
-- SELECT id, grn_number, status FROM public.grn WHERE status <> 'Draft' AND receipt_seq IS NULL;
