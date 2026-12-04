-- ============================================================
-- Vithram OS - Script 066
-- Adds optional traceability columns to the EXISTING custom_tasks table so a
-- task created from a STOP Meeting action item can be traced back to its
-- originating meeting. Purely additive — nullable columns, no behavior
-- change for any existing task or the My Tasks / Department Tasks views.
-- Safe to re-run.
-- ============================================================

ALTER TABLE public.custom_tasks
  ADD COLUMN IF NOT EXISTS source     TEXT,          -- e.g. 'stop_meeting'
  ADD COLUMN IF NOT EXISTS source_ref UUID;           -- e.g. stop_meetings.id

CREATE INDEX IF NOT EXISTS idx_custom_tasks_source_ref ON public.custom_tasks(source_ref);
