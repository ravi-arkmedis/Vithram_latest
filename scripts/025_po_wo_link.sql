-- ============================================================
-- 025_po_wo_link.sql  —  Add WO / Routing Operation link to purchase_orders
-- Run in Supabase SQL Editor after 024_grn.sql
-- Plain uuid columns — no FK REFERENCES to avoid schema-resolution errors.
-- ============================================================

-- Add work_order_id column (plain uuid, no FK constraint)
ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS work_order_id        uuid,
  ADD COLUMN IF NOT EXISTS wo_number            text,
  ADD COLUMN IF NOT EXISTS routing_operation_id uuid,
  ADD COLUMN IF NOT EXISTS operation_no         text,
  ADD COLUMN IF NOT EXISTS operation_name       text;

-- Index for fast lookup by WO
CREATE INDEX IF NOT EXISTS idx_po_work_order_id ON public.purchase_orders(work_order_id);
