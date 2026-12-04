-- 192_qc_non_reusable_debit_note_followups.sql
-- Accounts Debit Note Follow-up: one source-linked "Debit Note Required" entry for every
-- saved QC Non-reusable result of a Job Order return GRN Item line.
--
-- Run manually in Supabase. Additive only: nothing existing is altered.
--  * public.jo_debit_note_followups            - the Accounts entries (one per GRN Item line, UNIQUE)
--  * public.jo_nonreusable_debit_sync(grn_id)  - idempotent; called by the app after a successful Save QC Results
--
-- Rules implemented
--  * Entry only when the saved line has Non-reusable Qty > 0 AND a saved QC rejection reason (QC Remarks).
--    Rework Qty alone creates nothing.
--  * Accounts Rejected Qty = the line's Non-reusable Qty (not the total Rejected Qty).
--  * Re-saving an unchanged result never creates a second entry (UNIQUE grn_line_id + upsert).
--  * Source columns are refreshed from QC only while the entry is still untouched
--    (status 'Debit Note Required' and no Sent Date). A Sent entry is never changed by QC.
--  * An untouched entry (no Accounts remarks, no Sent Date) is removed if a permitted QC correction
--    later brings the line's Non-reusable Qty to 0. Entries Accounts has worked on are kept.
--  * No production quantity, WO Qty Pending/Completed, Inventory WIP or stock is touched here.

CREATE TABLE IF NOT EXISTS public.jo_debit_note_followups (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_line_id          uuid NOT NULL UNIQUE,
  grn_id               uuid NOT NULL,
  source_type          text NOT NULL DEFAULT 'QC_NON_REUSABLE',
  -- read-only QC source information
  wo_number            text,
  job_order_id         uuid,
  jo_number            text,
  jo_date              date,
  vendor_name          text,
  grn_number           text,
  grn_invoice_number   text,
  component_code       text,
  component_name       text,
  item_code            text,
  item_name            text,
  rejected_qty         numeric(14,3) NOT NULL,
  uom                  text,
  qc_rejection_reason  text,
  -- Accounts-owned fields (edited by the Accounts follow-up screen)
  status               text NOT NULL DEFAULT 'Debit Note Required',
  accounts_remarks     text,
  sent_date            date,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jo_debit_note_followups_qty_positive CHECK (rejected_qty > 0)
);

CREATE INDEX IF NOT EXISTS idx_jo_debit_note_followups_grn  ON public.jo_debit_note_followups (grn_id);
CREATE INDEX IF NOT EXISTS idx_jo_debit_note_followups_jo   ON public.jo_debit_note_followups (job_order_id);
CREATE INDEX IF NOT EXISTS idx_jo_debit_note_followups_stat ON public.jo_debit_note_followups (status, created_at DESC);

ALTER TABLE public.jo_debit_note_followups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_jo_debit_note_followups" ON public.jo_debit_note_followups;
CREATE POLICY "auth_read_jo_debit_note_followups"
  ON public.jo_debit_note_followups FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.jo_nonreusable_debit_sync(p_grn_id uuid) RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn      public.grn%ROWTYPE;
  v_jo       public.job_orders%ROWTYPE;
  v_wo_no    text;
  v_line     public.grn_line_items%ROWTYPE;
  v_reason   text;
  v_vendor   text;
  v_count    integer := 0;
BEGIN
  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id;
  IF NOT FOUND OR v_grn.source_type IS DISTINCT FROM 'JO' OR v_grn.status = 'Draft' THEN
    RETURN 0;
  END IF;

  SELECT * INTO v_jo FROM public.job_orders WHERE id = v_grn.source_id;
  IF FOUND AND v_jo.work_order_id IS NOT NULL THEN
    SELECT wo.wo_number INTO v_wo_no FROM public.work_orders wo WHERE wo.id = v_jo.work_order_id;
  END IF;
  v_vendor := coalesce(NULLIF(btrim(coalesce(v_grn.supplier_name, '')), ''), v_jo.vendor_name);

  FOR v_line IN
    SELECT * FROM public.grn_line_items WHERE grn_id = p_grn_id AND qc_required IS TRUE
  LOOP
    v_reason := NULLIF(btrim(coalesce(v_line.qc_remarks, '')), '');

    IF coalesce(v_line.non_reusable_qty, 0) > 0 AND v_reason IS NOT NULL THEN
      INSERT INTO public.jo_debit_note_followups (
        grn_line_id, grn_id, wo_number, job_order_id, jo_number, jo_date, vendor_name,
        grn_number, grn_invoice_number, component_code, component_name, item_code, item_name,
        rejected_qty, uom, qc_rejection_reason
      ) VALUES (
        v_line.id, p_grn_id, v_wo_no, v_jo.id, v_jo.jo_number, v_jo.jo_date, v_vendor,
        v_grn.grn_number, v_grn.invoice_number, v_grn.component_code, v_grn.component_name,
        v_line.item_code, v_line.item_name,
        v_line.non_reusable_qty, v_line.uom, v_reason
      )
      ON CONFLICT (grn_line_id) DO UPDATE
         SET wo_number           = EXCLUDED.wo_number,
             job_order_id        = EXCLUDED.job_order_id,
             jo_number           = EXCLUDED.jo_number,
             jo_date             = EXCLUDED.jo_date,
             vendor_name         = EXCLUDED.vendor_name,
             grn_number          = EXCLUDED.grn_number,
             grn_invoice_number  = EXCLUDED.grn_invoice_number,
             component_code      = EXCLUDED.component_code,
             component_name      = EXCLUDED.component_name,
             item_code           = EXCLUDED.item_code,
             item_name           = EXCLUDED.item_name,
             rejected_qty        = EXCLUDED.rejected_qty,
             uom                 = EXCLUDED.uom,
             qc_rejection_reason = EXCLUDED.qc_rejection_reason,
             updated_at          = now()
       WHERE jo_debit_note_followups.status = 'Debit Note Required'
         AND jo_debit_note_followups.sent_date IS NULL
         AND (   jo_debit_note_followups.rejected_qty        IS DISTINCT FROM EXCLUDED.rejected_qty
              OR jo_debit_note_followups.qc_rejection_reason IS DISTINCT FROM EXCLUDED.qc_rejection_reason
              OR jo_debit_note_followups.vendor_name         IS DISTINCT FROM EXCLUDED.vendor_name
              OR jo_debit_note_followups.grn_invoice_number  IS DISTINCT FROM EXCLUDED.grn_invoice_number
              OR jo_debit_note_followups.uom                 IS DISTINCT FROM EXCLUDED.uom);
      v_count := v_count + 1;
    ELSIF coalesce(v_line.non_reusable_qty, 0) = 0 THEN
      DELETE FROM public.jo_debit_note_followups f
       WHERE f.grn_line_id = v_line.id
         AND f.status = 'Debit Note Required'
         AND f.sent_date IS NULL
         AND NULLIF(btrim(coalesce(f.accounts_remarks, '')), '') IS NULL;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;
