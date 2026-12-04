-- 113: Supplier Type on Supplier Master + private storage bucket for Purchase Order attachments.
-- Run this manually in the Supabase SQL editor. It is safe to run more than once.

-- 1. Supplier Type (optional) on the Supplier / Vendor Master.
--    The Purchase Order screen autofills this value when a supplier is selected.
ALTER TABLE public.supplier_vendor_master
  ADD COLUMN IF NOT EXISTS supplier_type text;

-- 2. Private bucket for Purchase Order attachments (max 20 MB per file).
--    Files are stored as <po_id>/<file_id>.<ext>. Access happens only through the
--    authenticated /api/purchase-orders/[id]/attachments route (service role + signed URLs).
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('po-attachments', 'po-attachments', false, 20971520)
ON CONFLICT (id) DO UPDATE
  SET file_size_limit = EXCLUDED.file_size_limit,
      public = false;
