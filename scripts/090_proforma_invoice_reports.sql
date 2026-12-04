-- ============================================================
-- Vithram Operating System - Proforma Invoice Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Proforma Invoice" tab in Documents
-- (/dashboard/documents), matching the "PROFORMA INVOICE" paper form —
-- P.I No header, Customer / Ship To blocks, a Cust PO No / Order Confn
-- No / Mode of Transport / Payment Terms grid alongside an
-- invoice-type note box, a line-items table (Item Description, Item
-- Code, Qty, Unit Rate, computed Amount), a computed Sub Total /
-- Packing / Freight / Basic Total / CGST / SGST / IGST / Round Off /
-- Grand Total / Advance Received / Balance Payment summary alongside
-- "Payment to be made to" bank details, Rupees in words, and a
-- Prepared By / Authorised Signatory footer.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.proforma_invoice_reports (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's
  -- own reference — the printed form itself has no title field.
  title                       TEXT,
  pi_no                       TEXT,

  customer_name               TEXT,
  customer_address            TEXT,
  customer_gstin              TEXT,
  ship_to_name                TEXT,
  ship_to_address             TEXT,
  ship_to_gstin               TEXT,

  cust_po_no                  TEXT,
  order_confn_no              TEXT,
  mode_of_transport           TEXT,
  payment_terms               TEXT,
  invoice_note                TEXT,

  -- Flat list of line items, stored as JSONB so an invoice can hold any
  -- number of rows. Shape:
  --   [ { "item_description": "...", "item_code": "...", "qty": "...",
  --       "unit_rate": "..." } ]
  rows                        JSONB NOT NULL DEFAULT '[]'::jsonb,

  packing_charges              TEXT,
  freight_charges               TEXT,
  cgst_rate                    TEXT,
  sgst_rate                    TEXT,
  igst_rate                    TEXT,
  round_off                    TEXT,
  advance_received             TEXT,

  bank_account_name           TEXT,
  bank_account_no             TEXT,
  bank_ifsc                   TEXT,
  bank_name                   TEXT,
  bank_branch                 TEXT,

  rupees_in_words             TEXT,

  prepared_by                 TEXT,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id                    UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by                  UUID REFERENCES auth.users(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proforma_invoice_reports_created_at
  ON public.proforma_invoice_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_proforma_invoice_reports_order_id
  ON public.proforma_invoice_reports(order_id);

ALTER TABLE public.proforma_invoice_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "proforma_invoice_reports_select_authenticated" ON public.proforma_invoice_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "proforma_invoice_reports_insert_authenticated" ON public.proforma_invoice_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "proforma_invoice_reports_update_authenticated" ON public.proforma_invoice_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS proforma_invoice_reports_updated_at ON public.proforma_invoice_reports;
CREATE TRIGGER proforma_invoice_reports_updated_at
  BEFORE UPDATE ON public.proforma_invoice_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
