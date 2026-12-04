-- Sales Quotation: Transit Insurance scope and file attachments.
-- Each quotation version (amendment) is its own row, so these values are
-- stored per version and never alter earlier versions.
-- Attachment files are stored in the existing "po-attachments" storage bucket
-- (created by script 113) under the "sq/" folder; no new bucket is needed.

ALTER TABLE sales_quotations
  ADD COLUMN IF NOT EXISTS transit_insurance TEXT,
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE sales_quotations
  DROP CONSTRAINT IF EXISTS sales_quotations_transit_insurance_check;
ALTER TABLE sales_quotations
  ADD CONSTRAINT sales_quotations_transit_insurance_check
  CHECK (transit_insurance IS NULL OR transit_insurance IN ('Our Scope', 'Your Scope'));
