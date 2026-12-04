-- ============================================================
-- Vithram Operating System - BOM Master: Customized Product BOM
-- Run this manually in your Supabase SQL editor.
--
-- Supports "Create Customized Product BOM" on a saved standard BOM row
-- in /dashboard/bom-master. A customized BOM is a SEPARATE bom_master
-- row saved under a Customized Item ID that was already created from an
-- OC Product line (public.customized_item_configs, script 143).
--
-- Additive only: every new column is nullable or has a default, so all
-- existing BOM rows stay 'standard' and behave exactly as before. The
-- existing unique index uq_bom_master_product_rev (product_id, rev_no)
-- is NOT changed. Customized BOM rows keep product_id = NULL so they
-- never collide with, or get picked up as, a standard Product BOM.
--
-- Prerequisites: scripts 104, 105, 107 and 143 must already be run.
-- ============================================================

ALTER TABLE public.bom_master
  ADD COLUMN IF NOT EXISTS bom_kind TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS customized_item_id TEXT,
  ADD COLUMN IF NOT EXISTS customized_item_config_id UUID REFERENCES public.customized_item_configs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_bom_id UUID REFERENCES public.bom_master(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_rev_no TEXT,
  ADD COLUMN IF NOT EXISTS source_product_id UUID,
  ADD COLUMN IF NOT EXISTS source_product_code TEXT,
  ADD COLUMN IF NOT EXISTS source_product_name TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bom_master_bom_kind_check'
  ) THEN
    ALTER TABLE public.bom_master
      ADD CONSTRAINT bom_master_bom_kind_check CHECK (bom_kind IN ('standard', 'customized'));
  END IF;
END $$;

-- A customized BOM must carry its Customized Item ID.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bom_master_customized_requires_item_id'
  ) THEN
    ALTER TABLE public.bom_master
      ADD CONSTRAINT bom_master_customized_requires_item_id
      CHECK (bom_kind <> 'customized' OR customized_item_id IS NOT NULL);
  END IF;
END $$;

-- Rev No is unique per Customized Item ID (case-insensitive). This is what
-- guarantees one BOM definition per Customized Item ID, with later changes
-- going through New Revision.
CREATE UNIQUE INDEX IF NOT EXISTS uq_bom_master_customized_item_rev
  ON public.bom_master (UPPER(customized_item_id), rev_no)
  WHERE bom_kind = 'customized';

CREATE INDEX IF NOT EXISTS idx_bom_master_customized_item_id
  ON public.bom_master (UPPER(customized_item_id))
  WHERE bom_kind = 'customized';

CREATE INDEX IF NOT EXISTS idx_bom_master_source_bom_id
  ON public.bom_master (source_bom_id);
