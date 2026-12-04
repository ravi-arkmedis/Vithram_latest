-- ============================================================
-- Vithram Operating System - PLAN-R-02 Work Order Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "PLAN-R-02 Work Order" tab on /dashboard/work-orders,
-- matching the "WORK ORDER" paper form (Doc No: PLN/R/02).
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.plan_work_orders (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_no                 TEXT NOT NULL DEFAULT 'PLN/R/02',
  rev_no                 TEXT NOT NULL DEFAULT '00',
  rev_date               TEXT NOT NULL DEFAULT '01.12.2022',
  work_order_no          TEXT NOT NULL,
  wo_date                TEXT,
  product_description    TEXT,
  customer_po_no         TEXT,
  customer_po_date       TEXT,
  customer_name          TEXT,
  req_date               TEXT,
  req_qty                TEXT,
  dc_inv_no              TEXT,
  dc_inv_date            TEXT,
  machine_sl_no          TEXT,
  customer_requirements  TEXT,
  process_explanation    TEXT,
  issued_by              TEXT,
  received_by            TEXT,
  created_by             UUID REFERENCES auth.users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plan_work_orders_created_at
  ON public.plan_work_orders(created_at DESC);

ALTER TABLE public.plan_work_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plan_work_orders_select_authenticated" ON public.plan_work_orders
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "plan_work_orders_insert_authenticated" ON public.plan_work_orders
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "plan_work_orders_update_authenticated" ON public.plan_work_orders
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "plan_work_orders_delete_authenticated" ON public.plan_work_orders
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS plan_work_orders_updated_at ON public.plan_work_orders;
CREATE TRIGGER plan_work_orders_updated_at
  BEFORE UPDATE ON public.plan_work_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
