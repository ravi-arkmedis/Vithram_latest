-- =============================================================
-- 037_assembly_operations_enhance.sql
-- Adds missing columns to assembly_operations for the Assembly
-- Progress screen: rejected_qty, rework_qty, notes, work_centre
-- display alias, and activity log support.
-- Run after 033_assembly_operations.sql
-- =============================================================

-- Rejected quantity per operation
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS rejected_qty   numeric(12,3) DEFAULT 0;

-- Rework quantity per operation
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS rework_qty     numeric(12,3) DEFAULT 0;

-- Operation-level notes / progress notes
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS operation_notes  text;

-- Attachment references (JSONB array of {name, url, size})
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS attachments    jsonb DEFAULT '[]';

-- Progress percentage override (0-100), if null derive from qty
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS progress_pct   numeric(5,2);

-- Operator avatar initials (short display name)
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS operator_initials text;
