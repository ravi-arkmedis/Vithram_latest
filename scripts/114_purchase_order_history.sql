-- ============================================================
-- Purchase Order History (read-only audit trail)
-- Run this manually in your Supabase SQL editor.
-- Safe to re-run. Does not touch existing tables.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.purchase_order_history (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id         uuid NOT NULL REFERENCES public.purchase_orders(id),
  event_at      timestamptz NOT NULL DEFAULT now(),
  user_id       uuid,
  user_name     text,
  action        text NOT NULL,
  remarks       text,
  amendment_no  integer
);

CREATE INDEX IF NOT EXISTS idx_po_history_po_id
  ON public.purchase_order_history (po_id, event_at DESC);

-- Events can be inserted but never edited or deleted.
CREATE OR REPLACE FUNCTION public.block_po_history_changes()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Purchase order history is read-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_po_history_readonly ON public.purchase_order_history;
CREATE TRIGGER trg_po_history_readonly
  BEFORE UPDATE OR DELETE ON public.purchase_order_history
  FOR EACH ROW EXECUTE FUNCTION public.block_po_history_changes();

ALTER TABLE public.purchase_order_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_po_history" ON public.purchase_order_history;
CREATE POLICY "auth_read_po_history"
  ON public.purchase_order_history FOR SELECT TO authenticated USING (true);
