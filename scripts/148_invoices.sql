-- ============================================================
-- Vithram Operating System - Invoices (created from an OC)
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Invoices" module (/dashboard/invoices):
--   * Drafts (status = 'draft')  - never numbered by the system, never
--     consume OC quantities.
--   * Issued Invoices (status = 'issued') - carry a final Invoice Number and
--     Invoice Date, and consume OC quantities.
--
-- Purely additive: creates one new table and its indexes. It does not alter
-- any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.invoices (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Every Invoice has a source OC. It is fixed for the life of the Invoice.
  order_id              UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  oc_number             TEXT NOT NULL,
  customer_name         TEXT,

  status                TEXT NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft', 'issued')),
  -- 'full' = Full Invoice / Invoice Remaining Balance, 'partial' = Partial Invoice
  creation_mode         TEXT NOT NULL CHECK (creation_mode IN ('full', 'partial')),

  numbering_mode        TEXT NOT NULL DEFAULT 'automatic'
                          CHECK (numbering_mode IN ('automatic', 'manual')),
  -- Manual number typed while preparing a draft (not final until issued).
  manual_invoice_number TEXT,
  -- Final Invoice Number. NULL for every draft; set once when issued.
  invoice_number        TEXT,
  invoice_date          DATE,
  -- Reserved for Invoice amendments: versions of one Invoice share
  -- invoice_number and are told apart by this number.
  amendment_number      INTEGER NOT NULL DEFAULT 0,

  -- [{ ocLineIndex, quantity, ... }] for drafts; full priced snapshot once issued.
  lines                 JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Computed totals snapshot (issued only): discount, charges, tax, grand total...
  amounts               JSONB,
  -- Buyer / PO / payment-term details copied from the OC when issued.
  oc_snapshot           JSONB,
  grand_total           NUMERIC(16, 2),
  currency              TEXT,

  issued_at             TIMESTAMPTZ,
  created_by            UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- An issued Invoice must always have a number and a date.
  CONSTRAINT invoices_issued_requires_number_and_date
    CHECK (status = 'draft' OR (invoice_number IS NOT NULL AND invoice_date IS NOT NULL))
);

-- Invoice Number uniqueness (case-insensitive, whitespace-trimmed) across
-- every issued Invoice, regardless of numbering mode.
CREATE UNIQUE INDEX IF NOT EXISTS invoices_invoice_number_uidx
  ON public.invoices (LOWER(BTRIM(invoice_number)))
  WHERE invoice_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS invoices_order_id_idx ON public.invoices (order_id);
CREATE INDEX IF NOT EXISTS invoices_status_idx   ON public.invoices (status);

-- Same access model as the other module tables: the app reads and writes
-- through the server-side service role, so RLS is enabled with no public policy.
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
