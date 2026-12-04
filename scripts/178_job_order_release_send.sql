-- ─── 178_job_order_release_send.sql ───────────────────────────────────────────
-- Run manually (Supabase SQL editor) AFTER 175, 176 and 177.
-- Safe to re-run. Does not alter or delete any existing Job Order data.
--
-- Supports the combined "Release & Send" action:
--   1. sent_at / sent_by / sent_date : recorded automatically by a successful Release & Send.
--                                      Saving or printing a Draft leaves them blank.
--   2. protect trigger               : once a Sent Date is recorded it can never be changed
--                                      or cleared, and it cannot be set on a Draft.
--
-- Existing Job Orders that were released before this script keep a blank Sent Date; they are
-- not back-filled because the earlier Release did not confirm sending.

-- ─── 1. Sending record columns ───────────────────────────────────────────────
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS sent_at   timestamptz;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS sent_by   uuid;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS sent_date date;

-- ─── 2. Protect the Sent Date (extends the Section 1 protection from script 175) ──
CREATE OR REPLACE FUNCTION public.protect_job_order_section1()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.jo_number IS DISTINCT FROM OLD.jo_number THEN
    RAISE EXCEPTION 'Job Order No. cannot be changed once assigned.';
  END IF;

  IF lower(COALESCE(OLD.status, 'draft')) <> 'draft'
     AND (NEW.jo_date IS DISTINCT FROM OLD.jo_date
          OR NEW.priority IS DISTINCT FROM OLD.priority) THEN
    RAISE EXCEPTION 'JO Date and Priority cannot be changed after the Job Order is released.';
  END IF;

  IF OLD.sent_date IS NOT NULL
     AND (NEW.sent_date IS DISTINCT FROM OLD.sent_date
          OR NEW.sent_at   IS DISTINCT FROM OLD.sent_at
          OR NEW.sent_by   IS DISTINCT FROM OLD.sent_by) THEN
    RAISE EXCEPTION 'Sent Date cannot be changed once the Job Order has been sent.';
  END IF;

  IF lower(COALESCE(NEW.status, 'draft')) = 'draft' AND NEW.sent_date IS NOT NULL THEN
    RAISE EXCEPTION 'A Draft Job Order cannot have a Sent Date.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_jo_protect_section1 ON public.job_orders;
CREATE TRIGGER trg_jo_protect_section1
  BEFORE UPDATE ON public.job_orders
  FOR EACH ROW EXECUTE FUNCTION public.protect_job_order_section1();
