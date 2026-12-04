-- ============================================================
-- Vithram Operating System - Customer Complaints Schema
-- Run this manually in your Supabase SQL editor AFTER 002_orders_schema.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS public.customer_complaints (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_no              TEXT NOT NULL UNIQUE,
  date                      DATE NOT NULL DEFAULT CURRENT_DATE,
  customer                  TEXT,
  order_id                  UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number              TEXT,
  product                   TEXT,
  pump_serial_no            TEXT,
  complaint_type            TEXT,
  severity                  TEXT CHECK (severity IN ('Critical', 'Major', 'Minor')),
  assigned_department       TEXT,
  target_closure_date       DATE,
  warranty_status           TEXT CHECK (warranty_status IN ('Under Warranty', 'Out of Warranty', 'To Be Verified')),
  description               TEXT,
  initial_containment_action TEXT,
  status                    TEXT NOT NULL DEFAULT 'Open'
                              CHECK (status IN ('Open', 'Under Investigation', 'CAPA Created', 'Closed')),
  evidence_file_path        TEXT,
  created_by                UUID REFERENCES auth.users(id),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.customer_complaints ENABLE ROW LEVEL SECURITY;

CREATE POLICY "complaints_select_authenticated" ON public.customer_complaints
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "complaints_insert_authenticated" ON public.customer_complaints
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "complaints_update_authenticated" ON public.customer_complaints
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- updated_at trigger (reuses the function created in 002_orders_schema.sql)
DROP TRIGGER IF EXISTS complaints_updated_at ON public.customer_complaints;
CREATE TRIGGER complaints_updated_at
  BEFORE UPDATE ON public.customer_complaints
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
