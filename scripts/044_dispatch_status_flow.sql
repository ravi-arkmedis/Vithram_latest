-- 044_dispatch_status_flow.sql
-- Adds the full status-flow columns and updates the PROGRESS_STEPS to match
-- the dispatch detail page:
--   Ready for Dispatch → Packing → Dispatch Documents → Transport → Dispatched → Delivered / Closed
-- Run manually in the Supabase SQL editor.

ALTER TABLE public.dispatch_orders
  ADD COLUMN IF NOT EXISTS ready_for_dispatch_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS packing_at             TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS documents_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS transport_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispatched_at          TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at_v2        TIMESTAMPTZ,   -- renamed to avoid conflict with delivered_at from 043
  ADD COLUMN IF NOT EXISTS closed_at              TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS contact_person         TEXT,
  ADD COLUMN IF NOT EXISTS contact_phone          TEXT,
  ADD COLUMN IF NOT EXISTS billing_contact_person TEXT,
  ADD COLUMN IF NOT EXISTS billing_contact_phone  TEXT,
  ADD COLUMN IF NOT EXISTS added_by               TEXT,
  ADD COLUMN IF NOT EXISTS special_instructions_added_on TIMESTAMPTZ;

-- Update timeline table to accept the new step names
-- (no schema change needed — status is TEXT)

-- Index for status-based filtering
CREATE INDEX IF NOT EXISTS idx_dispatch_orders_status ON public.dispatch_orders(status);
