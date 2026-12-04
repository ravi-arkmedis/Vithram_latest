-- =============================================================
-- 030_co_buy_item.sql
-- Adds a buy_item_po_links junction table that records
-- which Customer Order line item maps to which PO.
-- The make_buy flag lives in work_orders.make_buy (already text column).
-- =============================================================

CREATE TABLE IF NOT EXISTS public.buy_item_po_links (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Source CO
  order_id            uuid NOT NULL,           -- orders.id (plain, no FK to avoid schema issues)
  order_number        text,
  customer_order_no   text,

  -- Line item reference (JSONB index in orders.line_items)
  line_item_index     int  NOT NULL DEFAULT 0,
  component_code      text,
  component_name      text,
  required_qty        numeric(12,3) DEFAULT 0,
  uom                 text,

  -- Linked PO
  po_id               uuid,                    -- purchase_orders.id (plain)
  po_number           text,

  -- Meta
  decision_by         uuid,
  decision_date       date DEFAULT CURRENT_DATE,
  remarks             text,
  created_by          uuid,
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

ALTER TABLE public.buy_item_po_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "buy_item_po_links_select" ON public.buy_item_po_links
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "buy_item_po_links_insert" ON public.buy_item_po_links
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "buy_item_po_links_update" ON public.buy_item_po_links
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE INDEX IF NOT EXISTS idx_buy_item_order     ON public.buy_item_po_links(order_id);
CREATE INDEX IF NOT EXISTS idx_buy_item_po        ON public.buy_item_po_links(po_id);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_buy_item_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_buy_item_updated_at ON public.buy_item_po_links;
CREATE TRIGGER trg_buy_item_updated_at
  BEFORE UPDATE ON public.buy_item_po_links
  FOR EACH ROW EXECUTE FUNCTION public.set_buy_item_updated_at();
