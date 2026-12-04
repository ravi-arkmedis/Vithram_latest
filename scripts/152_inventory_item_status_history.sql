-- ============================================================
-- 152_inventory_item_status_history.sql
-- Run manually in the Supabase SQL Editor.
-- Adds an audit table for Inventory Item Active/Inactive status
-- changes (reason, user, date/time). No existing table is altered
-- and no existing data is touched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.inventory_item_status_history (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id          uuid        NOT NULL REFERENCES public.inventory_items(id),
  item_code        text,
  from_status      text,
  to_status        text        NOT NULL,
  reason           text        NOT NULL,
  changed_by       uuid,
  changed_by_name  text,
  changed_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_item_status_history_item
  ON public.inventory_item_status_history (item_id, changed_at DESC);

ALTER TABLE public.inventory_item_status_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'inventory_item_status_history'
      AND policyname = 'inventory_item_status_history_read'
  ) THEN
    CREATE POLICY "inventory_item_status_history_read"
      ON public.inventory_item_status_history
      FOR SELECT TO authenticated USING (true);
  END IF;
END $$;
