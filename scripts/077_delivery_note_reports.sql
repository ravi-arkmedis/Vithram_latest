-- ============================================================
-- Vithram Operating System - Delivery Note (DC Format) Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Delivery Note (DC Format)" tab in Documents
-- (/dashboard/documents), matching the "DELIVERY NOTE" paper form —
-- Delivery Note No/Dated/Despatched-through details, Bill To /
-- Delivery To, a line-items table (Product Particulars, Work Order,
-- Item Code, Qty, Unit Price, computed Total Amount), a purpose note,
-- Packing & Forwarding / Freight / CGST / SGST / IGST / Transit
-- Insurance / Rounded Off / Grand Total, and a signatory footer.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.delivery_note_reports (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the record for the user's
  -- own reference — the printed form itself has no such field.
  title                TEXT,

  dn_number            TEXT,
  dn_date              TEXT,
  despatched_through   TEXT,
  required_date        TEXT,
  suppliers_ref        TEXT,
  other_reference      TEXT,
  despatch_doc_no      TEXT,
  despatch_doc_date    TEXT,

  bill_to              TEXT,
  delivery_to          TEXT,

  -- Flat list of line items, stored as JSONB so a note can hold any
  -- number of rows. Shape:
  --   [ { "product_particulars": "...", "work_order": "...",
  --       "item_code": "...", "qty": "...", "unit": "Nos",
  --       "unit_price": "..." } ]
  rows                 JSONB NOT NULL DEFAULT '[]'::jsonb,

  purpose_note         TEXT,

  packing_forwarding   TEXT,
  freight              TEXT,
  cgst_rate            TEXT,
  sgst_rate            TEXT,
  igst_rate            TEXT,
  transit_insurance    TEXT,
  rounded_off          TEXT,

  prepared_by          TEXT,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id             UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_note_reports_created_at
  ON public.delivery_note_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_note_reports_order_id
  ON public.delivery_note_reports(order_id);

ALTER TABLE public.delivery_note_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "delivery_note_reports_select_authenticated" ON public.delivery_note_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "delivery_note_reports_insert_authenticated" ON public.delivery_note_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "delivery_note_reports_update_authenticated" ON public.delivery_note_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS delivery_note_reports_updated_at ON public.delivery_note_reports;
CREATE TRIGGER delivery_note_reports_updated_at
  BEFORE UPDATE ON public.delivery_note_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
