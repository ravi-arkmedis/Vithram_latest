-- 156: Work Order creation screen — Attachments (Section 9) and History (Section 10).
-- Run this manually in the Supabase SQL editor. It is safe to run more than once and
-- does not change or remove any existing column, row or table.

-- 1. Attachment references kept against the Work Order they belong to.
--    Each element: { id, name, size, type, path, uploaded_at }
ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. Private bucket for Work Order attachments (max 20 MB per file).
--    Files are stored as <work_order_id>/<file_id>.<ext>. Access happens only through the
--    authenticated /api/work-orders/[id]/attachments route (service role + signed URLs).
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('wo-attachments', 'wo-attachments', false, 20971520)
ON CONFLICT (id) DO UPDATE
  SET file_size_limit = EXCLUDED.file_size_limit,
      public = false;

-- 3. Automatic, read-only Work Order history.
--    event_at is always the real database time of the event (never the manually entered WO Date).
--    Amendment evidence is stored in "changes" as
--      [{ "field": "...", "previous": "...", "new": "..." }]
--    together with amendment_no / amendment_ref, for the amendment workflow to fill in later.
CREATE TABLE IF NOT EXISTS public.work_order_history (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wo_id         uuid NOT NULL REFERENCES public.work_orders(id),
  event_at      timestamptz NOT NULL DEFAULT now(),
  user_id       uuid,
  user_name     text,
  action        text NOT NULL,
  reason        text,
  details       text,
  amendment_no  integer,
  amendment_ref text,
  changes       jsonb
);

CREATE INDEX IF NOT EXISTS idx_wo_history_wo_id
  ON public.work_order_history (wo_id, event_at ASC);

-- Events can be inserted but never edited or deleted.
CREATE OR REPLACE FUNCTION public.block_wo_history_changes()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Work order history is read-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_wo_history_readonly ON public.work_order_history;
CREATE TRIGGER trg_wo_history_readonly
  BEFORE UPDATE OR DELETE ON public.work_order_history
  FOR EACH ROW EXECUTE FUNCTION public.block_wo_history_changes();

ALTER TABLE public.work_order_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_wo_history" ON public.work_order_history;
CREATE POLICY "auth_read_wo_history"
  ON public.work_order_history FOR SELECT TO authenticated USING (true);
