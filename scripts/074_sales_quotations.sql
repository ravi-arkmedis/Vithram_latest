-- ============================================================
-- Vithram Operating System - Sales Quotation Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Sales Quotation" tab in Documents (/dashboard/documents),
-- matching the "Sales Quotation" paper form — Supplier/Buyer/Delivery
-- Location blocks, an SQ Details header, a line-items table with
-- HSN/Qty/Rate/Taxable/CGST/SGST/Total columns, an amount-in-words
-- section, a CGST/SGST/IGST/Cess tax summary, Comments, and a footer
-- with Bank Details and Authorised Signatory.
--
-- Purely additive — does not touch any existing forms or tables.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.sales_quotations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the title for the user's own
  -- reference — the printed form itself has no title field.
  title               TEXT,

  -- SQ Details header
  sq_number           TEXT,
  sq_date             TEXT,
  delivery_date       TEXT,
  amendment           TEXT,
  enquiry_no          TEXT,
  no_of_items         TEXT,
  payment_terms       TEXT,
  total_amount        TEXT,

  -- Supplier / Buyer / Delivery Location (free-text address blocks)
  supplier_details    TEXT,
  buyer_details        TEXT,
  delivery_location    TEXT,

  -- Line items, one entry per row, stored as JSONB so the sheet can hold
  -- any number of rows. Shape:
  --   [ { "description": "...", "item_id": "...", "hsn_code": "...",
  --       "delivery_date": "...", "quantity": "...", "unit": "...",
  --       "rate": "...", "cgst_rate": "...", "sgst_rate": "..." } ]
  -- Taxable/CGST/SGST/Total amounts are derived from quantity, rate and
  -- the tax rates at render time and are not persisted separately.
  rows                JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Amount in words (manual, matching the paper form)
  sq_amount_words      TEXT,
  cgst_words           TEXT,
  sgst_words           TEXT,

  -- Additional tax lines not derived from the line items table
  igst_total           TEXT,
  cess_total           TEXT,

  comments             TEXT,

  -- Footer
  payment_terms_footer TEXT,
  terms_and_conditions TEXT,
  bank_name            TEXT,
  ac_name              TEXT,
  ac_number            TEXT,
  branch               TEXT,
  ifsc_code            TEXT,
  micr_code            TEXT,
  swift_code           TEXT,

  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_quotations_created_at
  ON public.sales_quotations(created_at DESC);

ALTER TABLE public.sales_quotations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sales_quotations_select_authenticated" ON public.sales_quotations
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "sales_quotations_insert_authenticated" ON public.sales_quotations
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "sales_quotations_update_authenticated" ON public.sales_quotations
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS sales_quotations_updated_at ON public.sales_quotations;
CREATE TRIGGER sales_quotations_updated_at
  BEFORE UPDATE ON public.sales_quotations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
