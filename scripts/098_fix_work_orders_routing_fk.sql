-- Fix work_orders.routing_id foreign key to point at component_routings
--
-- Work Orders (/dashboard/work-orders/create) now selects a Component
-- Routing (component_routings table) in Section 5, not a Product Routing
-- (routings table). The original work_orders_routing_id_fkey constraint
-- still referenced routings(id), so saving a draft/any work order failed
-- with:
--   insert or update on table "work_orders" violates foreign key
--   constraint "work_orders_routing_id_fkey"
--
-- This migration repoints the FK to component_routings(id). It is
-- additive/corrective only — no existing table, column, or row is
-- dropped or renamed, and no other constraint is touched.

-- Any existing work_orders.routing_id values that reference the old
-- routings table (not component_routings) can no longer satisfy the new
-- constraint, so they are cleared first. This only affects rows created
-- before this fix; routing_code/routing_name/routing_revision text
-- columns on those rows are left untouched for reference.
UPDATE public.work_orders wo
SET routing_id = NULL
WHERE wo.routing_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.component_routings cr WHERE cr.id = wo.routing_id
  );

ALTER TABLE public.work_orders
  DROP CONSTRAINT IF EXISTS work_orders_routing_id_fkey;

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_routing_id_fkey
  FOREIGN KEY (routing_id) REFERENCES public.component_routings(id) ON DELETE SET NULL;
