-- ============================================================
-- Vithram Operating System - Sales Quotation: Line Item Type
-- (Product / Component), quotation-level Discount, Tax Type
-- (CGST+SGST / IGST) and default GST rates on the masters.
-- Run this manually in your Supabase SQL editor.
--
-- Additive only — every statement uses ADD COLUMN IF NOT EXISTS.
-- No existing column, table, policy, trigger or row is changed or
-- dropped. Existing quotations keep working unchanged: a quotation
-- whose tax_type is NULL is treated as a "legacy" quotation and is
-- displayed and calculated exactly as before.
--
-- Per-line data (line type, master reference, line comments and the
-- IGST rate) lives inside the existing sales_quotations.rows JSONB
-- column, so it needs no schema change.
-- ============================================================

-- 1. sales_quotations: quotation-level Tax Type and Discount ------
ALTER TABLE public.sales_quotations
  -- 'within_state' (CGST + SGST) | 'interstate' (IGST). NULL = legacy quotation.
  ADD COLUMN IF NOT EXISTS tax_type TEXT
    CHECK (tax_type IS NULL OR tax_type IN ('within_state', 'interstate')),
  -- 'percentage' | 'fixed'. NULL = no discount.
  ADD COLUMN IF NOT EXISTS discount_type TEXT
    CHECK (discount_type IS NULL OR discount_type IN ('percentage', 'fixed')),
  -- The value the user entered (a % or a currency amount, depending on discount_type)
  ADD COLUMN IF NOT EXISTS discount_value TEXT,
  -- Calculated discount amount deducted from the line-item subtotal
  ADD COLUMN IF NOT EXISTS discount_amount TEXT,
  -- Line-item subtotal minus the discount (the amount GST is charged on)
  ADD COLUMN IF NOT EXISTS taxable_after_discount TEXT;

-- 2. product_master: default GST rates ---------------------------
-- Used to pre-fill Product lines in Sales Quotation / OC. Editing a rate on
-- a quotation never writes back to these columns.
ALTER TABLE public.product_master
  ADD COLUMN IF NOT EXISTS cgst_rate NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS sgst_rate NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS igst_rate NUMERIC(6,2);

-- 3. inventory_items: HSN/SAC, default selling rate, default GST rates
-- Used to pre-fill Component lines in Sales Quotation / OC. selling_rate is
-- separate from the existing unit_price (which is the stock valuation price).
ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS hsn_code     TEXT,
  ADD COLUMN IF NOT EXISTS selling_rate NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS cgst_rate    NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS sgst_rate    NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS igst_rate    NUMERIC(6,2);

-- Optional: set default GST rates / HSN / selling rate on existing master
-- records, for example:
--   UPDATE public.product_master SET cgst_rate = 9, sgst_rate = 9, igst_rate = 18 WHERE product_code = '...';
--   UPDATE public.inventory_items
--      SET hsn_code = '73072900', selling_rate = 120.00, cgst_rate = 9, sgst_rate = 9, igst_rate = 18
--    WHERE item_code = '...';
