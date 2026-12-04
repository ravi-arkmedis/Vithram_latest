-- =============================================================
-- 031_assembly.sql
-- Creates assembly_orders table.
-- Assembly is the stage after QC acceptance where completed
-- components are brought together and sub-assembled before
-- final inspection and dispatch.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.assembly_orders (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Auto-generated ASM number
  asm_number            text UNIQUE NOT NULL DEFAULT '',

  -- Source
  work_order_id         uuid,          -- plain, no FK
  wo_number             text,
  order_id              uuid,          -- plain, no FK
  order_number          text,
  customer_name         text,
  customer_order_no     text,

  -- Component / finished item
  component_code        text,
  component_name        text,
  drawing_no            text,
  uom                   text,

  -- Quantities
  assembly_qty          numeric(12,3) DEFAULT 0,
  completed_qty         numeric(12,3) DEFAULT 0,
  rejected_qty          numeric(12,3) DEFAULT 0,

  -- Planning
  assembly_line         text,
  assigned_to           text,
  planned_start_date    date,
  planned_end_date      date,
  actual_start_date     date,
  actual_end_date       date,

  -- Status: Pending | In Progress | QC Pending | Completed | On Hold
  status                text NOT NULL DEFAULT 'Pending',

  -- Sub-assembly components (JSONB array of {component_code, component_name, qty_required, qty_available})
  sub_components        jsonb DEFAULT '[]',

  remarks               text,
  created_by            uuid,
  updated_by            uuid,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

-- Auto-generate ASM number
CREATE OR REPLACE FUNCTION public.generate_asm_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  yr  text := to_char(now(), 'YYYY');
  seq int;
BEGIN
  SELECT COALESCE(MAX(
    CAST(NULLIF(regexp_replace(asm_number, '^ASM-\d{4}-', '', 'g'), '') AS int)
  ), 0) + 1
  INTO seq FROM public.assembly_orders
  WHERE asm_number LIKE 'ASM-' || yr || '-%';
  NEW.asm_number := 'ASM-' || yr || '-' || LPAD(seq::text, 4, '0');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_asm_number ON public.assembly_orders;
CREATE TRIGGER trg_asm_number
  BEFORE INSERT ON public.assembly_orders
  FOR EACH ROW WHEN (NEW.asm_number = '')
  EXECUTE FUNCTION public.generate_asm_number();

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_asm_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_asm_updated_at ON public.assembly_orders;
CREATE TRIGGER trg_asm_updated_at
  BEFORE UPDATE ON public.assembly_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_asm_updated_at();

ALTER TABLE public.assembly_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "assembly_orders_select" ON public.assembly_orders
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "assembly_orders_insert" ON public.assembly_orders
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "assembly_orders_update" ON public.assembly_orders
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE INDEX IF NOT EXISTS idx_assembly_wo     ON public.assembly_orders(work_order_id);
CREATE INDEX IF NOT EXISTS idx_assembly_order  ON public.assembly_orders(order_id);
CREATE INDEX IF NOT EXISTS idx_assembly_status ON public.assembly_orders(status);
