-- ============================================================
-- Vithram Operating System - PUR/D/02 Purchase Order (document
-- form) Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "PUR-D-02 Purchase Order" tab in Documents
-- (/dashboard/documents), matching the "PURCHASE ORDER" paper form
-- (Doc No: PUR/D/02) — Purchase Order No./Date, Order Status, To /
-- Supplier Code / Supplier Ref. / Our Ref., the S.No / Description /
-- Specification / Unit / Qty / Price per Unit / Amount table, Payment
-- Details / Deliver / Inspection report alongside TNGST / CST /
-- Surcharge / Total Amount, and the Prepared by / Authorized Signatory
-- footer.
--
-- Purely additive and named "purchase_order_document_reports" (not
-- "purchase_orders") so it does NOT touch or collide with the existing
-- `purchase_orders` operational table (scripts/017_purchase_orders.sql)
-- used by the procurement/work-order flow, nor the separate read-only
-- "PUR-D-02 Purchase Orders" master-list option in the Documents >
-- Reference Data dropdown / PurchaseOrdersReference. Both are left
-- completely untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.purchase_order_document_reports (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                  TEXT,
  doc_no                 TEXT NOT NULL DEFAULT 'PUR/D/02',
  rev_no                 TEXT NOT NULL DEFAULT '00',
  rev_date               TEXT NOT NULL DEFAULT '01.12.2022',

  po_no                  TEXT,
  po_date                TEXT,
  order_status           TEXT,
  to_address             TEXT,
  supplier_code          TEXT,
  supplier_ref           TEXT,
  our_ref                TEXT,

  -- Flat list — every row is one line item, stored as JSONB so a sheet can
  -- hold any number of rows. Shape:
  --   [ { "description": "...", "specification": "...", "unit": "...",
  --       "qty": "...", "price_per_unit": "..." } ]
  rows                   JSONB NOT NULL DEFAULT '[]'::jsonb,

  payment_details        TEXT,
  deliver                 TEXT,
  inspection_required      TEXT,
  tngst_rate              TEXT,
  cst_rate                TEXT,
  surcharge_rate          TEXT,

  prepared_by            TEXT,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id               UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by             UUID REFERENCES auth.users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purchase_order_document_reports_created_at
  ON public.purchase_order_document_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchase_order_document_reports_order_id
  ON public.purchase_order_document_reports(order_id);

ALTER TABLE public.purchase_order_document_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "purchase_order_document_reports_select_authenticated" ON public.purchase_order_document_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "purchase_order_document_reports_insert_authenticated" ON public.purchase_order_document_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "purchase_order_document_reports_update_authenticated" ON public.purchase_order_document_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS purchase_order_document_reports_updated_at ON public.purchase_order_document_reports;
CREATE TRIGGER purchase_order_document_reports_updated_at
  BEFORE UPDATE ON public.purchase_order_document_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
