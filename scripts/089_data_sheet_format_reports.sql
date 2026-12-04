-- ============================================================
-- Vithram Operating System - Data Sheet Format Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Data Sheet Format" tab in Documents
-- (/dashboard/documents), matching the "TECHNICAL OFFER – DATA SHEET"
-- paper form — customer / quote header, a "PROCESS PARAMETERS" section
-- and a "PUMP SELECTION & SPCS" section (each laid out as one column
-- per pump so a multi-pump quote can be captured), and a
-- stamp / prepared-by footer.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.data_sheet_format_reports (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's
  -- own reference — the printed form itself has no title field.
  title                       TEXT,

  customer_name               TEXT,
  kind_attn                   TEXT,
  quote_no                    TEXT,
  enq_ref                     TEXT,

  -- Flat list of pump columns, stored as JSONB so a sheet can hold any
  -- number of pumps. Shape:
  --   [ { "pump_label": "Pump 1", "service": "...", "product": "...",
  --       "flow_rate": "...", "discharge_head": "...", "viscosity": "...",
  --       "product_temp": "...", "suction": "...", "ps_product": "...",
  --       "moc": "...", "pump_model": "...", "impeller_type": "...",
  --       "impeller_dia": "...", "hsg_end_conn": "...",
  --       "hsg_end_conn_size": "...", "mech_seal_design": "...",
  --       "mech_seal_faces": "...", "elastomer": "...", "motor_size": "...",
  --       "geared_motor_specs": "...", "accessories": "...",
  --       "surface_finish": "...", "mounting": "...", "motor_cover": "...",
  --       "scope_of_supply": "..." } ]
  pumps                       JSONB NOT NULL DEFAULT '[]'::jsonb,

  prepared_by                 TEXT,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id                    UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by                  UUID REFERENCES auth.users(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_data_sheet_format_reports_created_at
  ON public.data_sheet_format_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_data_sheet_format_reports_order_id
  ON public.data_sheet_format_reports(order_id);

ALTER TABLE public.data_sheet_format_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "data_sheet_format_reports_select_authenticated" ON public.data_sheet_format_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "data_sheet_format_reports_insert_authenticated" ON public.data_sheet_format_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "data_sheet_format_reports_update_authenticated" ON public.data_sheet_format_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS data_sheet_format_reports_updated_at ON public.data_sheet_format_reports;
CREATE TRIGGER data_sheet_format_reports_updated_at
  BEFORE UPDATE ON public.data_sheet_format_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
