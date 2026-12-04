-- ============================================================
-- Vithram Operating System - Sales Quotation: structured party details
-- Run this manually in your Supabase SQL editor.
--
-- Splits the single free-text "Supplier Details" / "Buyer Details" /
-- "Delivery Location" blocks on the Sales Quotation into separate,
-- clearly labeled fields (Name, Address, Contact Person, Contact No,
-- Email, GSTIN, Place of Supply, Kind Attention) matching the printed
-- paper form exactly.
--
-- Purely additive — adds new nullable columns and does not touch or
-- drop the old supplier_details / buyer_details / delivery_location
-- columns, any other table, or any existing data.
-- ============================================================

ALTER TABLE public.sales_quotations
  ADD COLUMN IF NOT EXISTS supplier_name           TEXT,
  ADD COLUMN IF NOT EXISTS supplier_address        TEXT,
  ADD COLUMN IF NOT EXISTS supplier_contact_person TEXT,
  ADD COLUMN IF NOT EXISTS supplier_contact_no     TEXT,
  ADD COLUMN IF NOT EXISTS supplier_email          TEXT,
  ADD COLUMN IF NOT EXISTS supplier_gstin          TEXT,

  ADD COLUMN IF NOT EXISTS buyer_name              TEXT,
  ADD COLUMN IF NOT EXISTS buyer_address           TEXT,
  ADD COLUMN IF NOT EXISTS buyer_contact_person    TEXT,
  ADD COLUMN IF NOT EXISTS buyer_contact_no        TEXT,
  ADD COLUMN IF NOT EXISTS buyer_email             TEXT,
  ADD COLUMN IF NOT EXISTS buyer_gstin             TEXT,
  ADD COLUMN IF NOT EXISTS buyer_place_of_supply   TEXT,
  ADD COLUMN IF NOT EXISTS buyer_kind_attention    TEXT,

  ADD COLUMN IF NOT EXISTS delivery_name           TEXT,
  ADD COLUMN IF NOT EXISTS delivery_address        TEXT,
  ADD COLUMN IF NOT EXISTS delivery_gstin          TEXT;
