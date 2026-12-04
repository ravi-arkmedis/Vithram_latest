-- 115: Supplier Address (optional, free text) on the Supplier / Vendor Master.
-- Run this manually in the Supabase SQL editor. It is safe to run more than once.
ALTER TABLE public.supplier_vendor_master
  ADD COLUMN IF NOT EXISTS address text;
