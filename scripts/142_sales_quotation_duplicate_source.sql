-- ============================================================
-- Vithram Operating System - Sales Quotation: Duplicate Quotation
-- Run this manually in your Supabase SQL editor BEFORE using
-- "Duplicate Quotation".
--
-- Additive only — no existing column, table, policy, trigger or row
-- is modified or dropped.
--
-- A duplicated quotation is saved as a completely separate quotation
-- (its own SQ Number, Amendment 0, its own version group). This column
-- only remembers, for traceability, which saved quotation version it
-- was copied from. It is NOT used for amendment grouping, so the source
-- quotation, its Amendment Number and its amendment history are never
-- affected.
-- ============================================================

ALTER TABLE public.sales_quotations
  ADD COLUMN IF NOT EXISTS duplicated_from_id UUID
    REFERENCES public.sales_quotations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sales_quotations_duplicated_from_id
  ON public.sales_quotations(duplicated_from_id);
