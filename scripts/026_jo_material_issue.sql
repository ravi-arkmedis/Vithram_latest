-- ============================================================
-- 026_jo_material_issue.sql  —  JO Material Issue & Vendor Return tracking
-- Run in Supabase SQL Editor after 025_po_wo_link.sql
-- No FK REFERENCES to avoid schema-resolution errors.
-- ============================================================

-- Add material issue / return tracking columns to job_orders
ALTER TABLE job_orders
  ADD COLUMN IF NOT EXISTS material_issue_status  TEXT NOT NULL DEFAULT 'Not Issued',
  -- Not Issued | Issued | Partially Issued
  ADD COLUMN IF NOT EXISTS issued_qty             NUMERIC(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS material_return_status TEXT NOT NULL DEFAULT 'Pending',
  -- Pending | Returned | Partially Returned
  ADD COLUMN IF NOT EXISTS returned_qty           NUMERIC(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS actual_return_date     DATE,
  ADD COLUMN IF NOT EXISTS return_dc_number       TEXT,
  ADD COLUMN IF NOT EXISTS return_vehicle_no      TEXT,
  ADD COLUMN IF NOT EXISTS return_remarks         TEXT;

-- ── jo_vendor_returns ─────────────────────────────────────────────────────────
-- One row per batch of material returned by vendor for a JO.
-- After return, material goes to incoming QC, then Stores.
CREATE TABLE IF NOT EXISTS public.jo_vendor_returns (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Link back to JO (plain uuid, no FK constraint)
  job_order_id        UUID NOT NULL,
  jo_number           TEXT,

  -- What was returned
  component_code      TEXT,
  component_name      TEXT,
  uom                 TEXT,
  returned_qty        NUMERIC(12,3) NOT NULL DEFAULT 0,

  -- Return logistics
  return_date         DATE NOT NULL DEFAULT CURRENT_DATE,
  dc_number           TEXT,
  vehicle_no          TEXT,
  vendor_code         TEXT,
  vendor_name         TEXT,

  -- QC after return
  qc_required         TEXT NOT NULL DEFAULT 'Yes',
  qc_status           TEXT NOT NULL DEFAULT 'Pending',
  -- Pending | Accepted | Rejected
  accepted_qty        NUMERIC(12,3) NOT NULL DEFAULT 0,
  rejected_qty        NUMERIC(12,3) NOT NULL DEFAULT 0,
  inspector_name      TEXT,
  qc_date             DATE,
  qc_remarks          TEXT,

  -- Destination after QC acceptance
  destination         TEXT NOT NULL DEFAULT 'Next Operation',
  -- Next Operation | Stores | Assembly

  -- Linked GRN if one was raised for this return
  grn_id              UUID,
  grn_number          TEXT,

  remarks             TEXT,

  -- Audit
  created_by          UUID,
  updated_by          UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_jo_return_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_jo_return_updated_at ON public.jo_vendor_returns;
CREATE TRIGGER trg_jo_return_updated_at
  BEFORE UPDATE ON public.jo_vendor_returns
  FOR EACH ROW EXECUTE FUNCTION public.set_jo_return_updated_at();

-- RLS
ALTER TABLE public.jo_vendor_returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_jo_returns"   ON public.jo_vendor_returns;
DROP POLICY IF EXISTS "auth_insert_jo_returns" ON public.jo_vendor_returns;
DROP POLICY IF EXISTS "auth_update_jo_returns" ON public.jo_vendor_returns;

CREATE POLICY "auth_read_jo_returns"   ON public.jo_vendor_returns FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_jo_returns" ON public.jo_vendor_returns FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_jo_returns" ON public.jo_vendor_returns FOR UPDATE TO authenticated USING (true);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_jo_returns_jo_id  ON public.jo_vendor_returns(job_order_id);
CREATE INDEX IF NOT EXISTS idx_jo_returns_status ON public.jo_vendor_returns(qc_status);
