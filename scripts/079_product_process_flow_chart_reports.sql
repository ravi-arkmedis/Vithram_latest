-- ============================================================
-- Vithram Operating System - DES/D/05 Product Process Flow Chart Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "DES-D-05 Product Process Flow Chart" tab in Documents
-- (/dashboard/documents), matching the "PRODUCT PROCESS FLOW CHART" paper
-- form (Doc No: DES/D/05) — Item Name / Item No, a Process No / Process
-- Description step table, Prepared By / Approved By, and the CTQ/SOV/CSR
-- legend.
--
-- Purely additive — does NOT touch the existing "PRD-D-01 Process
-- Flowcharts" reference table (ProcessesReference.tsx) which backs the
-- separate master-data lookup under Documents > Reference Data. That
-- table/screen is left completely untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.product_process_flow_chart_reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'DES/D/05',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '17.12.2022',

  item_name    TEXT,
  item_no      TEXT,

  prepared_by  TEXT,
  approved_by  TEXT,

  -- Ordered list of process steps, stored as JSONB so a chart can hold
  -- any number of steps. Shape:
  --   [ { "process_no": "10", "process_description": "RAW MATERIAL" } ]
  steps        JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id     UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_process_flow_chart_reports_created_at
  ON public.product_process_flow_chart_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_process_flow_chart_reports_order_id
  ON public.product_process_flow_chart_reports(order_id);

ALTER TABLE public.product_process_flow_chart_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "product_process_flow_chart_reports_select_authenticated" ON public.product_process_flow_chart_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "product_process_flow_chart_reports_insert_authenticated" ON public.product_process_flow_chart_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "product_process_flow_chart_reports_update_authenticated" ON public.product_process_flow_chart_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS product_process_flow_chart_reports_updated_at ON public.product_process_flow_chart_reports;
CREATE TRIGGER product_process_flow_chart_reports_updated_at
  BEFORE UPDATE ON public.product_process_flow_chart_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
