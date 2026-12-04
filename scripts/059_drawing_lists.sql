-- ============================================================
-- Vithram Operating System - List of Drawings Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "List of Drawings" screen (/dashboard/drawing-lists),
-- matching the "LIST OF DRAWINGS" paper form (Doc No: DES/D/02).
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.drawing_lists (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Free-text subject shown in the dark banner, e.g. "TWIN SCREW SIZE 2"
  -- so the banner reads "LIST OF DRAWINGS - TWIN SCREW SIZE 2".
  title         TEXT NOT NULL,
  doc_no        TEXT NOT NULL DEFAULT 'DES/D/02',
  rev_no        TEXT NOT NULL DEFAULT '00',
  rev_date      TEXT NOT NULL DEFAULT '01.12.2022',
  -- Dynamically-added rows are stored as JSONB so a list can hold any number
  -- of S.No groups, each with any number of sub-rows. Shape:
  --   [ { "rows": [ { "part_name": "...", "part_number": "...",
  --                   "drawing_number": "...", "rev_no": "...",
  --                   "rev_date": "...", "remarks": "..." } ] } ]
  groups        JSONB NOT NULL DEFAULT '[]'::jsonb,
  prepared_by   TEXT,
  approved_by   TEXT,
  created_by    UUID REFERENCES auth.users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drawing_lists_created_at
  ON public.drawing_lists(created_at DESC);

ALTER TABLE public.drawing_lists ENABLE ROW LEVEL SECURITY;

CREATE POLICY "drawing_lists_select_authenticated" ON public.drawing_lists
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "drawing_lists_insert_authenticated" ON public.drawing_lists
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "drawing_lists_update_authenticated" ON public.drawing_lists
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS drawing_lists_updated_at ON public.drawing_lists;
CREATE TRIGGER drawing_lists_updated_at
  BEFORE UPDATE ON public.drawing_lists
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
