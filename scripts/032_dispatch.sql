-- =============================================================
-- 032_dispatch.sql
-- Creates dispatch_orders table.
-- Dispatch is the final step: marking the finished item as
-- shipped to the customer. Closing the WO and updating the CO stage.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.dispatch_orders (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Auto-generated DO number
  do_number             text UNIQUE NOT NULL DEFAULT '',

  -- Source references (plain uuid, no FK constraints)
  order_id              uuid,
  order_number          text,
  customer_name         text,
  customer_order_no     text,
  customer_po_number    text,

  work_order_id         uuid,
  wo_number             text,

  assembly_order_id     uuid,
  asm_number            text,

  -- Item details
  component_code        text,
  component_name        text,
  uom                   text,
  dispatch_qty          numeric(12,3) DEFAULT 0,

  -- Dispatch details
  dispatch_date         date DEFAULT CURRENT_DATE,
  delivery_address      text,
  transport_mode        text,            -- Road / Rail / Air / Courier
  transporter_name      text,
  vehicle_number        text,
  lr_number             text,            -- Lorry Receipt
  lr_date               date,
  expected_delivery_date date,

  -- Documents
  invoice_number        text,
  invoice_date          date,
  invoice_value         numeric(14,2) DEFAULT 0,
  eway_bill_number      text,
  packing_list_no       text,

  -- Status: Draft | Ready | Dispatched | Delivered | Cancelled
  status                text NOT NULL DEFAULT 'Draft',

  remarks               text,
  created_by            uuid,
  updated_by            uuid,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

-- Auto-generate DO number
CREATE OR REPLACE FUNCTION public.generate_do_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  yr  text := to_char(now(), 'YYYY');
  seq int;
BEGIN
  SELECT COALESCE(MAX(
    CAST(NULLIF(regexp_replace(do_number, '^DO-\d{4}-', '', 'g'), '') AS int)
  ), 0) + 1
  INTO seq FROM public.dispatch_orders
  WHERE do_number LIKE 'DO-' || yr || '-%';
  NEW.do_number := 'DO-' || yr || '-' || LPAD(seq::text, 4, '0');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_do_number ON public.dispatch_orders;
CREATE TRIGGER trg_do_number
  BEFORE INSERT ON public.dispatch_orders
  FOR EACH ROW WHEN (NEW.do_number = '')
  EXECUTE FUNCTION public.generate_do_number();

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_do_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_do_updated_at ON public.dispatch_orders;
CREATE TRIGGER trg_do_updated_at
  BEFORE UPDATE ON public.dispatch_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_do_updated_at();

ALTER TABLE public.dispatch_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "dispatch_orders_select" ON public.dispatch_orders
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "dispatch_orders_insert" ON public.dispatch_orders
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "dispatch_orders_update" ON public.dispatch_orders
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE INDEX IF NOT EXISTS idx_dispatch_order  ON public.dispatch_orders(order_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_wo     ON public.dispatch_orders(work_order_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_status ON public.dispatch_orders(status);
