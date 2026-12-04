-- ============================================================
-- Vithram Operating System - Customer Master Schema
-- Run this manually in your Supabase SQL editor.
-- Additive only — does not modify or drop any existing table,
-- column, policy, or trigger.
-- ============================================================

-- 1. CUSTOMER MASTER TABLE
CREATE TABLE IF NOT EXISTS public.customer_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,

  -- GSTIN (optional, but if provided it must be verified via the
  -- format + checksum check before being marked verified)
  gstin TEXT,
  gstin_verified BOOLEAN NOT NULL DEFAULT FALSE,

  -- Addresses
  billing_address TEXT,
  shipping_address TEXT,

  -- Primary contact
  contact_name TEXT,
  contact_email TEXT,
  contact_mobile TEXT,

  -- Commercial terms
  payment_terms TEXT,

  status TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'inactive'

  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.customer_master ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all customers
CREATE POLICY "customer_master_select_authenticated" ON public.customer_master
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Only owners can insert
CREATE POLICY "customer_master_insert_owner" ON public.customer_master
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

-- Only owners can update (covers edit + deactivate/activate)
CREATE POLICY "customer_master_update_owner" ON public.customer_master
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

-- Only owners can delete (not exposed in UI today, but kept consistent
-- with product_master / operations_master policy shape)
CREATE POLICY "customer_master_delete_owner" ON public.customer_master
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

-- updated_at trigger (reuses the function created in 002_orders_schema.sql)
DROP TRIGGER IF EXISTS customer_master_updated_at ON public.customer_master;
CREATE TRIGGER customer_master_updated_at
  BEFORE UPDATE ON public.customer_master
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- 2. PRODUCT MASTER — additive columns for description & HSN code
-- (existing table from scripts/010_product_master.sql, untouched
-- otherwise — no existing column, policy, or trigger is modified)
-- ============================================================
ALTER TABLE public.product_master
  ADD COLUMN IF NOT EXISTS product_description TEXT,
  ADD COLUMN IF NOT EXISTS hsn_code TEXT;
