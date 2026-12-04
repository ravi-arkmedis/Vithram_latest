-- 194_accounts_debit_note_followup_actions.sql
-- Accounts > Debit Notes screen: Save Remarks, Mark Debit Note Sent, Correct Sent Details.
--
-- Run manually in Supabase AFTER 192_qc_non_reusable_debit_note_followups.sql.
-- Additive only: no existing production, QC, GRN, JO, WO, stock or WIP table or quantity is touched.
--
--  * jo_debit_note_followups gets: qc_rejection_date (date of the saved QC rejection, from the GRN's QC inspection date),
--    sent_by / sent_by_name / sent_recorded_at (who recorded the sending and when - separate from the actual Sent Date),
--    remarks_updated_by_name / remarks_updated_at.
--  * jo_debit_note_followup_events: history of Marked Sent and Sent Details Corrected (previous and new values, reason, user, time).
--    Saving remarks on a Required entry writes NO history event (nothing was sent).
--  * jo_debit_followup_save_remarks / _mark_sent / _correct_sent: one locked transaction each.
--  * jo_nonreusable_debit_sync is replaced (same behaviour as script 192) so it also records qc_rejection_date.
--  There is deliberately no function that moves a Sent entry back to Required.

ALTER TABLE public.jo_debit_note_followups ADD COLUMN IF NOT EXISTS qc_rejection_date        date;
ALTER TABLE public.jo_debit_note_followups ADD COLUMN IF NOT EXISTS sent_by                  uuid;
ALTER TABLE public.jo_debit_note_followups ADD COLUMN IF NOT EXISTS sent_by_name             text;
ALTER TABLE public.jo_debit_note_followups ADD COLUMN IF NOT EXISTS sent_recorded_at         timestamptz;
ALTER TABLE public.jo_debit_note_followups ADD COLUMN IF NOT EXISTS remarks_updated_by_name  text;
ALTER TABLE public.jo_debit_note_followups ADD COLUMN IF NOT EXISTS remarks_updated_at       timestamptz;

-- Entries created by script 192 before this column existed: use the GRN's saved QC inspection date
-- (fall back to the day the entry was created, India time).
UPDATE public.jo_debit_note_followups f
   SET qc_rejection_date = coalesce(g.inspection_date, (f.created_at AT TIME ZONE 'Asia/Kolkata')::date)
  FROM public.grn g
 WHERE g.id = f.grn_id
   AND f.qc_rejection_date IS NULL;

UPDATE public.jo_debit_note_followups
   SET qc_rejection_date = (created_at AT TIME ZONE 'Asia/Kolkata')::date
 WHERE qc_rejection_date IS NULL;

CREATE TABLE IF NOT EXISTS public.jo_debit_note_followup_events (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  followup_id       uuid NOT NULL REFERENCES public.jo_debit_note_followups(id) ON DELETE CASCADE,
  event_type        text NOT NULL CHECK (event_type IN ('Marked Sent', 'Sent Details Corrected')),
  previous_sent_date date,
  new_sent_date      date,
  previous_remarks  text,
  new_remarks       text,
  reason            text,
  user_id           uuid,
  user_name         text,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jo_debit_note_followup_events_fu
  ON public.jo_debit_note_followup_events (followup_id, created_at);

ALTER TABLE public.jo_debit_note_followup_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_jo_debit_note_followup_events" ON public.jo_debit_note_followup_events;
CREATE POLICY "auth_read_jo_debit_note_followup_events"
  ON public.jo_debit_note_followup_events FOR SELECT TO authenticated USING (true);

-- ---------------------------------------------------------------------------------------------
-- Save Remarks (Required entries only). Status stays Debit Note Required; nothing is claimed as sent.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_debit_followup_save_remarks(
  p_id uuid, p_remarks text, p_user_id uuid, p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_row public.jo_debit_note_followups%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.jo_debit_note_followups WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This Debit Note follow-up entry was not found.';
  END IF;
  IF v_row.status <> 'Debit Note Required' THEN
    RAISE EXCEPTION 'This entry is already marked Debit Note Sent. Use Correct Sent Details to change its remarks.';
  END IF;

  UPDATE public.jo_debit_note_followups
     SET accounts_remarks        = NULLIF(btrim(coalesce(p_remarks, '')), ''),
         remarks_updated_by_name = coalesce(p_user_name, 'Unknown'),
         remarks_updated_at      = now(),
         updated_at              = now()
   WHERE id = p_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Mark Debit Note Sent. Sent Date: on/after the saved QC rejection date, not in the future (India date).
-- A retry on an entry that is already Sent changes nothing and writes no second event.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_debit_followup_mark_sent(
  p_id uuid, p_sent_date date, p_user_id uuid, p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_row   public.jo_debit_note_followups%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  SELECT * INTO v_row FROM public.jo_debit_note_followups WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This Debit Note follow-up entry was not found.';
  END IF;

  IF v_row.status = 'Debit Note Sent' THEN
    RETURN jsonb_build_object('ok', true, 'already_sent', true, 'sent_date', v_row.sent_date);
  END IF;

  IF p_sent_date IS NULL THEN
    RAISE EXCEPTION 'Enter the Sent Date.';
  END IF;
  IF p_sent_date > v_today THEN
    RAISE EXCEPTION 'Sent Date cannot be in the future.';
  END IF;
  IF v_row.qc_rejection_date IS NOT NULL AND p_sent_date < v_row.qc_rejection_date THEN
    RAISE EXCEPTION 'Sent Date cannot be before the QC rejection date (%).', to_char(v_row.qc_rejection_date, 'DD-Mon-YYYY');
  END IF;

  UPDATE public.jo_debit_note_followups
     SET status           = 'Debit Note Sent',
         sent_date        = p_sent_date,
         sent_by          = p_user_id,
         sent_by_name     = coalesce(p_user_name, 'Unknown'),
         sent_recorded_at = now(),
         updated_at       = now()
   WHERE id = p_id;

  INSERT INTO public.jo_debit_note_followup_events
    (followup_id, event_type, previous_sent_date, new_sent_date, previous_remarks, new_remarks, user_id, user_name)
  VALUES
    (p_id, 'Marked Sent', NULL, p_sent_date, v_row.accounts_remarks, v_row.accounts_remarks, p_user_id, coalesce(p_user_name, 'Unknown'));

  RETURN jsonb_build_object('ok', true, 'already_sent', false, 'sent_date', p_sent_date);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Correct Sent Details (Sent entries only). Status stays Sent. Reason required. Previous and new values kept.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_debit_followup_correct_sent(
  p_id uuid, p_sent_date date, p_remarks text, p_reason text, p_user_id uuid, p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_row     public.jo_debit_note_followups%ROWTYPE;
  v_today   date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_reason  text := NULLIF(btrim(coalesce(p_reason, '')), '');
  v_remarks text := NULLIF(btrim(coalesce(p_remarks, '')), '');
BEGIN
  SELECT * INTO v_row FROM public.jo_debit_note_followups WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This Debit Note follow-up entry was not found.';
  END IF;
  IF v_row.status <> 'Debit Note Sent' THEN
    RAISE EXCEPTION 'Only a Debit Note Sent entry can be corrected here.';
  END IF;
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Enter the Reason for the correction.';
  END IF;
  IF p_sent_date IS NULL THEN
    RAISE EXCEPTION 'Enter the Sent Date.';
  END IF;
  IF p_sent_date > v_today THEN
    RAISE EXCEPTION 'Sent Date cannot be in the future.';
  END IF;
  IF v_row.qc_rejection_date IS NOT NULL AND p_sent_date < v_row.qc_rejection_date THEN
    RAISE EXCEPTION 'Sent Date cannot be before the QC rejection date (%).', to_char(v_row.qc_rejection_date, 'DD-Mon-YYYY');
  END IF;
  IF p_sent_date IS NOT DISTINCT FROM v_row.sent_date AND v_remarks IS NOT DISTINCT FROM v_row.accounts_remarks THEN
    RAISE EXCEPTION 'Nothing was changed. Change the Sent Date or the Debit Remarks first.';
  END IF;

  UPDATE public.jo_debit_note_followups
     SET sent_date               = p_sent_date,
         accounts_remarks        = v_remarks,
         remarks_updated_by_name = coalesce(p_user_name, 'Unknown'),
         remarks_updated_at      = now(),
         updated_at              = now()
   WHERE id = p_id;

  INSERT INTO public.jo_debit_note_followup_events
    (followup_id, event_type, previous_sent_date, new_sent_date, previous_remarks, new_remarks, reason, user_id, user_name)
  VALUES
    (p_id, 'Sent Details Corrected', v_row.sent_date, p_sent_date, v_row.accounts_remarks, v_remarks, v_reason, p_user_id, coalesce(p_user_name, 'Unknown'));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- QC sync: identical to script 192, plus qc_rejection_date (the GRN's saved QC inspection date).
-- The date is refreshed only together with the other source columns, and only while the entry is untouched.
-- ---------------------------------------------------------------------------------------------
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
  v_qc_date  date;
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
  v_vendor  := coalesce(NULLIF(btrim(coalesce(v_grn.supplier_name, '')), ''), v_jo.vendor_name);
  v_qc_date := coalesce(v_grn.inspection_date, (now() AT TIME ZONE 'Asia/Kolkata')::date);

  FOR v_line IN
    SELECT * FROM public.grn_line_items WHERE grn_id = p_grn_id AND qc_required IS TRUE
  LOOP
    v_reason := NULLIF(btrim(coalesce(v_line.qc_remarks, '')), '');

    IF coalesce(v_line.non_reusable_qty, 0) > 0 AND v_reason IS NOT NULL THEN
      INSERT INTO public.jo_debit_note_followups (
        grn_line_id, grn_id, wo_number, job_order_id, jo_number, jo_date, vendor_name,
        grn_number, grn_invoice_number, component_code, component_name, item_code, item_name,
        rejected_qty, uom, qc_rejection_reason, qc_rejection_date
      ) VALUES (
        v_line.id, p_grn_id, v_wo_no, v_jo.id, v_jo.jo_number, v_jo.jo_date, v_vendor,
        v_grn.grn_number, v_grn.invoice_number, v_grn.component_code, v_grn.component_name,
        v_line.item_code, v_line.item_name,
        v_line.non_reusable_qty, v_line.uom, v_reason, v_qc_date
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
             qc_rejection_date   = EXCLUDED.qc_rejection_date,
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
