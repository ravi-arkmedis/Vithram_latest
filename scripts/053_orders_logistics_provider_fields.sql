-- ============================================================
-- Vithram Operating System - Order Logistics Provider Fields
-- Run this manually in your Supabase SQL editor.
-- Additive only — does not modify or drop any existing table,
-- column, policy, or trigger. Adds columns to the existing
-- `orders` table so the Logistics tab on Order creation can
-- store the selected Logistics Provider Master record details.
-- ============================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS logistics_provider_code TEXT,
  ADD COLUMN IF NOT EXISTS logistics_provider_name TEXT,
  ADD COLUMN IF NOT EXISTS logistics_contact_person TEXT,
  ADD COLUMN IF NOT EXISTS logistics_phone TEXT,
  ADD COLUMN IF NOT EXISTS logistics_email TEXT,
  ADD COLUMN IF NOT EXISTS logistics_payment_type TEXT;
