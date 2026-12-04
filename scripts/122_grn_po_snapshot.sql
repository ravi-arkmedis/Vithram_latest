-- ============================================================
-- 122_grn_po_snapshot.sql
-- Run manually in the Supabase SQL Editor.
--
-- Adds grn.po_snapshot: the Supplier, Items and PO Quantities a GRN Draft was last saved against.
-- When the PO is amended and released afterwards, the saved GRN Draft is compared with the latest
-- released PO and Stores must review the changed details before Create GRN.
--
-- Safe to run more than once. No existing data is modified; existing drafts keep an empty snapshot
-- and are not flagged until they are saved again.
-- ============================================================

ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS po_snapshot jsonb;
