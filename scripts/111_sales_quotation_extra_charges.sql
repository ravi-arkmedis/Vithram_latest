-- ============================================================
-- Vithram Operating System - Sales Quotation: Extra Charges
-- (Packing / Freight with their own GST rates) and the
-- automatically generated IGST amount-in-words.
-- Run this manually in your Supabase SQL editor, AFTER script 110.
--
-- Additive only — every statement uses ADD COLUMN IF NOT EXISTS.
-- No existing column, table, policy, trigger or row is changed or
-- dropped. Older quotations keep working unchanged: their new
-- columns are simply NULL and are treated as zero / blank.
-- ============================================================

ALTER TABLE public.sales_quotations
  -- Extra Charges (kept outside the Product/Component line items)
  ADD COLUMN IF NOT EXISTS packing_charges  TEXT,
  ADD COLUMN IF NOT EXISTS packing_gst_rate TEXT,
  ADD COLUMN IF NOT EXISTS freight_charges  TEXT,
  ADD COLUMN IF NOT EXISTS freight_gst_rate TEXT,
  -- Auto-generated IGST amount in words (Interstate quotations).
  -- sq_amount_words, cgst_words and sgst_words already exist.
  ADD COLUMN IF NOT EXISTS igst_words       TEXT;
