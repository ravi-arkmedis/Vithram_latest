-- 208 — Foundation for OC-specific, source-linked Assembly issues.
-- Apply AFTER 204, 205, 206, 207 and only in a backed-up TEST database.
-- IMPORTANT: This migration intentionally does NOT post physical issues or alter
-- Inventory balances. The current Inventory schema lacks a verified OC-specific
-- source reservation producer and a unified issue/correction stock ledger.
-- This creates unforgeable source/line identity storage for the next integration.
CREATE TABLE IF NOT EXISTS public.oc_component_source_reservations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 confirmation_id uuid NOT NULL REFERENCES public.oc_bom_line_confirmations(id) ON DELETE RESTRICT,
 bom_line_no text NOT NULL,
 inventory_item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
 stock_source_id uuid NOT NULL REFERENCES public.inventory_stock_sources(id) ON DELETE RESTRICT,
 reserved_qty numeric(18,3) NOT NULL CHECK (reserved_qty > 0),
 issued_qty numeric(18,3) NOT NULL DEFAULT 0 CHECK (issued_qty >= 0 AND issued_qty <= reserved_qty),
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (confirmation_id,bom_line_no,stock_source_id)
);
CREATE INDEX IF NOT EXISTS idx_oc_component_reservation_exact ON public.oc_component_source_reservations(confirmation_id,bom_line_no);
ALTER TABLE public.oc_component_source_reservations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oc_component_reservation_read ON public.oc_component_source_reservations;
CREATE POLICY oc_component_reservation_read ON public.oc_component_source_reservations FOR SELECT TO authenticated USING (true);
-- No INSERT/UPDATE/DELETE policy and no public write RPC: never invent reserved stock.
-- A future source-aware Reserve Stock transaction must populate this table and
-- atomically adjust Inventory's already-existing reserved balances and source history.
-- The read path can safely display only confirmed, saved same-OC reservations.
