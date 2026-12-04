-- ============================================================
-- 027_stores.sql  —  Stores stock transaction ledger
-- Run in Supabase SQL Editor after 026_jo_material_issue.sql
-- No FK REFERENCES to avoid schema-resolution errors.
-- ============================================================

-- ── stores_transactions ───────────────────────────────────────────────────────
-- Every movement that affects stock is logged here.
-- Positive qty_change = stock in. Negative = stock out.
CREATE TABLE IF NOT EXISTS public.stores_transactions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Transaction type
  transaction_type    TEXT NOT NULL,
  -- Stock In: GRN_RECEIPT | QC_ACCEPTED | WO_RETURN | JO_RETURN
  -- Stock Out: WO_ISSUE | JO_ISSUE | ASSEMBLY_ISSUE | SCRAP

  -- Item
  inventory_item_id   UUID,           -- references inventory_items(id), no FK
  item_code           TEXT,
  item_name           TEXT,
  uom                 TEXT,

  -- Quantity
  qty_change          NUMERIC(14,3) NOT NULL DEFAULT 0,
  -- positive = in, negative = out

  -- Stock levels snapshot at time of transaction
  stock_before        NUMERIC(14,3) NOT NULL DEFAULT 0,
  stock_after         NUMERIC(14,3) NOT NULL DEFAULT 0,

  -- Source traceability (all plain text/uuid, no FK)
  source_type         TEXT,           -- GRN | WO | JO | QC | Manual
  source_id           UUID,           -- grn.id / work_orders.id / job_orders.id
  source_reference_no TEXT,           -- GRN number / WO number / JO number

  -- Work Order linkage (for WO_ISSUE / WO_RETURN)
  work_order_id       UUID,
  wo_number           TEXT,

  -- Store location
  store_location      TEXT DEFAULT 'RM Stores',
  -- RM Stores | Assembly Store | Finished Goods | Rejection Bay

  -- Batch / heat tracking
  batch_no            TEXT,
  heat_no             TEXT,

  -- Remarks
  remarks             TEXT,

  -- Audit
  transaction_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by          UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS
ALTER TABLE public.stores_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_stores_txn"   ON public.stores_transactions;
DROP POLICY IF EXISTS "auth_insert_stores_txn" ON public.stores_transactions;

CREATE POLICY "auth_read_stores_txn"   ON public.stores_transactions FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_stores_txn" ON public.stores_transactions FOR INSERT TO authenticated WITH CHECK (true);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_stores_txn_item_id   ON public.stores_transactions(inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_stores_txn_type      ON public.stores_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_stores_txn_source_id ON public.stores_transactions(source_id);
CREATE INDEX IF NOT EXISTS idx_stores_txn_wo_id     ON public.stores_transactions(work_order_id);
CREATE INDEX IF NOT EXISTS idx_stores_txn_date      ON public.stores_transactions(transaction_date DESC);
