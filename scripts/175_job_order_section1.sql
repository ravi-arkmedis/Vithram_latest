-- ─── 175_job_order_section1.sql ───────────────────────────────────────────────
-- Run manually (Supabase SQL editor) AFTER 018_job_orders.sql.
-- Safe to re-run. Does not alter or delete any existing Job Order data.
--
-- Supports Job Order Section 1 (Job Order Information):
--   1. released_at / released_by  : actual Release time + user (separate from JO Date)
--   2. job_order_history          : insert-only log of real actions (actual time + user)
--   3. jo_number_counters         : race-safe JO-YYYY-##### numbering (replaces COUNT(*)+1)
--   4. protect trigger            : JO number can never change; JO Date / Priority are
--                                   frozen once a JO has left Draft

-- ─── 1. Release recording columns ────────────────────────────────────────────
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS released_at timestamptz;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS released_by uuid;

-- ─── 2. Job Order history (actual action time + user; never backdated) ───────
CREATE TABLE IF NOT EXISTS public.job_order_history (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jo_id      uuid NOT NULL REFERENCES public.job_orders(id) ON DELETE CASCADE,
  event_at   timestamptz NOT NULL DEFAULT now(),
  user_id    uuid,
  user_name  text,
  action     text NOT NULL,
  details    text
);

CREATE INDEX IF NOT EXISTS idx_jo_history_jo_id
  ON public.job_order_history (jo_id, event_at ASC);

CREATE OR REPLACE FUNCTION public.block_jo_history_changes()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Job order history is read-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_jo_history_readonly ON public.job_order_history;
CREATE TRIGGER trg_jo_history_readonly
  BEFORE UPDATE ON public.job_order_history
  FOR EACH ROW EXECUTE FUNCTION public.block_jo_history_changes();

ALTER TABLE public.job_order_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_jo_history" ON public.job_order_history;
CREATE POLICY "auth_read_jo_history"
  ON public.job_order_history FOR SELECT TO authenticated USING (true);

-- ─── 3. Race-safe Job Order numbering: JO-YYYY-##### ─────────────────────────
CREATE TABLE IF NOT EXISTS public.jo_number_counters (
  year       integer PRIMARY KEY,
  last_value integer NOT NULL DEFAULT 0
);
ALTER TABLE public.jo_number_counters ENABLE ROW LEVEL SECURITY;

-- Seed from the numbers already issued so new numbers continue after them.
INSERT INTO public.jo_number_counters (year, last_value)
SELECT substring(jo_number FROM 4 FOR 4)::integer,
       max(substring(jo_number FROM 9)::integer)
FROM public.job_orders
WHERE jo_number ~ '^JO-[0-9]{4}-[0-9]{5}$'
GROUP BY 1
ON CONFLICT (year) DO UPDATE
  SET last_value = GREATEST(public.jo_number_counters.last_value, EXCLUDED.last_value);

CREATE OR REPLACE FUNCTION public.generate_jo_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  yr  integer := to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY')::integer;
  seq integer;
BEGIN
  INSERT INTO public.jo_number_counters AS c (year, last_value)
  VALUES (yr, 1)
  ON CONFLICT (year) DO UPDATE SET last_value = c.last_value + 1
  RETURNING c.last_value INTO seq;

  NEW.jo_number := 'JO-' || yr::text || '-' || LPAD(seq::text, 5, '0');
  RETURN NEW;
END;
$$;

-- Trigger already exists from 018 (fires only when jo_number is NULL); recreate for safety.
DROP TRIGGER IF EXISTS trg_jo_number ON public.job_orders;
CREATE TRIGGER trg_jo_number
  BEFORE INSERT ON public.job_orders
  FOR EACH ROW WHEN (NEW.jo_number IS NULL)
  EXECUTE FUNCTION public.generate_jo_number();

-- ─── 4. Protect Section 1 values ─────────────────────────────────────────────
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

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_jo_protect_section1 ON public.job_orders;
CREATE TRIGGER trg_jo_protect_section1
  BEFORE UPDATE ON public.job_orders
  FOR EACH ROW EXECUTE FUNCTION public.protect_job_order_section1();
