-- 210 — Purchase Order Customer Shortage saved source foundation.
-- Apply after migrations 204–209, to a backed-up TEST database.
-- IMPORTANT: There is no automatic creation of Planning-confirmed shortage needs here.
-- Until BOM Explosion provides an actual Planning confirmation action and accurate live
-- Qty-to-order producer, the eligible-needs endpoint returns zero eligible entries.
-- PO Release remains fail-closed for Customer Shortage to prevent false supply claims.
ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS selected_shortage_need_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.purchase_orders
  ADD CONSTRAINT po_customer_shortage_need_ids_array CHECK (jsonb_typeof(selected_shortage_need_ids)='array');
CREATE TABLE IF NOT EXISTS public.oc_customer_shortage_needs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id),
  confirmation_id uuid NOT NULL REFERENCES public.oc_bom_line_confirmations(id),
  oc_line_index integer NOT NULL CHECK(oc_line_index>=0),
  bom_line_no text NOT NULL,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory_items(id),
  item_code text NOT NULL,
  item_name text NOT NULL,
  uom text NOT NULL,
  preferred_method text NOT NULL,
  qty_to_order numeric(18,3) NOT NULL CHECK (qty_to_order>=0),
  planning_confirmed boolean NOT NULL DEFAULT false,
  confirmed_by uuid,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(confirmation_id,bom_line_no),
  CHECK(NOT planning_confirmed OR (confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_oc_customer_shortage_needs_order ON public.oc_customer_shortage_needs(order_id,planning_confirmed,preferred_method);
ALTER TABLE public.oc_customer_shortage_needs ENABLE ROW LEVEL SECURITY;
CREATE POLICY oc_customer_shortage_read ON public.oc_customer_shortage_needs FOR SELECT TO authenticated USING(true);
-- Deliberately no write policy/RPC; Planning-confirmation producer is a separate integration.
