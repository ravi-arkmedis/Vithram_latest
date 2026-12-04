-- 043_dispatch_detail.sql
-- Adds extra columns to dispatch_orders needed for the full Dispatch Detail
-- page (accessories, serial numbers, special instructions, logistics, timeline,
-- documents, billing address, shipping address, payment terms, delivery terms).
-- Run manually in the Supabase SQL editor.

-- ── Extra header / logistics columns ─────────────────────────────────────────
ALTER TABLE public.dispatch_orders
  ADD COLUMN IF NOT EXISTS pump_model           TEXT,
  ADD COLUMN IF NOT EXISTS serial_no            TEXT,
  ADD COLUMN IF NOT EXISTS billing_address      TEXT,
  ADD COLUMN IF NOT EXISTS shipping_address     TEXT,
  ADD COLUMN IF NOT EXISTS consignee_name       TEXT,
  ADD COLUMN IF NOT EXISTS consignee_address    TEXT,
  ADD COLUMN IF NOT EXISTS delivery_terms       TEXT,        -- e.g. DAP
  ADD COLUMN IF NOT EXISTS payment_terms        TEXT,        -- e.g. 30 Days
  ADD COLUMN IF NOT EXISTS awb_lr_number        TEXT,        -- Air Waybill / LR
  ADD COLUMN IF NOT EXISTS driver_name          TEXT,
  ADD COLUMN IF NOT EXISTS driver_phone         TEXT,
  ADD COLUMN IF NOT EXISTS dispatch_from        TEXT,
  ADD COLUMN IF NOT EXISTS insurance            BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS freight_type         TEXT,        -- Paid / To Pay
  ADD COLUMN IF NOT EXISTS total_packages       INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_weight_kg      NUMERIC(10,3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_volume_cbm     NUMERIC(10,4) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS special_instructions TEXT,
  ADD COLUMN IF NOT EXISTS dispatched_by        TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS in_transit_at        TIMESTAMPTZ;

-- ── Dispatch accessories (Accessories / Components sub-table) ─────────────────
CREATE TABLE IF NOT EXISTS public.dispatch_accessories (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_order_id UUID NOT NULL REFERENCES public.dispatch_orders(id) ON DELETE CASCADE,
  item_description TEXT NOT NULL,
  serial_no       TEXT,
  batch_lot_no    TEXT,
  quantity        NUMERIC(12,3) DEFAULT 1,
  uom             TEXT DEFAULT 'Nos',
  status          TEXT DEFAULT 'Included',    -- Included / Missing / Damaged
  sort_order      INT DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dispatch_accessories_order ON public.dispatch_accessories(dispatch_order_id);

-- ── Dispatch serial numbers ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dispatch_serial_numbers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_order_id UUID NOT NULL REFERENCES public.dispatch_orders(id) ON DELETE CASCADE,
  serial_no       TEXT NOT NULL,
  product         TEXT,
  test_report_no  TEXT,
  qc_status       TEXT DEFAULT 'Approved',    -- Approved / Pending / Rejected
  item_status     TEXT DEFAULT 'Dispatched',  -- Dispatched / In Transit / Delivered
  created_at      TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dispatch_serial_order ON public.dispatch_serial_numbers(dispatch_order_id);

-- ── Dispatch documents ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dispatch_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_order_id UUID NOT NULL REFERENCES public.dispatch_orders(id) ON DELETE CASCADE,
  document_name   TEXT NOT NULL,              -- e.g. Commercial Invoice.pdf
  document_type   TEXT,                       -- Invoice / Packing / Dispatch Note / E-Way / Insurance
  file_size_kb    INT,
  file_url        TEXT,
  uploaded_by     TEXT,
  created_at      TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dispatch_documents_order ON public.dispatch_documents(dispatch_order_id);

-- ── Dispatch timeline (activity log) ─────────────────────────────────────────
-- The main dispatch_orders table status already acts as the progression.
-- This table captures each transition with timestamp + user.
CREATE TABLE IF NOT EXISTS public.dispatch_timeline (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_order_id UUID NOT NULL REFERENCES public.dispatch_orders(id) ON DELETE CASCADE,
  status          TEXT NOT NULL,             -- Ready for Dispatch / Dispatched / In Transit / Delivered / Closed
  occurred_at     TIMESTAMPTZ DEFAULT now(),
  performed_by    TEXT,
  notes           TEXT,
  created_at      TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dispatch_timeline_order ON public.dispatch_timeline(dispatch_order_id);

-- ── RLS (open to authenticated users same as dispatch_orders) ─────────────────
ALTER TABLE public.dispatch_accessories    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatch_serial_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatch_documents      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatch_timeline       ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'dispatch_accessories' AND policyname = 'da_select'
  ) THEN
    CREATE POLICY da_select  ON public.dispatch_accessories    FOR SELECT USING (auth.role() = 'authenticated');
    CREATE POLICY da_insert  ON public.dispatch_accessories    FOR INSERT WITH CHECK (auth.role() = 'authenticated');
    CREATE POLICY da_update  ON public.dispatch_accessories    FOR UPDATE USING (auth.role() = 'authenticated');
    CREATE POLICY da_delete  ON public.dispatch_accessories    FOR DELETE USING (auth.role() = 'authenticated');

    CREATE POLICY dsn_select ON public.dispatch_serial_numbers FOR SELECT USING (auth.role() = 'authenticated');
    CREATE POLICY dsn_insert ON public.dispatch_serial_numbers FOR INSERT WITH CHECK (auth.role() = 'authenticated');

    CREATE POLICY dd_select  ON public.dispatch_documents      FOR SELECT USING (auth.role() = 'authenticated');
    CREATE POLICY dd_insert  ON public.dispatch_documents      FOR INSERT WITH CHECK (auth.role() = 'authenticated');
    CREATE POLICY dd_delete  ON public.dispatch_documents      FOR DELETE USING (auth.role() = 'authenticated');

    CREATE POLICY dt_select  ON public.dispatch_timeline       FOR SELECT USING (auth.role() = 'authenticated');
    CREATE POLICY dt_insert  ON public.dispatch_timeline       FOR INSERT WITH CHECK (auth.role() = 'authenticated');
  END IF;
END $$;
