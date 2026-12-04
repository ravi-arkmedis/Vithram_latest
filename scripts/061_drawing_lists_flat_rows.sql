-- ============================================================
-- Vithram Operating System - List of Drawings: flat rows migration
-- Run this manually in your Supabase SQL editor, after 059_drawing_lists.sql.
--
-- The "List of Drawings" screen originally stored rows nested inside S.No
-- groups (`groups: [{ rows: [...] }]`) with the S.No cell merged across a
-- group's sub-rows. Rows are now a flat list — every row gets its own S.No
-- (its position in the array), so the number always increases as rows are
-- added.
--
-- This migration is purely additive: it adds a new `rows` column and
-- backfills it from any existing `groups` data. The old `groups` column is
-- left in place, untouched, in case a rollback is ever needed.
-- ============================================================

ALTER TABLE public.drawing_lists
  ADD COLUMN IF NOT EXISTS rows JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Flatten any existing "groups" JSON (array of { rows: [...] }) into a
-- single flat "rows" array, preserving row order.
UPDATE public.drawing_lists
SET rows = COALESCE(
  (
    SELECT jsonb_agg(row_elem ORDER BY grp_ord, row_ord)
    FROM jsonb_array_elements(groups) WITH ORDINALITY AS g(grp, grp_ord)
    CROSS JOIN LATERAL jsonb_array_elements(grp -> 'rows') WITH ORDINALITY AS r(row_elem, row_ord)
  ),
  '[]'::jsonb
)
WHERE (rows IS NULL OR rows = '[]'::jsonb)
  AND groups IS NOT NULL
  AND jsonb_array_length(groups) > 0;
