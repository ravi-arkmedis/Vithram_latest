-- ============================================================
-- Vithram Operating System - Order Creation (OC): Discount, Tax Type,
-- Packing / Freight charges, GST totals and Grand Total round-off.
-- Run this manually in your Supabase SQL editor (after 143).
--
-- Additive only: every column is new, nullable and has no effect on existing
-- orders. Existing OCs keep these columns NULL and continue to render with the
-- previous order confirmation layout. Per-line GST rates and amounts are saved
-- inside the existing orders.line_items JSON, so no line table is needed.
-- ============================================================

ALTER TABLE public.orders
  -- 'within_state' (CGST + SGST) or 'interstate' (IGST)
  ADD COLUMN IF NOT EXISTS tax_type                   TEXT,

  -- OC-level discount (applied before GST, never on Packing / Freight)
  ADD COLUMN IF NOT EXISTS discount_type              TEXT,           -- 'percentage' | 'fixed'
  ADD COLUMN IF NOT EXISTS discount_value             NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS discount_amount            NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS subtotal_amount            NUMERIC(18,2),  -- sum of qty x rate, before discount
  ADD COLUMN IF NOT EXISTS taxable_after_discount     NUMERIC(18,2),

  -- Extra charges: amount + editable GST rates for the selected Tax Type
  ADD COLUMN IF NOT EXISTS packing_charges            NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS packing_cgst_rate          NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS packing_sgst_rate          NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS packing_igst_rate          NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS freight_charges            NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS freight_cgst_rate          NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS freight_sgst_rate          NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS freight_igst_rate          NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS extra_charges_amount       NUMERIC(18,2),

  -- Totals
  ADD COLUMN IF NOT EXISTS total_taxable_amount       NUMERIC(18,2),  -- after discount + Packing + Freight
  ADD COLUMN IF NOT EXISTS cgst_total                 NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS sgst_total                 NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS igst_total                 NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS total_tax_amount           NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS grand_total_before_round_off NUMERIC(18,2),

  -- Round-off (INR only): 'none' | 'down' | 'up'
  ADD COLUMN IF NOT EXISTS round_off_mode             TEXT,
  ADD COLUMN IF NOT EXISTS round_off_adjustment       NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS grand_total                NUMERIC(18,2),

  -- Amounts in words, saved so the preview/PDF always match the saved totals
  ADD COLUMN IF NOT EXISTS grand_total_words          TEXT,
  ADD COLUMN IF NOT EXISTS cgst_words                 TEXT,
  ADD COLUMN IF NOT EXISTS sgst_words                 TEXT,
  ADD COLUMN IF NOT EXISTS igst_words                 TEXT;
