-- =============================================================
-- 033_assembly_operations.sql
-- Assembly Operations table — tracks individual operations
-- performed during an assembly order (Base Assembly, Rotor
-- Assembly, Motor Mounting, Seal Installation, Alignment,
-- Final Tightening, etc.)
-- =============================================================

CREATE TABLE IF NOT EXISTS public.assembly_operations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Parent assembly order
  assembly_order_id     uuid NOT NULL,          -- plain, no FK constraint
  asm_number            text,

  -- Operation details
  seq_no                int NOT NULL DEFAULT 1,
  operation_code        text,
  operation_name        text NOT NULL,

  -- Assignment
  operator_name         text,
  work_center           text,

  -- Timing
  planned_start         timestamptz,
  planned_end           timestamptz,
  actual_start          timestamptz,
  actual_end            timestamptz,

  -- Quantities
  planned_qty           numeric(12,3) DEFAULT 0,
  completed_qty         numeric(12,3) DEFAULT 0,
  pending_qty           numeric(12,3) DEFAULT 0,

  -- Status: Pending | In Progress | Completed | On Hold | Skipped
  status                text NOT NULL DEFAULT 'Pending',

  remarks               text,
  created_by            uuid,
  updated_by            uuid,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

-- Auto update updated_at
CREATE OR REPLACE FUNCTION public.set_asm_op_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_asm_op_updated_at ON public.assembly_operations;
CREATE TRIGGER trg_asm_op_updated_at
  BEFORE UPDATE ON public.assembly_operations
  FOR EACH ROW EXECUTE FUNCTION public.set_asm_op_updated_at();

ALTER TABLE public.assembly_operations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "asm_ops_select" ON public.assembly_operations
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "asm_ops_insert" ON public.assembly_operations
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "asm_ops_update" ON public.assembly_operations
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE INDEX IF NOT EXISTS idx_asm_ops_order ON public.assembly_operations(assembly_order_id);
CREATE INDEX IF NOT EXISTS idx_asm_ops_status ON public.assembly_operations(status);
