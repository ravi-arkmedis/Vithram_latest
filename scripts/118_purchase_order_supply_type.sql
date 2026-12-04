-- ============================================================
-- 118_purchase_order_supply_type.sql
-- Run manually in the Supabase SQL Editor (safe to re-run).
--
-- Adds purchase_orders.supply_type: 'Within State' or 'Interstate'.
-- NULL means "not selected yet" (allowed on Draft; required to Release).
--
-- Each released version keeps its own value: archived versions are
-- stored as a snapshot of the purchase_orders row (purchase_order_versions.snapshot),
-- and amendment drafts store it inside their JSON content, so no other
-- table needs a change.
--
-- Existing POs are left as NULL. Nothing is dropped or rewritten.
-- ============================================================

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS supply_type text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'purchase_orders_supply_type_check'
       AND conrelid = 'public.purchase_orders'::regclass
  ) THEN
    ALTER TABLE public.purchase_orders
      ADD CONSTRAINT purchase_orders_supply_type_check
      CHECK (supply_type IS NULL OR supply_type IN ('Within State', 'Interstate'));
  END IF;
END $$;
