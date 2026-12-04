-- Job Order Section 5 (Vendor Information) and Section 6 (Material Information)
-- Run manually (Supabase SQL editor) AFTER 175 to 179. Safe to run more than once.
-- Additive only: no existing column, row, policy or trigger is changed or removed
-- (a NEW trigger function is added; the Section 1 protection from 175/178 is left as it is).
--
-- Section 5: the Job Order keeps a link to the real Vendor Master record it was prepared for.
--   vendor_code / vendor_name / contact_person / phone / email stay on the Job Order as the
--   values saved for this Job Order (contacts can be corrected on the Job Order only; the Vendor
--   Master is never written from the Job Order).
-- Section 6: each material row of a normal first Job Order keeps the link to the confirmed Stores
--   issue line it came from (GRN, heat, stock source, reservation), so the Job Order shows what
--   Stores really issued and the same issued material is not offered or dispatched twice.
--   The old "condition" column is kept so existing rows stay readable; the form no longer writes it.

-- ─── Section 5: vendor link ──────────────────────────────────────────────────
ALTER TABLE public.job_orders
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.supplier_vendor_master(id);

CREATE INDEX IF NOT EXISTS idx_job_orders_vendor_id
  ON public.job_orders (vendor_id)
  WHERE vendor_id IS NOT NULL;

-- Once a Job Order has left Draft (Release & Send, Hold, Cancel) its vendor and contact values are fixed.
CREATE OR REPLACE FUNCTION public.protect_job_order_vendor()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF lower(COALESCE(OLD.status, 'draft')) <> 'draft'
     AND (NEW.vendor_id      IS DISTINCT FROM OLD.vendor_id
          OR NEW.vendor_code    IS DISTINCT FROM OLD.vendor_code
          OR NEW.vendor_name    IS DISTINCT FROM OLD.vendor_name
          OR NEW.contact_person IS DISTINCT FROM OLD.contact_person
          OR NEW.phone          IS DISTINCT FROM OLD.phone
          OR NEW.email          IS DISTINCT FROM OLD.email) THEN
    RAISE EXCEPTION 'Vendor Information cannot be changed after the Job Order is released.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_jo_protect_vendor ON public.job_orders;
CREATE TRIGGER trg_jo_protect_vendor
  BEFORE UPDATE ON public.job_orders
  FOR EACH ROW EXECUTE FUNCTION public.protect_job_order_vendor();

-- ─── Section 6: link of each material row to its confirmed Stores issue line ──
ALTER TABLE public.job_order_materials
  ADD COLUMN IF NOT EXISTS stores_issue_id      UUID,
  ADD COLUMN IF NOT EXISTS stores_issue_line_id UUID,
  ADD COLUMN IF NOT EXISTS material_issue_id    UUID,
  ADD COLUMN IF NOT EXISTS stock_source_id      UUID,
  ADD COLUMN IF NOT EXISTS grn_id               UUID,
  ADD COLUMN IF NOT EXISTS grn_number           TEXT,
  ADD COLUMN IF NOT EXISTS grn_line_item_id     UUID,
  ADD COLUMN IF NOT EXISTS heat_source_id       UUID,
  ADD COLUMN IF NOT EXISTS testing_entry_id     UUID;

CREATE INDEX IF NOT EXISTS idx_job_order_materials_issue_line
  ON public.job_order_materials (stores_issue_line_id)
  WHERE stores_issue_line_id IS NOT NULL;
