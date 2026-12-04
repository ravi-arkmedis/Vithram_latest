-- =============================================================
-- 035_assembly_orders_enhance.sql
-- Adds missing columns to assembly_orders table to support the
-- Assembly Control Tower screen: priority, team, delivery date,
-- component readiness %, pump model, CO value, and progress %.
-- Run this after 031_assembly.sql
-- =============================================================

-- Priority: High | Medium | Low
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS priority             text DEFAULT 'Medium';

-- Assigned team name (e.g. Team A, Team B)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS team_assigned        text;

-- Delivery date for the customer order
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS delivery_date        date;

-- Component readiness percentage (0-100)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS component_readiness  numeric(5,2) DEFAULT 0;

-- Pump / product model string (e.g. Sanitary Pump - SP-50)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS pump_model           text;

-- Customer Order value in Lakhs (for KPI CO Value display)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS co_value_lakhs       numeric(12,4) DEFAULT 0;

-- Overall assembly progress percentage (0-100)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS progress_pct         numeric(5,2) DEFAULT 0;

-- Whether the order is delayed (auto-derived but can be overridden)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS is_delayed           boolean DEFAULT false;

-- Assembly status extended set to match Control Tower:
-- Pending | Ready To Assemble | Waiting Components | In Progress
-- Testing Pending | Ready For Dispatch | Completed | On Hold
-- (existing 'QC Pending' maps to 'Testing Pending' in UI)

-- Recent activity notes (short text for the activity feed)
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS last_activity        text;

ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS last_activity_at     timestamptz;
