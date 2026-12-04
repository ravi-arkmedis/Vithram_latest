-- ============================================================
-- Vithram Operating System - DES/R/09 Drawing Issue Register Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "DES-R-09 Drawing Issue Register" tab in Documents
-- (/dashboard/documents), matching the "DRAWING ISSUE REGISTER" paper
-- form (Doc No: DES/R/09) — Part Name, Drawing No, Rev Date, Issued By,
-- Issued Date, Remarks.
--
-- Purely additive — does not touch any existing table or screen (e.g. the
-- separate `drawing_lists` table backing /dashboard/drawing-lists is left
-- completely untouched).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.drawing_issue_register_reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'DES/R/09',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '05.05.2023',

  -- Flat list — every row is one drawing entry, stored as JSONB so a
  -- sheet can hold any number of rows. Shape:
  --   [ { "part_name": "...", "drawing_no": "...", "rev_date": "...",
  --       "issued_by": "...", "issued_date": "...", "remarks": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id     UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drawing_issue_register_reports_created_at
  ON public.drawing_issue_register_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_drawing_issue_register_reports_order_id
  ON public.drawing_issue_register_reports(order_id);

ALTER TABLE public.drawing_issue_register_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "drawing_issue_register_reports_select_authenticated" ON public.drawing_issue_register_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "drawing_issue_register_reports_insert_authenticated" ON public.drawing_issue_register_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "drawing_issue_register_reports_update_authenticated" ON public.drawing_issue_register_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS drawing_issue_register_reports_updated_at ON public.drawing_issue_register_reports;
CREATE TRIGGER drawing_issue_register_reports_updated_at
  BEFORE UPDATE ON public.drawing_issue_register_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
