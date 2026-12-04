-- ============================================================
-- Vithram Operating System - Link Customer Orders (OC) to BOM Master Rev No
-- Run this manually in your Supabase SQL editor.
--
-- "OC" here = an Order Creation / Customer Order (the public.orders table,
-- created via POST /api/orders). This migration is purely additive:
--
--   * order_bom.bom_master_id      — which bom_master row (Rev No) this
--                                    order's BOM was generated from.
--   * order_bom.bom_master_rev_no  — snapshot of that Rev No, so the order
--                                    keeps showing the Rev No it originally
--                                    used even if bom_master.rev_no is later
--                                    changed on a new revision.
--
-- Behaviour implemented in app/api/orders/route.ts (POST):
--   - When a new order is created, it looks up the LATEST bom_master row
--     for the ordered product (by product_id, falling back to product_code,
--     most recently updated first) and snapshots its id + rev_no onto the
--     new order_bom row.
--   - That bom_master row is then locked (locked_by_oc = true, locked_at =
--     now()) if it was not already locked, so it becomes read-only in
--     /dashboard/bom-master (Edit/Delete are blocked; "New Revision" must be
--     used instead — see scripts/107_bom_master_oc_lock.sql).
--   - An existing order's order_bom row is never re-pointed to a newer
--     bom_master row, so an existing OC keeps the Rev No it originally used.
--   - A brand-new order always resolves the CURRENT latest bom_master row
--     at the time it is created, so new OCs pick up the latest saved Rev No.
--   - Older bom_master revisions remain visible in /dashboard/bom-master
--     (nothing is deleted or hidden), satisfying "older revisions remain
--     viewable for OC history".
--
-- Purely additive — does not touch any existing table, row, or screen.
-- ============================================================

ALTER TABLE public.order_bom
  ADD COLUMN IF NOT EXISTS bom_master_id UUID REFERENCES public.bom_master(id) ON DELETE SET NULL;

ALTER TABLE public.order_bom
  ADD COLUMN IF NOT EXISTS bom_master_rev_no TEXT;

CREATE INDEX IF NOT EXISTS idx_order_bom_bom_master_id
  ON public.order_bom(bom_master_id);
