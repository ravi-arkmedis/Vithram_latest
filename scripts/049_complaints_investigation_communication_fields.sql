-- ============================================================
-- Vithram Operating System - Customer Complaints: Investigation
-- + Communication Timeline fields
-- Run this manually in your Supabase SQL editor AFTER 003_complaints_schema.sql
--
-- Purpose: the Customer Complaints page's "Selected Complaint Detail",
-- "Investigation + Action", and "Complaint Risk Alerts" sections were
-- rendering hardcoded/static data. This migration adds the columns needed
-- so the "Investigation + Action" and "Customer Communication Timeline"
-- sections can be computed from real per-complaint data instead.
--
-- This migration is purely additive (new nullable columns on an existing
-- table) — it does not modify or drop any existing column, row, policy,
-- or trigger on public.customer_complaints.
-- ============================================================

ALTER TABLE public.customer_complaints
  -- Investigation + Action fields
  ADD COLUMN IF NOT EXISTS root_cause_category TEXT,
  ADD COLUMN IF NOT EXISTS initial_findings TEXT,
  ADD COLUMN IF NOT EXISTS corrective_action TEXT,
  ADD COLUMN IF NOT EXISTS preventive_action TEXT,
  -- Customer Communication Timeline fields
  ADD COLUMN IF NOT EXISTS acknowledgement_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS investigation_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS interim_update_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolution_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS customer_closure_confirmed_at TIMESTAMPTZ;

-- No RLS/policy changes needed — existing policies on
-- public.customer_complaints already cover all columns (SELECT/INSERT/UPDATE
-- policies are not column-scoped in Postgres RLS).
