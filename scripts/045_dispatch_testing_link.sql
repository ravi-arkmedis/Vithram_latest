-- 045_dispatch_testing_link.sql
-- Links dispatch_orders back to the testing_orders that produced them,
-- and adds missing status-flow timestamp columns.
-- Run manually in the Supabase SQL editor.

ALTER TABLE public.dispatch_orders
  ADD COLUMN IF NOT EXISTS testing_order_id    UUID,
  ADD COLUMN IF NOT EXISTS testing_order_no    TEXT,
  ADD COLUMN IF NOT EXISTS ready_for_dispatch_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS packing_at            TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS documents_at          TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS transport_at          TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispatched_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_at             TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS contact_person        TEXT,
  ADD COLUMN IF NOT EXISTS contact_phone         TEXT,
  ADD COLUMN IF NOT EXISTS billing_contact_person TEXT,
  ADD COLUMN IF NOT EXISTS billing_contact_phone  TEXT,
  ADD COLUMN IF NOT EXISTS added_by              TEXT,
  ADD COLUMN IF NOT EXISTS special_instructions_added_on TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_dispatch_testing_order ON public.dispatch_orders(testing_order_id);
