-- ============================================================
-- Vithram Operating System - Debit Note Invoice (PUR/R/05) Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Debit Note Invoice" tab in Documents
-- (/dashboard/documents), matching the "DEBIT NOTE INVOICE" paper form
-- (Doc No: PUR/R/05) — Supplier/Invoice details, a line-items table
-- (Product Description, Drawing No, Material, HSN Code, Qty, UOM,
-- Debit Value/Unit, computed Total), Debit Remarks, Rupees in words,
-- Supplier Document Details, a computed Sub Total/CGST/SGST/IGST/TOTAL
-- summary, and a Prepared by / Authorized Signatory footer.
--
-- Purely additive — does NOT touch the existing simple "PUR-R-05 Debit
-- Note" quick-entry form (DebitNoteForm.tsx) under Documents >
-- Transaction Forms. That form/table is left completely untouched; this
-- new table backs the separate full-detail invoice tab only.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.debit_note_invoice_reports (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's
  -- own reference — the printed form itself has no title field.
  title                       TEXT,
  doc_no                      TEXT NOT NULL DEFAULT 'PUR/R/05',
  rev_no                      TEXT NOT NULL DEFAULT '00',
  rev_date                    TEXT NOT NULL DEFAULT '01.12.2022',

  supplier_name               TEXT,
  supplier_address            TEXT,
  supplier_gstin              TEXT,
  conduct_person              TEXT,
  inv_no                      TEXT,
  inv_date                    TEXT,
  phone_no                    TEXT,

  -- Flat list of line items, stored as JSONB so a note can hold any
  -- number of rows. Shape:
  --   [ { "product_description": "...", "drawing_no": "...",
  --       "material": "...", "hsn_code": "...", "qty": "...",
  --       "uom": "NOS", "debit_value": "..." } ]
  rows                        JSONB NOT NULL DEFAULT '[]'::jsonb,

  debit_remarks               TEXT,
  cgst_rate                   TEXT,
  sgst_rate                   TEXT,
  igst_rate                   TEXT,
  rupees_in_words             TEXT,
  supplier_document_details   TEXT,

  prepared_by                 TEXT,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id                    UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by                  UUID REFERENCES auth.users(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_debit_note_invoice_reports_created_at
  ON public.debit_note_invoice_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_debit_note_invoice_reports_order_id
  ON public.debit_note_invoice_reports(order_id);

ALTER TABLE public.debit_note_invoice_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "debit_note_invoice_reports_select_authenticated" ON public.debit_note_invoice_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "debit_note_invoice_reports_insert_authenticated" ON public.debit_note_invoice_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "debit_note_invoice_reports_update_authenticated" ON public.debit_note_invoice_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS debit_note_invoice_reports_updated_at ON public.debit_note_invoice_reports;
CREATE TRIGGER debit_note_invoice_reports_updated_at
  BEFORE UPDATE ON public.debit_note_invoice_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
