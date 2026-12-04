-- =============================================================
-- 034_assembly_material_issues.sql
-- Assembly Material Issues table — tracks components/materials
-- issued, returned, reserved, or replaced for an assembly order
-- =============================================================

CREATE TABLE IF NOT EXISTS public.assembly_material_issues (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Parent assembly order
  assembly_order_id     uuid NOT NULL,          -- plain, no FK constraint
  asm_number            text,

  -- Component / material
  component_code        text NOT NULL,
  component_name        text NOT NULL,
  uom                   text DEFAULT 'Nos',

  -- Quantities
  required_qty          numeric(12,3) DEFAULT 0,
  reserved_qty          numeric(12,3) DEFAULT 0,
  issued_qty            numeric(12,3) DEFAULT 0,
  returned_qty          numeric(12,3) DEFAULT 0,
  consumed_qty          numeric(12,3) DEFAULT 0,
  balance_qty           numeric(12,3) GENERATED ALWAYS AS (issued_qty - consumed_qty - returned_qty) STORED,

  -- Store / traceability
  store_location        text,
  lot_number            text,
  serial_number         text,

  -- Transaction type: Issue | Return | Reserve | Replace
  transaction_type      text NOT NULL DEFAULT 'Issue',

  issued_by             uuid,
  issue_date            date DEFAULT CURRENT_DATE,
  remarks               text,

  created_by            uuid,
  updated_by            uuid,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

-- Auto update updated_at
CREATE OR REPLACE FUNCTION public.set_asm_mat_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_asm_mat_updated_at ON public.assembly_material_issues;
CREATE TRIGGER trg_asm_mat_updated_at
  BEFORE UPDATE ON public.assembly_material_issues
  FOR EACH ROW EXECUTE FUNCTION public.set_asm_mat_updated_at();

ALTER TABLE public.assembly_material_issues ENABLE ROW LEVEL SECURITY;
CREATE POLICY "asm_mat_select" ON public.assembly_material_issues
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "asm_mat_insert" ON public.assembly_material_issues
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "asm_mat_update" ON public.assembly_material_issues
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE INDEX IF NOT EXISTS idx_asm_mat_order ON public.assembly_material_issues(assembly_order_id);
