-- =============================================================
-- 038_assembly_completion.sql
-- Adds completion-specific columns to assembly_orders for the
-- Assembly Completion screen: completed_by, completed_at,
-- total_duration_minutes, good_qty, rework_qty (order-level),
-- completion_remarks, work_centre, team_leader.
-- Run after 035_assembly_orders_enhance.sql
-- =============================================================

-- Who completed the assembly
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS completed_by           text;

-- Exact timestamp assembly was marked complete
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS completed_at           timestamptz;

-- Total duration in minutes (actual_end - actual_start)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS total_duration_minutes integer;

-- Good quantity (completed minus rejected)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS good_qty               numeric(12,3) DEFAULT 0;

-- Rework quantity at order level
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS rework_qty             numeric(12,3) DEFAULT 0;

-- Free-text completion remarks
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS completion_remarks     text;

-- Work centre where final assembly was done
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS work_centre            text;

-- Team leader name
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS team_leader            text;
