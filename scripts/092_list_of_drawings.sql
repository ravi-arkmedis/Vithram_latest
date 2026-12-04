-- ============================================================
-- Vithram Operating System - DES/D/02 List of Drawings Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "List of Drawings" tab in Documents
-- (/dashboard/documents), matching the "LIST OF DRAWINGS" paper form
-- (Doc No: DES/D/02) — the S.No / Part Name / Part number / Drawing
-- number / Rev.No / Rev.Date / Remarks table, with grouped S.No values
-- for rows belonging to the same part, and a Prepared by / Approved by
-- footer.
--
-- Purely additive — does not touch any existing drawing-related table
-- (drawing_lists, drawing_issue_register_reports, etc.).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.list_of_drawings_reports (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference (e.g. a product code like "VVR 085").
  title          TEXT,
  doc_no         TEXT NOT NULL DEFAULT 'DES/D/02',
  rev_no         TEXT NOT NULL DEFAULT '00',
  rev_date       TEXT NOT NULL DEFAULT '01.12.2022',

  prepared_by    TEXT,
  approved_by    TEXT,

  -- Flat list — every row is one drawing entry, stored as JSONB so a sheet
  -- can hold any number of rows. Rows sharing the same non-blank "s_no"
  -- are grouped/merged on view, print, and Excel export. Shape:
  --   [ { "s_no": "1", "part_name": "...", "part_number": "...",
  --       "drawing_number": "...", "rev_no": "...", "rev_date": "...",
  --       "remarks": "..." } ]
  rows           JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id       UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by     UUID REFERENCES auth.users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_list_of_drawings_reports_created_at
  ON public.list_of_drawings_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_list_of_drawings_reports_order_id
  ON public.list_of_drawings_reports(order_id);

ALTER TABLE public.list_of_drawings_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "list_of_drawings_reports_select_authenticated" ON public.list_of_drawings_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "list_of_drawings_reports_insert_authenticated" ON public.list_of_drawings_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "list_of_drawings_reports_update_authenticated" ON public.list_of_drawings_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS list_of_drawings_reports_updated_at ON public.list_of_drawings_reports;
CREATE TRIGGER list_of_drawings_reports_updated_at
  BEFORE UPDATE ON public.list_of_drawings_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
