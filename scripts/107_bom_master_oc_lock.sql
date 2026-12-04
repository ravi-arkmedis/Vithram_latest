-- ============================================================
-- Vithram Operating System - BOM Master OC-lock infrastructure
-- Run this manually in your Supabase SQL editor.
--
-- Adds the columns needed to make a BOM Master revision read-only once an
-- Order Confirmation (OC) has used it. There is no OC module in this
-- codebase yet, so nothing sets these columns automatically today — this
-- is infrastructure only:
--   * locked_by_oc  — when true, PUT/DELETE on /api/bom-master/[id] are
--                      blocked (see app/api/bom-master/[id]/route.ts).
--                      The UI hides Edit/Delete and shows "New Revision"
--                      instead for a locked row.
--   * locked_at     — when the row was locked, for audit/history purposes.
--
-- When a future OC module is built, it should set locked_by_oc = true
-- (and locked_at = now()) on the bom_master row for the Rev No it used,
-- at the moment the OC is confirmed/created.
--
-- To test the lock behaviour manually before that OC module exists, run:
--   UPDATE public.bom_master SET locked_by_oc = true, locked_at = now()
--   WHERE id = '<some-bom-master-id>';
-- Then, in the BOM Master screen, confirm that row's Edit/Delete buttons
-- are replaced by "New Revision", and that PUT/DELETE against that id
-- are rejected with a 409 error.
--
-- Purely additive — does not touch any existing table, row, or screen.
-- ============================================================

ALTER TABLE public.bom_master
  ADD COLUMN IF NOT EXISTS locked_by_oc BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.bom_master
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;
