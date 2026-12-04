-- ============================================================
-- Vithram Operating System - Invoice amendments, payments, logistics
-- Run this manually in your Supabase SQL editor AFTER 148_invoices.sql.
--
-- Purely additive. It does not drop, rename or alter the meaning of any
-- existing table or column.
--
--   * invoices (new columns):
--       request_key      - idempotency key sent with "Create Invoice"; a repeated
--                          submit of the same request returns the same Invoice.
--       invoice_details  - Invoice-specific logistics values (Transporter Name,
--                          Transit Insurance, Freight Responsibility, Dispatch
--                          Location, Transport Mode), editable per Invoice.
--       amended_at / amended_by - last amendment audit.
--   * invoice_versions - the earlier saved versions of an Invoice. The
--       invoices row always holds the LATEST version, so lists and OC quantity
--       balances keep reading one row per Invoice.
--   * invoice_payments - recorded payment allocations against an Invoice.
-- ============================================================

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS request_key     TEXT,
  ADD COLUMN IF NOT EXISTS invoice_details JSONB,
  ADD COLUMN IF NOT EXISTS amended_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS amended_by      UUID REFERENCES auth.users(id);

CREATE UNIQUE INDEX IF NOT EXISTS invoices_request_key_uidx
  ON public.invoices (request_key)
  WHERE request_key IS NOT NULL;

-- Earlier versions of an Invoice (amendment_number 0 = the original).
CREATE TABLE IF NOT EXISTS public.invoice_versions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id        UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  amendment_number  INTEGER NOT NULL,
  -- Full copy of the invoices row as it was when this version was current.
  snapshot          JSONB NOT NULL,
  created_by        UUID REFERENCES auth.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT invoice_versions_unique_version UNIQUE (invoice_id, amendment_number)
);

CREATE INDEX IF NOT EXISTS invoice_versions_invoice_id_idx ON public.invoice_versions (invoice_id);

-- Recorded payments against an Invoice.
CREATE TABLE IF NOT EXISTS public.invoice_payments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id    UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  amount        NUMERIC(16, 2) NOT NULL CHECK (amount > 0),
  payment_date  DATE NOT NULL,
  mode          TEXT,
  reference     TEXT,
  notes         TEXT,
  -- Idempotency key so a repeated submit never records the same payment twice.
  request_key   TEXT,
  created_by    UUID REFERENCES auth.users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS invoice_payments_request_key_uidx
  ON public.invoice_payments (request_key)
  WHERE request_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS invoice_payments_invoice_id_idx ON public.invoice_payments (invoice_id);

-- Same access model as invoices: the app reads and writes through the
-- server-side service role, so RLS is enabled with no public policy.
ALTER TABLE public.invoice_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;
