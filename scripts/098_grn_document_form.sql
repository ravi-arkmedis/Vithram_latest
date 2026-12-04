-- ============================================================
-- Vithram Operating System - GRN (Documents Hub) Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "GRN" tab in Documents (/dashboard/documents),
-- matching the "Goods Received Note" paper form — Supplier Name /
-- PO.NO/DC.NO / GRN NO header, Invoice No/Date / Date row, a line-items
-- table (S No, Process Description, UOM, Received Qty, Accepted Qty,
-- Rej/New Qty, Status) with a computed Total row, a Remark section, and
-- a Received By / Inspected By / Approved By footer.
--
-- This is a standalone printable-form record, separate from the
-- operational Goods Receipt Notes workflow (public.grn /
-- public.grn_line_items used by /dashboard/grn) — it is purely additive
-- and does not touch any existing table.
--
-- Every record autosaves as the user types (see /api/grn-documents),
-- so it can always be reopened and edited later; `status` just tracks
-- whether the user has explicitly marked it Saved for their own
-- reference.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.grn_document_forms (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Optional free-text label shown alongside the banner for the user's
  -- own reference — the printed form itself has no title field.
  title               TEXT,

  grn_no              TEXT,
  grn_date            DATE,
  supplier_name       TEXT,
  po_dc_no            TEXT,
  invoice_no_date     TEXT,

  -- Flat list of line items, stored as JSONB so the form can hold any
  -- number of rows. Shape:
  --   [ { "process_description": "...", "uom": "...", "received_qty": "...",
  --       "accepted_qty": "...", "rej_new_qty": "...", "status": "..." } ]
  rows                JSONB NOT NULL DEFAULT '[]'::jsonb,

  remark              TEXT,
  received_by         TEXT,
  inspected_by        TEXT,
  approved_by         TEXT,

  -- Draft / Saved — purely informational; every field autosaves
  -- regardless of this value.
  status              TEXT NOT NULL DEFAULT 'Draft',

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id            UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by          UUID REFERENCES auth.users(id),
  updated_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grn_document_forms_created_at
  ON public.grn_document_forms(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_grn_document_forms_order_id
  ON public.grn_document_forms(order_id);

ALTER TABLE public.grn_document_forms ENABLE ROW LEVEL SECURITY;

CREATE POLICY "grn_document_forms_select_authenticated" ON public.grn_document_forms
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "grn_document_forms_insert_authenticated" ON public.grn_document_forms
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "grn_document_forms_update_authenticated" ON public.grn_document_forms
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS grn_document_forms_updated_at ON public.grn_document_forms;
CREATE TRIGGER grn_document_forms_updated_at
  BEFORE UPDATE ON public.grn_document_forms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
