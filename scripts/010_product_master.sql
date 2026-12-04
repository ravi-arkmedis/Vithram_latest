-- ============================================================
-- Vithram Operating System - Product Master Schema
-- Run this manually in your Supabase SQL editor.
-- ============================================================

-- 1. PRODUCT MASTER TABLE
CREATE TABLE IF NOT EXISTS public.product_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code TEXT NOT NULL UNIQUE,
  product_name TEXT NOT NULL,
  product_family TEXT,
  revision TEXT,
  uom TEXT NOT NULL DEFAULT 'Nos',
  status TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'inactive'
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.product_master ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all products
CREATE POLICY "product_master_select_authenticated" ON public.product_master
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Only owners can insert
CREATE POLICY "product_master_insert_owner" ON public.product_master
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

-- Only owners can update
CREATE POLICY "product_master_update_owner" ON public.product_master
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

-- Only owners can delete
CREATE POLICY "product_master_delete_owner" ON public.product_master
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

-- 2. updated_at trigger (reuses the function created in 002_orders_schema.sql)
DROP TRIGGER IF EXISTS product_master_updated_at ON public.product_master;
CREATE TRIGGER product_master_updated_at
  BEFORE UPDATE ON public.product_master
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
