-- ============================================================
-- Vithram Operating System - PLN/R/01 Planning Sheet Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "PLN-R-01 Planning Sheet" tab in Documents
-- (/dashboard/documents), matching the combined "PLANNING SHEET"
-- paper forms (Doc No: PLN/R/01) — customer/product details, input,
-- items, packing material, outsourcing, logistics, supplier rework &
-- delivery grid, NCR and Lesson Learnt.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.planning_sheets (
  id                                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Free-text subject shown in the banner, e.g. "VMV S22 B-TYPE"
  title                                TEXT NOT NULL,
  doc_no                               TEXT NOT NULL DEFAULT 'PLN/R/01',
  rev_no                               TEXT NOT NULL DEFAULT '00',
  rev_date                             TEXT NOT NULL DEFAULT '01.12.2022',
  sheet_no                             TEXT,

  -- Customer & Product Details
  customer_name                        TEXT,
  product_description                  TEXT,
  packing_description                  TEXT,

  -- Input
  po_number                            TEXT,
  delivery_date                        TEXT,
  logistics                            TEXT,
  planned_on                           TEXT,

  -- Dynamically-added rows stored as JSONB, each shaped like:
  --   { "description": "...", "spec": "...", "required_qty": "...",
  --     "stock_qty": "...", "procure_qty": "...", "supplier_po": "...",
  --     "required_date": "...", "remarks": "..." }
  items                                JSONB NOT NULL DEFAULT '[]'::jsonb,
  packing_rows                         JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Outsourcing
  outsourcing_part_name                TEXT,
  outsourcing_qty                      TEXT,
  outsourcing_drg_no                   TEXT,
  -- Rows shaped like:
  --   { "operation_name": "...", "qty": "...", "supplier_code": "...",
  --     "supplier_name": "...", "poll": "...", "target_start": "...",
  --     "target_end": "...", "critical_stage": "...", "abc_rep": "...",
  --     "remarks": "..." }
  outsourcing_rows                     JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Logistics
  logistics_service_provider_plan      TEXT,
  logistics_service_provider_actual    TEXT,
  logistics_budget_plan                TEXT,
  logistics_budget_actual              TEXT,
  fir_ref_no                           TEXT,
  dispatch_ref_no                      TEXT,
  invoice_no                           TEXT,
  packing_checklist_verified           BOOLEAN NOT NULL DEFAULT FALSE,

  prepared_by_1                        TEXT,
  prepared_date_1                      TEXT,
  reviewed_by_1                        TEXT,
  reviewed_date_1                      TEXT,

  -- Supplier rework & delivery grid. Rows shaped like:
  --   { "supplier_code": "...", "part_name": "...", "operation_name": "...",
  --     "planned_qty": "...", "produced_qty": "...", "accepted_qty": "...",
  --     "rejected_qty": "...", "rework_reason": "...", "rework_detail": "...",
  --     "rework_status": "...", "verified_by": "...", "delivery_target": "...",
  --     "delivery_actual": "...", "delivery_reason": "...", "remarks": "..." }
  rework_rows                          JSONB NOT NULL DEFAULT '[]'::jsonb,

  supplier_ncr_no                      TEXT,
  ncr_raised_by                        TEXT,
  ncr_closure_status                   TEXT,

  lesson_positives                     TEXT,
  lesson_negatives                     TEXT,

  prepared_by_2                        TEXT,
  prepared_date_2                      TEXT,
  reviewed_by_2                        TEXT,
  reviewed_date_2                      TEXT,

  created_by    UUID REFERENCES auth.users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_planning_sheets_created_at
  ON public.planning_sheets(created_at DESC);

ALTER TABLE public.planning_sheets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "planning_sheets_select_authenticated" ON public.planning_sheets
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "planning_sheets_insert_authenticated" ON public.planning_sheets
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "planning_sheets_update_authenticated" ON public.planning_sheets
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS planning_sheets_updated_at ON public.planning_sheets;
CREATE TRIGGER planning_sheets_updated_at
  BEFORE UPDATE ON public.planning_sheets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
