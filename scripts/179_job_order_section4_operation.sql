-- Job Order Section 4 — Operation Information
-- Run manually (Supabase SQL editor). Safe to run more than once.
--
-- Adds the routing reference a Job Order keeps from its parent Work Order, so a JO stays tied to the
-- routing it was prepared against even if the Routing Master is later revised.
-- The operation itself is already linked through job_orders.work_order_operation_id (script 175).
-- Operation Code, Operation Name, Vendor Work Centre and Operation Description reuse the existing
-- operation_code, operation_name, vendor_work_centre and operation_description columns.
-- operation_to_be_done is no longer written by the form; the column is kept so old rows stay readable.

ALTER TABLE public.job_orders
  ADD COLUMN IF NOT EXISTS routing_id       UUID,
  ADD COLUMN IF NOT EXISTS routing_code     TEXT,
  ADD COLUMN IF NOT EXISTS routing_revision TEXT;

CREATE INDEX IF NOT EXISTS idx_job_orders_wo_operation
  ON public.job_orders (work_order_operation_id)
  WHERE work_order_operation_id IS NOT NULL;
