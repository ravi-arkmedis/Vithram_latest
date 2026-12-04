-- ============================================================
-- 112_purchase_order_supplier_address_items.sql
-- Run manually in the Supabase SQL Editor (safe to re-run).
--
-- Additive only. No existing column, table, trigger or row is changed or dropped.
--
--   1. supplier_vendor_addresses : multiple saved addresses (locations) per
--      Supplier / Vendor Master record, exactly one marked default.
--      Addresses are maintained ONLY in Supplier Master; the Purchase Order
--      screen just reads and picks from them.
--   2. purchase_orders : supplier_id, supplier_address_id, supplier_address
--      (a snapshot of the chosen address, so a PO keeps the address it was
--      raised with even if the master is edited later).
--
-- Per-line data for the new Items table (item category, HSN, GST %, current
-- stock snapshot, delivery date, ...) lives inside the existing
-- purchase_orders.line_items JSONB column, so it needs no schema change.
-- ============================================================

-- ── 1. Supplier / Vendor addresses ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.supplier_vendor_addresses (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id    uuid NOT NULL REFERENCES public.supplier_vendor_master(id) ON DELETE CASCADE,
  label          text NOT NULL,              -- location name, e.g. "Head Office", "Plant 2"
  address_line1  text NOT NULL,
  address_line2  text,
  city           text,
  state          text,
  pincode        text,
  country        text NOT NULL DEFAULT 'India',
  is_default     boolean NOT NULL DEFAULT false,
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_supplier_vendor_addresses_supplier
  ON public.supplier_vendor_addresses (supplier_id);

-- At most one default address per supplier.
CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_vendor_addresses_one_default
  ON public.supplier_vendor_addresses (supplier_id) WHERE is_default;

CREATE OR REPLACE FUNCTION public.set_supplier_vendor_address_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_supplier_vendor_address_updated_at ON public.supplier_vendor_addresses;
CREATE TRIGGER trg_supplier_vendor_address_updated_at
  BEFORE UPDATE ON public.supplier_vendor_addresses
  FOR EACH ROW EXECUTE FUNCTION public.set_supplier_vendor_address_updated_at();

ALTER TABLE public.supplier_vendor_addresses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_supplier_vendor_addresses" ON public.supplier_vendor_addresses;
CREATE POLICY "auth_read_supplier_vendor_addresses"
  ON public.supplier_vendor_addresses FOR SELECT TO authenticated USING (true);
-- Writes go through the Supplier Master API (service role, owner-only check in the route).

-- ── 2. purchase_orders: supplier link + address snapshot ─────────────────────
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS supplier_id         uuid;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS supplier_address_id uuid;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS supplier_address    jsonb;
