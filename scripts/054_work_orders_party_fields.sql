-- ============================================================
-- Vithram Operating System - Work Orders: optional Vendor/Supplier link
-- Run this manually in your Supabase SQL editor.
-- Additive only — does not modify or drop any existing table,
-- column, policy, or trigger.
-- ============================================================

ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS party_id UUID REFERENCES public.supplier_vendor_master(id),
  ADD COLUMN IF NOT EXISTS party_type TEXT,             -- 'supplier' | 'vendor'
  ADD COLUMN IF NOT EXISTS party_code TEXT,
  ADD COLUMN IF NOT EXISTS party_name TEXT,
  ADD COLUMN IF NOT EXISTS party_contact_person TEXT,
  ADD COLUMN IF NOT EXISTS party_phone TEXT,
  ADD COLUMN IF NOT EXISTS party_email TEXT;
