-- ============================================================
-- Vithram Operating System - Order Creation (OC):
--   1. Exact link from an OC to the saved quotation version it was
--      prepared from, plus the Quotation Amendment Number.
--   2. Registry of customized item configurations created through
--      OC lines (searchable / reusable across customers and orders).
-- Run this manually in your Supabase SQL editor.
--
-- Additive only — no existing column, table, policy or trigger is
-- modified or dropped. Existing orders keep working unchanged
-- (quotation_id / quotation_amendment simply stay NULL).
-- ============================================================

-- 1. orders: link to exact quotation version -------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS quotation_id UUID REFERENCES public.sales_quotations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quotation_amendment TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_quotation_id
  ON public.orders(quotation_id);

-- 2. Customized item configurations ----------------------------------
CREATE TABLE IF NOT EXISTS public.customized_item_configs (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The final Customized Item ID. Not required to exist in Product Master.
  customized_item_id   TEXT NOT NULL,
  description          TEXT,
  -- Standard Product this customization was derived from
  source_product_id    UUID,
  source_product_code  TEXT,
  source_product_name  TEXT,
  uom                  TEXT,
  hsn_code             TEXT,
  -- The OC line that first saved this configuration
  source_order_id      UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  source_order_number  TEXT,
  source_line_no       INTEGER,
  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One configuration per Customized Item ID (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS uq_customized_item_configs_item_id
  ON public.customized_item_configs (UPPER(customized_item_id));

CREATE INDEX IF NOT EXISTS idx_customized_item_configs_source_product
  ON public.customized_item_configs (source_product_code);

ALTER TABLE public.customized_item_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "customized_item_configs_select_authenticated" ON public.customized_item_configs
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "customized_item_configs_insert_authenticated" ON public.customized_item_configs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
