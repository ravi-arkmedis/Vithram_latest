-- ============================================================
-- Vithram Operating System - Supplier/Vendor Master &
-- Logistics Provider Master Schema
-- Run this manually in your Supabase SQL editor.
-- Additive only — does not modify or drop any existing table,
-- column, policy, or trigger.
-- ============================================================

-- 1. SUPPLIER / VENDOR MASTER TABLE
CREATE TABLE IF NOT EXISTS public.supplier_vendor_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- 'supplier' or 'vendor'
  party_type TEXT NOT NULL CHECK (party_type IN ('supplier', 'vendor')),

  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  gstin TEXT,

  contact_person TEXT,
  phone TEXT,
  email TEXT,
  payment_terms TEXT,

  -- 'pending' | 'approved' | 'rejected'
  approval_status TEXT NOT NULL DEFAULT 'pending',

  -- Populated when party_type = 'supplier'
  raw_material_name TEXT,
  -- Populated when party_type = 'vendor'
  product_name TEXT,

  status TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'inactive'

  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.supplier_vendor_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "supplier_vendor_master_select_authenticated" ON public.supplier_vendor_master
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "supplier_vendor_master_insert_owner" ON public.supplier_vendor_master
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

CREATE POLICY "supplier_vendor_master_update_owner" ON public.supplier_vendor_master
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

CREATE POLICY "supplier_vendor_master_delete_owner" ON public.supplier_vendor_master
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

DROP TRIGGER IF EXISTS supplier_vendor_master_updated_at ON public.supplier_vendor_master;
CREATE TRIGGER supplier_vendor_master_updated_at
  BEFORE UPDATE ON public.supplier_vendor_master
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- 2. LOGISTICS PROVIDER MASTER TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS public.logistics_provider_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,

  -- e.g. 'Road', 'Rail', 'Air', 'Sea', 'Courier'
  mode_of_operation TEXT,

  contact_person TEXT,
  phone TEXT,
  email TEXT,

  -- e.g. 'Advance', 'Credit', 'COD', 'Net 30'
  payment_type TEXT,

  status TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'inactive'

  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.logistics_provider_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "logistics_provider_master_select_authenticated" ON public.logistics_provider_master
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "logistics_provider_master_insert_owner" ON public.logistics_provider_master
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

CREATE POLICY "logistics_provider_master_update_owner" ON public.logistics_provider_master
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

CREATE POLICY "logistics_provider_master_delete_owner" ON public.logistics_provider_master
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'owner'
    )
  );

DROP TRIGGER IF EXISTS logistics_provider_master_updated_at ON public.logistics_provider_master;
CREATE TRIGGER logistics_provider_master_updated_at
  BEFORE UPDATE ON public.logistics_provider_master
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
