-- ============================================================
-- Link report/register tabs (Documents Hub) to Orders
-- Run this manually in your Supabase SQL editor.
--
-- Adds a nullable order_id column (FK -> public.orders) to every
-- "report tab" table in Documents Hub, EXCEPT the first two tabs
-- (Transaction Forms and Reference Data), which are untouched.
--
-- order_id is nullable on purpose: a report can be saved "standalone"
-- with no order link (NULL), or linked to a specific order (order UUID).
-- This is 100% additive — no existing columns, rows, or constraints are
-- changed, so nothing already in these tables is affected.
-- ============================================================

ALTER TABLE public.planning_sheets
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_planning_sheets_order_id ON public.planning_sheets(order_id);

ALTER TABLE public.daily_production_plan_reports
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_daily_production_plan_reports_order_id ON public.daily_production_plan_reports(order_id);

ALTER TABLE public.route_card_sheets
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_route_card_sheets_order_id ON public.route_card_sheets(order_id);

ALTER TABLE public.welding_log_sheets
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_welding_log_sheets_order_id ON public.welding_log_sheets(order_id);

ALTER TABLE public.service_call_registers
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_service_call_registers_order_id ON public.service_call_registers(order_id);

ALTER TABLE public.service_reports
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_service_reports_order_id ON public.service_reports(order_id);

ALTER TABLE public.stock_register_sheets
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_stock_register_sheets_order_id ON public.stock_register_sheets(order_id);

ALTER TABLE public.material_issue_registers
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_material_issue_registers_order_id ON public.material_issue_registers(order_id);

ALTER TABLE public.test_report_product1
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_test_report_product1_order_id ON public.test_report_product1(order_id);

ALTER TABLE public.sales_quotations
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_sales_quotations_order_id ON public.sales_quotations(order_id);

-- ============================================================
-- Done. All 10 columns are nullable, so every existing row in these
-- tables simply gets order_id = NULL (i.e. "standalone", not linked to
-- any order) and keeps working exactly as before.
-- ============================================================
