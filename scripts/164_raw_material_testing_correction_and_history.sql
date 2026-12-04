-- 164: Raw Material Testing - Correct Entry (field corrections) and the activity History.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 163.
--
-- What this adds (additive; no existing table, column or stock function is changed or removed):
--   1. rmt_activity_log             append-only History of identification, sending, report and correction activity.
--                                   (Quality decisions already live in rmt_decision_history from script 163; the screen merges both.)
--                                   Nothing is back-filled: activity recorded before this script is not invented.
--   2. Logging triggers             write a History row after a successful identification / sending / report save. Each one is
--                                   wrapped so that a logging problem can never roll back or block the real action.
--   3. rmt_entries_sent_lock()      the SAME function as script 162, plus one early exit: while rmt_correct_entry() is running
--                                   (transaction-local setting rmt.correcting = on) the sent-lock steps aside. Nothing else changes.
--   4. rmt_heat_supplier_returned() the hook for the "physical supplier return" boundary. This codebase has no GRN supplier-return
--                                   record yet, so it returns false. When such a record exists, add its check here and Correct
--                                   Entry will start blocking on it everywhere.
--   5. rmt_correct_entry()          Correct Entry for ONE heat, atomically:
--                                     - allowed only while the heat has NOT been received into stock and has NOT been returned to
--                                       the supplier; both are re-checked here under a lock on the heat row (the same lock order as
--                                       Receive into Stock), so a Stores event that happens while the form is open still blocks it
--                                     - mandatory reason; the actual user and time are recorded
--                                     - editable: Heat Number, Material Qty, Tests Requested, Testing Lab, Sample Sent Date and the
--                                       report entries of THIS heat (Report Number, dates, file, this heat's Tests Covered, linking
--                                       or removing this heat's link, adding a new report for this heat)
--                                     - never changes: GRN, Receipt Date, Supplier, Item, Received Qty, UOM
--                                     - shared evidence: Testing Lab / Sample Sent Date (one sending per receipt line) and a report's
--                                       Number / dates / file are changed only if every OTHER heat that shares them is still
--                                       undecided and not stocked / returned. A stocked or returned heat's evidence is protected;
--                                       a sibling heat with its own decision must be corrected first
--                                     - the existing validations are applied again (unique Heat Number, total Material Qty within
--                                       the Received Qty, dates, report rules)
--                                     - withdraws the heat's current approval / rejection (accepted_qty / rejected_qty reduced by the
--                                       heat's own qty, qc_status back to Pending), so the material stays unavailable until a fresh
--                                       Quality decision; the earlier decision is kept in the History row
--                                     - a repeated identical request changes nothing and writes no second History row
--                                   It does NOT receive, reserve or issue stock, record a supplier return, create a GRN or a new
--                                   sending, delete a stored report file, or approve / reject anything.
--
-- NOTE: re-running script 162 afterwards would restore the original rmt_entries_sent_lock() without the bypass. If you ever
-- re-run 162, run this script again afterwards.
--
-- Not changed: grn_receive_into_stock, grn_save_qc, rmt_save_entries, rmt_record_sending, rmt_save_report, rmt_decide_heat,
-- rmt_correct_decision, Current / Available stock, Work Orders, Stores, Inventory.

-- 1. History log -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rmt_activity_log (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_line_item_id  uuid NOT NULL,
  report_id         uuid,
  entry_ids         uuid[] NOT NULL DEFAULT '{}',
  heat_nos          text[] NOT NULL DEFAULT '{}',
  event             text NOT NULL CHECK (event IN (
                      'Heat Identified', 'Heat Details Changed', 'Sending Details Saved', 'Sample Sending Recorded',
                      'Report Added', 'Report Changed', 'Correction')),
  details           text,
  details_json      jsonb,
  reason            text,
  user_id           uuid,
  user_name         text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rmt_activity_log_line ON public.rmt_activity_log (grn_line_item_id, created_at DESC);

ALTER TABLE public.rmt_activity_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_rmt_activity_log" ON public.rmt_activity_log;
CREATE POLICY "auth_read_rmt_activity_log" ON public.rmt_activity_log FOR SELECT TO authenticated USING (true);

-- History is read-only. A row may only be touched by the transaction that created it (the report trigger below
-- appends further heats to the row it just wrote when one report covers several heats).
CREATE OR REPLACE FUNCTION public.rmt_activity_log_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.created_at IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'History rows are read-only.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rmt_activity_log_guard ON public.rmt_activity_log;
CREATE TRIGGER trg_rmt_activity_log_guard
  BEFORE UPDATE OR DELETE ON public.rmt_activity_log
  FOR EACH ROW EXECUTE FUNCTION public.rmt_activity_log_guard();

-- 2. Logging triggers (a failure here is swallowed and never blocks the real action) -------
CREATE OR REPLACE FUNCTION public.rmt_log_entry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('rmt.correcting', true), '') = 'on' THEN
    RETURN NULL;
  END IF;
  BEGIN
    IF TG_OP = 'INSERT' THEN
      INSERT INTO public.rmt_activity_log (grn_line_item_id, entry_ids, heat_nos, event, details, user_id, user_name)
      VALUES (
        NEW.grn_line_item_id,
        ARRAY[NEW.id],
        CASE WHEN NEW.heat_no IS NULL THEN '{}'::text[] ELSE ARRAY[NEW.heat_no] END,
        'Heat Identified',
        format('Heat Number %s, Material Qty %s %s',
               coalesce(NEW.heat_no, '(not entered)'),
               coalesce(trim_scale(NEW.material_qty)::text, '(not entered)'),
               coalesce(NEW.uom, '')),
        coalesce(NEW.created_by, NEW.updated_by),
        coalesce(NEW.created_by_name, NEW.updated_by_name));
    ELSIF NEW.heat_no IS DISTINCT FROM OLD.heat_no OR NEW.material_qty IS DISTINCT FROM OLD.material_qty THEN
      INSERT INTO public.rmt_activity_log (grn_line_item_id, entry_ids, heat_nos, event, details, user_id, user_name)
      VALUES (
        NEW.grn_line_item_id,
        ARRAY[NEW.id],
        CASE WHEN NEW.heat_no IS NULL THEN '{}'::text[] ELSE ARRAY[NEW.heat_no] END,
        'Heat Details Changed',
        format('Heat Number %s to %s; Material Qty %s to %s %s',
               coalesce(OLD.heat_no, '(not entered)'), coalesce(NEW.heat_no, '(not entered)'),
               coalesce(trim_scale(OLD.material_qty)::text, '(not entered)'),
               coalesce(trim_scale(NEW.material_qty)::text, '(not entered)'),
               coalesce(NEW.uom, '')),
        NEW.updated_by, NEW.updated_by_name);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_rmt_log_entry ON public.raw_material_testing_entries;
CREATE TRIGGER trg_rmt_log_entry
  AFTER INSERT OR UPDATE ON public.raw_material_testing_entries
  FOR EACH ROW EXECUTE FUNCTION public.rmt_log_entry();

CREATE OR REPLACE FUNCTION public.rmt_log_sending()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_ids     uuid[];
  v_nos     text[];
  v_tests   text;
  v_details text;
  v_last    text;
BEGIN
  IF coalesce(current_setting('rmt.correcting', true), '') = 'on' THEN
    RETURN NULL;
  END IF;
  BEGIN
    SELECT coalesce(array_agg(e.id ORDER BY e.created_at, e.id), '{}'::uuid[]),
           coalesce(array_agg(e.heat_no ORDER BY e.created_at, e.id) FILTER (WHERE e.heat_no IS NOT NULL), '{}'::text[]),
           coalesce(string_agg(format('%s: %s', coalesce(e.heat_no, '(no heat)'), coalesce(e.tests_requested, 'not set')), ', ' ORDER BY e.created_at, e.id), 'none')
      INTO v_ids, v_nos, v_tests
      FROM public.raw_material_testing_entries e
     WHERE e.grn_line_item_id = NEW.grn_line_item_id;

    v_details := format('Testing Lab: %s; Sample Sent Date: %s; Tests Requested - %s',
                        coalesce(NEW.testing_lab, 'not entered'),
                        coalesce(to_char(NEW.sample_sent_date, 'DD Mon YYYY'), 'not entered'),
                        v_tests);

    IF NEW.status = 'Sent' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Sent') THEN
      -- The same action first saves progress; drop that same-transaction progress row so one action is one row.
      DELETE FROM public.rmt_activity_log
       WHERE grn_line_item_id = NEW.grn_line_item_id AND event = 'Sending Details Saved' AND created_at = now();
      INSERT INTO public.rmt_activity_log (grn_line_item_id, entry_ids, heat_nos, event, details, user_id, user_name)
      VALUES (NEW.grn_line_item_id, v_ids, v_nos, 'Sample Sending Recorded', v_details,
              coalesce(NEW.sent_by, NEW.updated_by), coalesce(NEW.sent_by_name, NEW.updated_by_name));
    ELSIF NEW.status = 'Draft' THEN
      SELECT l.details INTO v_last
        FROM public.rmt_activity_log l
       WHERE l.grn_line_item_id = NEW.grn_line_item_id AND l.event = 'Sending Details Saved'
       ORDER BY l.created_at DESC LIMIT 1;
      IF v_last IS DISTINCT FROM v_details THEN
        INSERT INTO public.rmt_activity_log (grn_line_item_id, entry_ids, heat_nos, event, details, user_id, user_name)
        VALUES (NEW.grn_line_item_id, v_ids, v_nos, 'Sending Details Saved', v_details, NEW.updated_by, NEW.updated_by_name);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_rmt_log_sending ON public.rmt_sendings;
CREATE TRIGGER trg_rmt_log_sending
  AFTER INSERT OR UPDATE ON public.rmt_sendings
  FOR EACH ROW EXECUTE FUNCTION public.rmt_log_sending();

-- One report saved against several heats is ONE History row that names all of them.
CREATE OR REPLACE FUNCTION public.rmt_log_report_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_rep     public.rmt_reports%ROWTYPE;
  v_ids     uuid[];
  v_nos     text[];
  v_cov     text;
  v_details text;
  v_event   text;
  v_log     uuid;
BEGIN
  IF coalesce(current_setting('rmt.correcting', true), '') = 'on' THEN
    RETURN NULL;
  END IF;
  BEGIN
    SELECT * INTO v_rep FROM public.rmt_reports WHERE id = NEW.report_id;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;

    SELECT coalesce(array_agg(h.entry_id ORDER BY e.created_at, e.id), '{}'::uuid[]),
           coalesce(array_agg(e.heat_no ORDER BY e.created_at, e.id) FILTER (WHERE e.heat_no IS NOT NULL), '{}'::text[]),
           coalesce(string_agg(format('%s (%s)', coalesce(e.heat_no, '(no heat)'), coalesce(h.tests_covered, 'tests not set')), ', ' ORDER BY e.created_at, e.id), '')
      INTO v_ids, v_nos, v_cov
      FROM public.rmt_report_heats h
      JOIN public.raw_material_testing_entries e ON e.id = h.entry_id
     WHERE h.report_id = NEW.report_id;

    v_details := format('Report Number %s; Report Date %s; Report Received Date %s; file %s; Tests Covered - %s',
                        coalesce(v_rep.report_number, 'not entered'),
                        coalesce(to_char(v_rep.report_date, 'DD Mon YYYY'), 'not entered'),
                        coalesce(to_char(v_rep.report_received_date, 'DD Mon YYYY'), 'not entered'),
                        coalesce(v_rep.file_name, 'not attached'),
                        v_cov);
    v_event := CASE WHEN v_rep.created_at = now() THEN 'Report Added' ELSE 'Report Changed' END;

    SELECT id INTO v_log FROM public.rmt_activity_log
     WHERE report_id = NEW.report_id AND created_at = now() AND event IN ('Report Added', 'Report Changed')
     LIMIT 1;

    IF v_log IS NULL THEN
      INSERT INTO public.rmt_activity_log (grn_line_item_id, report_id, entry_ids, heat_nos, event, details, user_id, user_name)
      VALUES (v_rep.grn_line_item_id, NEW.report_id, v_ids, v_nos, v_event, v_details,
              coalesce(v_rep.updated_by, v_rep.created_by), coalesce(v_rep.updated_by_name, v_rep.created_by_name));
    ELSE
      UPDATE public.rmt_activity_log SET entry_ids = v_ids, heat_nos = v_nos, details = v_details WHERE id = v_log;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_rmt_log_report_link ON public.rmt_report_heats;
CREATE TRIGGER trg_rmt_log_report_link
  AFTER INSERT ON public.rmt_report_heats
  FOR EACH ROW EXECUTE FUNCTION public.rmt_log_report_link();

-- 3. Sent-lock: identical to script 162 plus the correction bypass ---------------------------
CREATE OR REPLACE FUNCTION public.rmt_entries_sent_lock()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('rmt.correcting', true), '') = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.rmt_sendings WHERE grn_line_item_id = NEW.grn_line_item_id AND status = 'Sent') THEN
      RAISE EXCEPTION 'Sample sending is already recorded for this receipt line, so no rod can be added. Use the Correct Entry process.';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.sending_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.rmt_sendings WHERE id = OLD.sending_id AND status = 'Sent') THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Rod % cannot be removed: its sample sending is recorded. Use the Correct Entry process.', coalesce(OLD.heat_no, '');
    END IF;
    IF NEW.heat_no IS DISTINCT FROM OLD.heat_no
       OR NEW.material_qty IS DISTINCT FROM OLD.material_qty
       OR NEW.uom IS DISTINCT FROM OLD.uom
       OR NEW.tests_requested IS DISTINCT FROM OLD.tests_requested
       OR NEW.sending_id IS DISTINCT FROM OLD.sending_id
       OR NEW.grn_line_item_id IS DISTINCT FROM OLD.grn_line_item_id THEN
      RAISE EXCEPTION 'Rod % is read-only: its sample sending is recorded. Use the Correct Entry process.', coalesce(OLD.heat_no, '');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Supplier-return boundary hook ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rmt_heat_supplier_returned(p_heat_source_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  -- No GRN supplier-return record exists in this database yet. Replace this body with a lookup of the actual physical
  -- supplier-return record for the heat once it exists.
  SELECT false;
$$;

-- 5. Small helper for the change list -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rmt_chg(p_field text, p_old text, p_new text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object('field', p_field, 'old', p_old, 'new', p_new);
$$;

-- 6. Correct Entry ---------------------------------------------------------------------------------
-- p_changes: {
--   "heat_no": text, "material_qty": number, "tests_requested": "UT"|"Chemical"|"Both",
--   "testing_lab": text, "sample_sent_date": "YYYY-MM-DD",
--   "reports": [ { "report_id": uuid|null, "unlink": bool, "report_number": text, "report_date": date|null,
--                  "report_received_date": date|null, "tests_covered": "UT"|"Chemical"|"Both"|"",
--                  "file": { "id", "path", "name", "size", "type" } | null } ]
-- }
-- A key that is missing means "unchanged". report_id null means a NEW report entry linked to this heat only.
CREATE OR REPLACE FUNCTION public.rmt_correct_entry(
  p_entry_id  uuid,
  p_reason    text,
  p_changes   jsonb,
  p_user_id   uuid,
  p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason      text := nullif(btrim(coalesce(p_reason, '')), '');
  v_today       date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_entry       public.raw_material_testing_entries%ROWTYPE;
  v_hs          public.grn_line_heat_sources%ROWTYPE;
  v_line        public.grn_line_items%ROWTYPE;
  v_sending     public.rmt_sendings%ROWTYPE;
  v_dec         public.rmt_heat_decisions%ROWTYPE;
  v_receipt     date;
  v_heat        text;
  v_qty         numeric;
  v_tests       text;
  v_lab         text;
  v_sent_date   date;
  v_sib_prot    text;
  v_sib_dec     text;
  v_total       numeric;
  v_changes     jsonb := '[]'::jsonb;
  v_changed     boolean := false;
  v_withdrew    boolean := false;
  v_removed     text[] := '{}';
  v_prev        jsonb := NULL;
  v_summary_no  text;
  it            jsonb;
  v_rid         uuid;
  v_rep         public.rmt_reports%ROWTYPE;
  v_link        public.rmt_report_heats%ROWTYPE;
  v_cov         text;
  v_unlink      boolean;
  v_rnum        text;
  v_rdate       date;
  v_rrecv       date;
  v_file        jsonb;
  v_oth_names   text;
  v_oth_prot    boolean;
  v_oth_dec     boolean;
  v_fields_chg  boolean;
  v_label       text;
  v_seen        uuid[] := '{}';
  v_new_n       integer := 0;
BEGIN
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Enter the reason for the correction.';
  END IF;
  IF length(v_reason) > 500 THEN
    RAISE EXCEPTION 'The correction reason can be at most 500 characters.';
  END IF;
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' THEN
    RAISE EXCEPTION 'The correction details are missing or invalid.';
  END IF;

  SELECT * INTO v_entry FROM public.raw_material_testing_entries WHERE id = p_entry_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The heat was not found. Reload and try again.';
  END IF;

  -- Lock order matches Receive into Stock: the heat row first, then the other heats of the line, then the line.
  SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE testing_entry_id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This heat has no saved Heat Number and Material Qty to correct.';
  END IF;

  PERFORM 1 FROM public.grn_line_heat_sources
   WHERE grn_line_item_id = v_entry.grn_line_item_id AND id <> v_hs.id
   ORDER BY id FOR UPDATE;

  -- Re-checked under the lock, so a Stores event that happened while the form was open still blocks the save.
  IF v_hs.stock_received_qty > 0
     OR EXISTS (SELECT 1 FROM public.inventory_stock_sources WHERE heat_source_id = v_hs.id) THEN
    RAISE EXCEPTION 'Heat % has already been received into stock, so it can no longer be corrected here.', v_hs.heat_no;
  END IF;
  IF public.rmt_heat_supplier_returned(v_hs.id) THEN
    RAISE EXCEPTION 'Heat % has been returned to the supplier, so it can no longer be corrected here.', v_hs.heat_no;
  END IF;

  v_receipt := public.rmt_assert_line_ok(v_entry.grn_line_item_id);
  SELECT * INTO v_line FROM public.grn_line_items WHERE id = v_entry.grn_line_item_id FOR UPDATE;

  SELECT * INTO v_sending FROM public.rmt_sendings WHERE grn_line_item_id = v_line.id FOR UPDATE;
  IF NOT FOUND OR v_sending.status <> 'Sent' THEN
    RAISE EXCEPTION 'Correct Entry applies once sample sending is recorded. Until then, edit this heat directly.';
  END IF;

  -- Other heats of the same receipt line (they share the one sending).
  SELECT string_agg(coalesce(s.heat_no, '(no heat)'), ', ' ORDER BY s.heat_no)
           FILTER (WHERE s.stock_received_qty > 0
                      OR EXISTS (SELECT 1 FROM public.inventory_stock_sources x WHERE x.heat_source_id = s.id)
                      OR public.rmt_heat_supplier_returned(s.id)),
         string_agg(coalesce(s.heat_no, '(no heat)'), ', ' ORDER BY s.heat_no)
           FILTER (WHERE s.qc_status <> 'Pending')
    INTO v_sib_prot, v_sib_dec
    FROM public.grn_line_heat_sources s
   WHERE s.grn_line_item_id = v_line.id AND s.id <> v_hs.id;

  -- Submitted values (a missing key keeps the saved value).
  v_heat := CASE WHEN p_changes ? 'heat_no' THEN nullif(btrim(coalesce(p_changes->>'heat_no', '')), '') ELSE v_entry.heat_no END;
  v_qty  := CASE WHEN p_changes ? 'material_qty'
                 THEN CASE WHEN nullif(btrim(coalesce(p_changes->>'material_qty', '')), '') IS NULL THEN NULL
                           ELSE (p_changes->>'material_qty')::numeric END
                 ELSE v_entry.material_qty END;
  v_tests := CASE WHEN p_changes ? 'tests_requested' THEN nullif(btrim(coalesce(p_changes->>'tests_requested', '')), '') ELSE v_entry.tests_requested END;
  v_lab   := CASE WHEN p_changes ? 'testing_lab' THEN nullif(btrim(coalesce(p_changes->>'testing_lab', '')), '') ELSE v_sending.testing_lab END;
  v_sent_date := CASE WHEN p_changes ? 'sample_sent_date' THEN nullif(btrim(coalesce(p_changes->>'sample_sent_date', '')), '')::date ELSE v_sending.sample_sent_date END;

  -- Identity, quantity and test rules (same as the original entry rules).
  IF v_heat IS NULL THEN
    RAISE EXCEPTION 'Heat Number cannot be blank.';
  END IF;
  IF length(v_heat) > 100 THEN
    RAISE EXCEPTION 'Heat Number can be at most 100 characters.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.raw_material_testing_entries x
     WHERE lower(btrim(x.heat_no)) = lower(v_heat) AND x.id <> p_entry_id
  ) OR EXISTS (
    SELECT 1 FROM public.grn_line_heat_sources h
     WHERE lower(btrim(h.heat_no)) = lower(v_heat) AND h.testing_entry_id IS DISTINCT FROM p_entry_id
  ) THEN
    RAISE EXCEPTION 'Heat Number % is already recorded against another rod.', v_heat;
  END IF;

  IF v_qty IS NULL OR v_qty <= 0 THEN
    RAISE EXCEPTION 'Material Qty must be greater than zero.';
  END IF;
  IF v_qty <> round(v_qty, 3) THEN
    RAISE EXCEPTION 'Material Qty allows at most 3 decimal places.';
  END IF;

  SELECT coalesce(sum(x.material_qty), 0) INTO v_total
    FROM public.raw_material_testing_entries x
   WHERE x.grn_line_item_id = v_line.id AND x.id <> p_entry_id;
  v_total := v_total + v_qty + coalesce((
    SELECT sum(h.material_qty) FROM public.grn_line_heat_sources h
     WHERE h.grn_line_item_id = v_line.id AND h.testing_entry_id IS NULL), 0);
  IF round(v_total, 3) > round(coalesce(v_line.received_qty, 0), 3) THEN
    RAISE EXCEPTION 'Total rod quantity (%) would be above the Received Qty (%) of this line.',
      v_total::double precision, coalesce(v_line.received_qty, 0)::double precision;
  END IF;

  IF v_tests IS NULL OR v_tests NOT IN ('UT', 'Chemical', 'Both') THEN
    RAISE EXCEPTION 'Select Tests Requested (UT, Chemical or Both).';
  END IF;

  IF v_lab IS NULL THEN
    RAISE EXCEPTION 'Enter the Testing Lab.';
  END IF;
  IF length(v_lab) > 200 THEN
    RAISE EXCEPTION 'Testing Lab can be at most 200 characters.';
  END IF;
  IF v_sent_date IS NULL THEN
    RAISE EXCEPTION 'Select the Sample Sent Date.';
  END IF;
  IF v_sent_date > v_today THEN
    RAISE EXCEPTION 'Sample Sent Date cannot be in the future.';
  END IF;
  IF v_receipt IS NOT NULL AND v_sent_date < v_receipt THEN
    RAISE EXCEPTION 'Sample Sent Date cannot be before the GRN Receipt Date (%).', to_char(v_receipt, 'DD Mon YYYY');
  END IF;
  IF EXISTS (SELECT 1 FROM public.rmt_reports WHERE grn_line_item_id = v_line.id AND report_date IS NOT NULL AND report_date < v_sent_date) THEN
    RAISE EXCEPTION 'Sample Sent Date cannot be after the Report Date of a saved report on this receipt line.';
  END IF;

  -- Shared sending: one sending serves every heat of the line.
  IF (v_lab IS DISTINCT FROM v_sending.testing_lab OR v_sent_date IS DISTINCT FROM v_sending.sample_sent_date) THEN
    IF v_sib_prot IS NOT NULL THEN
      RAISE EXCEPTION 'Testing Lab and Sample Sent Date are shared with Heat %, which has already been received into stock or returned to the supplier, so they cannot be changed here.', v_sib_prot;
    END IF;
    IF v_sib_dec IS NOT NULL THEN
      RAISE EXCEPTION 'Testing Lab and Sample Sent Date are shared with Heat %, which has its own Quality decision. Correct that heat first so its evidence is not changed silently.', v_sib_dec;
    END IF;
  END IF;

  -- From here on the sent-lock and the generic logging triggers step aside; this function writes ONE History row itself.
  PERFORM set_config('rmt.correcting', 'on', true);

  -- Report entries -------------------------------------------------------------------------------
  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_changes->'reports', '[]'::jsonb)) LOOP
    v_rid    := nullif(btrim(coalesce(it->>'report_id', '')), '')::uuid;
    v_unlink := coalesce((it->>'unlink')::boolean, false);
    v_cov    := nullif(btrim(coalesce(it->>'tests_covered', '')), '');
    v_file   := CASE WHEN jsonb_typeof(it->'file') = 'object' THEN it->'file' ELSE NULL END;
    IF v_cov IS NOT NULL AND v_cov NOT IN ('UT', 'Chemical', 'Both') THEN
      RAISE EXCEPTION 'Tests Covered must be UT, Chemical or Both.';
    END IF;

    IF v_rid IS NOT NULL THEN
      IF v_rid = ANY (v_seen) THEN
        RAISE EXCEPTION 'The same report is submitted twice.';
      END IF;
      v_seen := v_seen || v_rid;

      SELECT * INTO v_rep FROM public.rmt_reports WHERE id = v_rid AND grn_line_item_id = v_line.id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'A saved report was not found on this receipt line. Reload and try again.';
      END IF;
      SELECT * INTO v_link FROM public.rmt_report_heats WHERE report_id = v_rid AND entry_id = p_entry_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Report % is not linked to Heat %.', coalesce(v_rep.report_number, '(no number)'), v_entry.heat_no;
      END IF;
      v_label := 'Report ' || coalesce(v_rep.report_number, '(no number)');

      SELECT string_agg(coalesce(e.heat_no, '(no heat)'), ', ' ORDER BY e.created_at, e.id),
             coalesce(bool_or(coalesce(s.stock_received_qty, 0) > 0
                              OR EXISTS (SELECT 1 FROM public.inventory_stock_sources x WHERE x.heat_source_id = s.id)
                              OR public.rmt_heat_supplier_returned(s.id)), false),
             coalesce(bool_or(coalesce(s.qc_status, 'Pending') <> 'Pending'), false)
        INTO v_oth_names, v_oth_prot, v_oth_dec
        FROM public.rmt_report_heats rh
        JOIN public.raw_material_testing_entries e ON e.id = rh.entry_id
        LEFT JOIN public.grn_line_heat_sources s ON s.testing_entry_id = rh.entry_id
       WHERE rh.report_id = v_rid AND rh.entry_id <> p_entry_id;

      IF v_unlink THEN
        IF (SELECT count(*) FROM public.rmt_report_heats WHERE report_id = v_rid) <= 1 THEN
          RAISE EXCEPTION '% is linked only to this heat, so its link cannot be removed. Edit its details instead.', v_label;
        END IF;
        DELETE FROM public.rmt_report_heats WHERE id = v_link.id;
        v_changes := v_changes || public.rmt_chg(v_label || ': link to this heat', 'Linked', 'Removed (report stays with ' || v_oth_names || ')');
        v_changed := true;
        CONTINUE;
      END IF;

      v_rnum  := CASE WHEN it ? 'report_number' THEN nullif(btrim(coalesce(it->>'report_number', '')), '') ELSE v_rep.report_number END;
      v_rdate := CASE WHEN it ? 'report_date' THEN nullif(btrim(coalesce(it->>'report_date', '')), '')::date ELSE v_rep.report_date END;
      v_rrecv := CASE WHEN it ? 'report_received_date' THEN nullif(btrim(coalesce(it->>'report_received_date', '')), '')::date ELSE v_rep.report_received_date END;
    ELSE
      v_new_n := v_new_n + 1;
      v_label := 'New report ' || v_new_n;
      v_rnum  := nullif(btrim(coalesce(it->>'report_number', '')), '');
      v_rdate := nullif(btrim(coalesce(it->>'report_date', '')), '')::date;
      v_rrecv := nullif(btrim(coalesce(it->>'report_received_date', '')), '')::date;
    END IF;

    IF v_rnum IS NOT NULL AND length(v_rnum) > 100 THEN
      RAISE EXCEPTION '%: Report Number can be at most 100 characters.', v_label;
    END IF;
    IF v_rdate IS NOT NULL THEN
      IF v_rdate > v_today THEN
        RAISE EXCEPTION '%: Report Date cannot be in the future.', v_label;
      END IF;
      IF v_rdate < v_sent_date THEN
        RAISE EXCEPTION '%: Report Date cannot be before the Sample Sent Date (%).', v_label, to_char(v_sent_date, 'DD Mon YYYY');
      END IF;
    END IF;
    IF v_rrecv IS NOT NULL THEN
      IF v_rdate IS NULL THEN
        RAISE EXCEPTION '%: enter the Report Date before the Report Received Date.', v_label;
      END IF;
      IF v_rrecv > v_today THEN
        RAISE EXCEPTION '%: Report Received Date cannot be in the future.', v_label;
      END IF;
      IF v_rrecv < v_rdate THEN
        RAISE EXCEPTION '%: Report Received Date cannot be before the Report Date.', v_label;
      END IF;
    END IF;

    IF v_rid IS NULL THEN
      IF v_rnum IS NULL AND v_rdate IS NULL AND v_rrecv IS NULL AND v_file IS NULL THEN
        RAISE EXCEPTION '%: enter the report details or remove this entry.', v_label;
      END IF;
      INSERT INTO public.rmt_reports
        (grn_line_item_id, sending_id, report_number, report_date, report_received_date,
         created_by, created_by_name, updated_by, updated_by_name)
      VALUES
        (v_line.id, v_sending.id, v_rnum, v_rdate, v_rrecv, p_user_id, p_user_name, p_user_id, p_user_name)
      RETURNING * INTO v_rep;
      IF v_file IS NOT NULL THEN
        UPDATE public.rmt_reports
           SET file_id   = nullif(v_file->>'id', '')::uuid,
               file_path = nullif(v_file->>'path', ''),
               file_name = nullif(v_file->>'name', ''),
               file_size = nullif(v_file->>'size', '')::bigint,
               file_type = nullif(v_file->>'type', '')
         WHERE id = v_rep.id;
      END IF;
      INSERT INTO public.rmt_report_heats (report_id, entry_id, tests_covered) VALUES (v_rep.id, p_entry_id, v_cov);
      v_changes := v_changes || public.rmt_chg(
        'New report added for this heat', NULL,
        format('Report Number %s; Report Date %s; file %s; Tests Covered %s',
               coalesce(v_rnum, 'not entered'), coalesce(to_char(v_rdate, 'DD Mon YYYY'), 'not entered'),
               coalesce(v_file->>'name', 'not attached'), coalesce(v_cov, 'not set')));
      v_changed := true;
      CONTINUE;
    END IF;

    -- Existing report: report-level fields are shared by every heat linked to it.
    v_fields_chg := v_rnum IS DISTINCT FROM v_rep.report_number
                 OR v_rdate IS DISTINCT FROM v_rep.report_date
                 OR v_rrecv IS DISTINCT FROM v_rep.report_received_date
                 OR v_file IS NOT NULL;
    IF v_fields_chg AND v_oth_prot THEN
      RAISE EXCEPTION '% is shared with Heat %, and a heat sharing it has already been received into stock or returned to the supplier. Its Report Number, dates and file are protected and cannot be changed here.', v_label, v_oth_names;
    END IF;
    IF v_fields_chg AND v_oth_dec THEN
      RAISE EXCEPTION '% is shared with Heat %, and a heat sharing it has its own Quality decision. Correct that heat first so its evidence is not changed silently.', v_label, v_oth_names;
    END IF;

    IF v_rnum IS DISTINCT FROM v_rep.report_number THEN
      v_changes := v_changes || public.rmt_chg(v_label || ': Report Number', v_rep.report_number, v_rnum);
    END IF;
    IF v_rdate IS DISTINCT FROM v_rep.report_date THEN
      v_changes := v_changes || public.rmt_chg(v_label || ': Report Date', to_char(v_rep.report_date, 'DD Mon YYYY'), to_char(v_rdate, 'DD Mon YYYY'));
    END IF;
    IF v_rrecv IS DISTINCT FROM v_rep.report_received_date THEN
      v_changes := v_changes || public.rmt_chg(v_label || ': Report Received Date', to_char(v_rep.report_received_date, 'DD Mon YYYY'), to_char(v_rrecv, 'DD Mon YYYY'));
    END IF;
    IF v_rnum IS DISTINCT FROM v_rep.report_number
       OR v_rdate IS DISTINCT FROM v_rep.report_date
       OR v_rrecv IS DISTINCT FROM v_rep.report_received_date THEN
      UPDATE public.rmt_reports
         SET report_number = v_rnum, report_date = v_rdate, report_received_date = v_rrecv,
             updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
       WHERE id = v_rid;
      v_changed := true;
    END IF;

    IF v_file IS NOT NULL THEN
      -- The earlier file stays in storage; its name and path are kept in the History row.
      v_changes := v_changes || (public.rmt_chg(v_label || ': Report file', v_rep.file_name, v_file->>'name')
                                 || jsonb_build_object('old_path', v_rep.file_path, 'new_path', v_file->>'path'));
      UPDATE public.rmt_reports
         SET file_id   = nullif(v_file->>'id', '')::uuid,
             file_path = nullif(v_file->>'path', ''),
             file_name = nullif(v_file->>'name', ''),
             file_size = nullif(v_file->>'size', '')::bigint,
             file_type = nullif(v_file->>'type', ''),
             updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
       WHERE id = v_rid;
      v_changed := true;
    END IF;

    IF v_cov IS DISTINCT FROM v_link.tests_covered THEN
      v_changes := v_changes || public.rmt_chg(v_label || ': Tests Covered for this heat', v_link.tests_covered, v_cov);
      UPDATE public.rmt_report_heats SET tests_covered = v_cov WHERE id = v_link.id;
      v_changed := true;
    END IF;
  END LOOP;

  -- Heat-level fields ---------------------------------------------------------------------------------
  IF v_heat IS DISTINCT FROM v_entry.heat_no THEN
    v_changes := v_changes || public.rmt_chg('Heat Number', v_entry.heat_no, v_heat);
    v_changed := true;
  END IF;
  IF v_qty IS DISTINCT FROM v_entry.material_qty THEN
    v_changes := v_changes || public.rmt_chg('Material Qty (' || coalesce(v_line.uom, '') || ')', trim_scale(v_entry.material_qty)::text, trim_scale(v_qty)::text);
    v_changed := true;
  END IF;
  IF v_tests IS DISTINCT FROM v_entry.tests_requested THEN
    v_changes := v_changes || public.rmt_chg('Tests Requested', v_entry.tests_requested, v_tests);
    IF v_entry.tests_requested IN ('UT', 'Both') AND v_tests NOT IN ('UT', 'Both') THEN v_removed := v_removed || 'UT'; END IF;
    IF v_entry.tests_requested IN ('Chemical', 'Both') AND v_tests NOT IN ('Chemical', 'Both') THEN v_removed := v_removed || 'Chemical'; END IF;
    IF array_length(v_removed, 1) > 0 THEN
      v_changes := v_changes || public.rmt_chg('Requested test removed', array_to_string(v_removed, ' and '), 'no longer requested - recorded as a correction, fresh Quality review required');
    END IF;
    v_changed := true;
  END IF;
  IF v_lab IS DISTINCT FROM v_sending.testing_lab THEN
    v_changes := v_changes || public.rmt_chg('Testing Lab', v_sending.testing_lab, v_lab);
    v_changed := true;
  END IF;
  IF v_sent_date IS DISTINCT FROM v_sending.sample_sent_date THEN
    v_changes := v_changes || public.rmt_chg('Sample Sent Date', to_char(v_sending.sample_sent_date, 'DD Mon YYYY'), to_char(v_sent_date, 'DD Mon YYYY'));
    v_changed := true;
  END IF;

  -- A repeated identical request (or one that changes nothing) writes nothing and adds no second History row.
  IF NOT v_changed AND v_hs.qc_status = 'Pending' THEN
    RETURN jsonb_build_object('ok', true, 'no_change', true, 'heat_no', v_hs.heat_no);
  END IF;

  -- Withdraw the heat's current approval / rejection (uses the OLD qty, before it is changed below).
  IF v_hs.qc_status <> 'Pending' THEN
    IF v_hs.qc_status = 'Approved' THEN
      IF coalesce(v_line.accepted_qty, 0) - v_hs.material_qty < coalesce(v_line.stock_received_qty, 0) THEN
        RAISE EXCEPTION 'Withdrawing this approval would leave less accepted quantity than has already been received into stock. Nothing was changed.';
      END IF;
      UPDATE public.grn_line_items SET accepted_qty = GREATEST(0, coalesce(accepted_qty, 0) - v_hs.material_qty) WHERE id = v_line.id;
    ELSE
      UPDATE public.grn_line_items SET rejected_qty = GREATEST(0, coalesce(rejected_qty, 0) - v_hs.material_qty) WHERE id = v_line.id;
    END IF;

    SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = p_entry_id;
    v_prev := jsonb_build_object(
      'decision', v_hs.qc_status,
      'decided_by_name', v_dec.decided_by_name,
      'decided_at', v_dec.decided_at,
      'rejection_reason', v_dec.rejection_reason);

    UPDATE public.grn_line_heat_sources SET qc_status = 'Pending' WHERE id = v_hs.id;
    DELETE FROM public.rmt_heat_decisions WHERE entry_id = p_entry_id;
    v_withdrew := true;
  END IF;

  IF v_heat IS DISTINCT FROM v_entry.heat_no OR v_qty IS DISTINCT FROM v_entry.material_qty OR v_tests IS DISTINCT FROM v_entry.tests_requested THEN
    UPDATE public.raw_material_testing_entries
       SET heat_no = v_heat, material_qty = v_qty, tests_requested = v_tests,
           updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
     WHERE id = p_entry_id;
  END IF;
  IF v_heat IS DISTINCT FROM v_entry.heat_no OR v_qty IS DISTINCT FROM v_entry.material_qty THEN
    UPDATE public.grn_line_heat_sources SET heat_no = v_heat, material_qty = v_qty WHERE id = v_hs.id;
  END IF;
  IF v_lab IS DISTINCT FROM v_sending.testing_lab OR v_sent_date IS DISTINCT FROM v_sending.sample_sent_date THEN
    UPDATE public.rmt_sendings
       SET testing_lab = v_lab, sample_sent_date = v_sent_date,
           updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
     WHERE id = v_sending.id;
  END IF;

  INSERT INTO public.rmt_activity_log
    (grn_line_item_id, entry_ids, heat_nos, event, reason, details_json, user_id, user_name)
  VALUES
    (v_line.id, ARRAY[p_entry_id], ARRAY[v_heat], 'Correction', v_reason,
     jsonb_build_object(
       'changes', v_changes,
       'previous_heat_no', v_entry.heat_no,
       'decision_withdrawn', v_withdrew,
       'previous_decision', v_prev),
     p_user_id, p_user_name);

  IF v_withdrew THEN
    PERFORM public.grn_refresh_ready_flag(v_line.grn_id);
  END IF;

  RETURN jsonb_build_object('ok', true, 'no_change', false, 'heat_no', v_heat, 'decision_withdrawn', v_withdrew);
END;
$$;

REVOKE ALL ON FUNCTION public.rmt_correct_entry(uuid, text, jsonb, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rmt_heat_supplier_returned(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rmt_correct_entry(uuid, text, jsonb, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_heat_supplier_returned(uuid) TO service_role;
