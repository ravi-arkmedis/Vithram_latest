-- ─── 181_job_order_section9_history_notes.sql ────────────────────────────────
-- Run manually (Supabase SQL editor) AFTER 180_job_order_section5_6_vendor_material.sql.
-- Safe to re-run. Does not alter or delete any existing Job Order, history or remark data.
--
-- Supports Job Order Section 9 (History & Communication):
--   1. job_order_history  : adds reason / changes / related_event_id so a history entry can keep
--                           what changed in a saved edit, the cancellation reason, and a link from
--                           a cancellation back to the original sending entry. Still insert-only.
--   2. job_orders         : cancellation evidence (reason, actual time, user)
--   3. job_order_notes    : internal Remarks / Notes, one row per note, insert-only
--                           (author and time are recorded by the server, never typed by the user)

-- ─── 1. History: richer, still read-only ─────────────────────────────────────
ALTER TABLE public.job_order_history ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE public.job_order_history ADD COLUMN IF NOT EXISTS changes jsonb;
ALTER TABLE public.job_order_history ADD COLUMN IF NOT EXISTS related_event_id uuid;

CREATE INDEX IF NOT EXISTS idx_jo_history_related
  ON public.job_order_history (related_event_id)
  WHERE related_event_id IS NOT NULL;

-- ─── 2. Cancellation evidence on the Job Order ───────────────────────────────
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS cancel_reason text;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS cancelled_by uuid;

-- ─── 3. Remarks / Notes ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.job_order_notes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jo_id      uuid NOT NULL REFERENCES public.job_orders(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id    uuid,
  user_name  text,
  note       text NOT NULL CHECK (length(btrim(note)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_jo_notes_jo_id
  ON public.job_order_notes (jo_id, created_at ASC);

-- A note can be added but never rewritten (correction / deletion is a separate review)
CREATE OR REPLACE FUNCTION public.block_jo_note_changes()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Job order notes cannot be edited';
END;
$$;

DROP TRIGGER IF EXISTS trg_jo_notes_readonly ON public.job_order_notes;
CREATE TRIGGER trg_jo_notes_readonly
  BEFORE UPDATE ON public.job_order_notes
  FOR EACH ROW EXECUTE FUNCTION public.block_jo_note_changes();

ALTER TABLE public.job_order_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_jo_notes" ON public.job_order_notes;
CREATE POLICY "auth_read_jo_notes"
  ON public.job_order_notes FOR SELECT TO authenticated USING (true);
