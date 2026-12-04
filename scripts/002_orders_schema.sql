-- ============================================================
-- Vithram Operating System - Orders Schema
-- Run this manually in your Supabase SQL editor AFTER 001_auth_schema.sql
-- ============================================================

-- 1. ORDERS TABLE
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,

  -- Customer Information
  customer_name TEXT,
  customer_code TEXT,
  contact_person TEXT,
  mobile_number TEXT,
  email TEXT,
  gst_number TEXT,
  pan_number TEXT,
  billing_address TEXT,
  shipping_address TEXT,
  state TEXT,
  country TEXT,
  pincode TEXT,

  -- Commercial Information
  customer_po_number TEXT,
  po_date DATE,
  po_value NUMERIC DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  quotation_number TEXT,
  quotation_date DATE,
  revision_number TEXT,
  sales_person TEXT,

  -- Product Line Items (stored as JSONB array)
  line_items JSONB NOT NULL DEFAULT '[]',

  -- Delivery Information
  required_delivery_date DATE,
  partial_dispatch_allowed BOOLEAN DEFAULT FALSE,
  delivery_priority TEXT DEFAULT 'normal',
  project_name TEXT,

  -- Payment Terms
  advance_percentage NUMERIC DEFAULT 0,
  advance_amount NUMERIC DEFAULT 0,
  credit_days INT DEFAULT 0,
  payment_terms TEXT,
  milestone_based_payment BOOLEAN DEFAULT FALSE,

  -- Logistics Terms
  freight_scope TEXT DEFAULT 'vithram',
  insurance_scope TEXT DEFAULT 'vithram',
  dispatch_location TEXT,
  transport_mode TEXT,

  -- Technical Information
  product_type TEXT,
  pump_type TEXT,
  material_grade TEXT,
  pressure_rating TEXT,
  special_requirements TEXT,
  customer_specifications TEXT,

  -- Manufacturing Complexity
  product_category TEXT DEFAULT 'standard',
  number_of_components INT DEFAULT 0,
  estimated_work_centres INT DEFAULT 0,
  estimated_production_hours NUMERIC DEFAULT 0,
  estimated_material_cost NUMERIC DEFAULT 0,

  -- Internal Assignment
  sales_owner TEXT,
  project_owner TEXT,
  planning_owner TEXT,
  engineering_owner TEXT,

  -- Risk Assessment
  new_design BOOLEAN DEFAULT FALSE,
  imported_material BOOLEAN DEFAULT FALSE,
  critical_delivery BOOLEAN DEFAULT FALSE,
  customer_outstanding BOOLEAN DEFAULT FALSE,
  advance_pending BOOLEAN DEFAULT FALSE,
  risk_score TEXT DEFAULT 'low',

  -- Order meta
  total_order_value NUMERIC DEFAULT 0,
  current_stage TEXT DEFAULT 'sales',
  status TEXT DEFAULT 'pending',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all orders
CREATE POLICY "orders_select_authenticated" ON public.orders
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Authenticated users can create orders
CREATE POLICY "orders_insert_authenticated" ON public.orders
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Creators and owners can update orders
CREATE POLICY "orders_update_authenticated" ON public.orders
  FOR UPDATE USING (auth.uid() IS NOT NULL);


-- 2. ORDER DOCUMENTS TABLE
-- Stores metadata about uploaded files; actual files live in the "files" bucket
CREATE TABLE IF NOT EXISTS public.order_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,          -- 'PO Copy', 'Quotation', 'Technical Spec', etc.
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,         -- path inside the Supabase "files" bucket
  file_size BIGINT,
  mime_type TEXT,
  uploaded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.order_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_documents_select_authenticated" ON public.order_documents
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "order_documents_insert_authenticated" ON public.order_documents
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "order_documents_delete_authenticated" ON public.order_documents
  FOR DELETE USING (auth.uid() IS NOT NULL);


-- 3. ORDER CHECKLISTS TABLE
-- When an order is created, one row per checklist_item is inserted here.
-- Each row tracks completion state for that specific item on that specific order.
CREATE TABLE IF NOT EXISTS public.order_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  checklist_item_id UUID NOT NULL REFERENCES public.checklist_items(id) ON DELETE CASCADE,
  department TEXT NOT NULL,
  item TEXT NOT NULL,
  mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  sequence INT NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_by UUID REFERENCES auth.users(id),
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(order_id, checklist_item_id)
);

ALTER TABLE public.order_checklists ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_checklists_select_authenticated" ON public.order_checklists
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "order_checklists_insert_authenticated" ON public.order_checklists
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "order_checklists_update_authenticated" ON public.order_checklists
  FOR UPDATE USING (auth.uid() IS NOT NULL);


-- 4. updated_at TRIGGER for orders
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_updated_at ON public.orders;
CREATE TRIGGER orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- STORAGE: Make sure the "files" bucket exists.
-- If you haven't created it yet, run:
--   INSERT INTO storage.buckets (id, name, public) VALUES ('files', 'files', false);
-- And add an RLS policy:
--   CREATE POLICY "files_authenticated" ON storage.objects FOR ALL
--     USING (bucket_id = 'files' AND auth.uid() IS NOT NULL)
--     WITH CHECK (bucket_id = 'files' AND auth.uid() IS NOT NULL);
-- ============================================================
