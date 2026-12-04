-- ============================================================
-- 119_grn_received_by.sql
-- Run manually in the Supabase SQL Editor BEFORE using "Create GRN".
--
-- Adds the "Received By" audit columns to the GRN header.
-- They are filled automatically (server side) with the logged-in user
-- at the moment "Create GRN" is clicked (status = 'Created').
--
-- Safe to run more than once. No existing data or columns are changed.
-- ============================================================

ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS received_by      uuid;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS received_by_name text;

-- Defensive: make sure the delivery-detail columns used by the GRN form exist.
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS invoice_number text;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS invoice_date   date;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS vehicle_no     text;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS dc_number      text;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS remarks        text;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS qc_remarks     text;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS supplier_code  text;

-- If a CHECK constraint on grn.status exists, allow the new 'Created' status.
-- (No-op when no such constraint exists.)
DO $$
DECLARE
  con record;
BEGIN
  FOR con IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.grn'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
      AND pg_get_constraintdef(c.oid) ILIKE '%Inspected%'
  LOOP
    EXECUTE format('ALTER TABLE public.grn DROP CONSTRAINT %I', con.conname);
  END LOOP;
END $$;
