-- 162: Raw Material Testing - Sample Sending and External Laboratory Reports.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 161.
--
-- What this adds (all additive; no existing function, table or column is changed or removed):
--   1. raw_material_testing_entries gets two NEW nullable columns: tests_requested (UT / Chemical / Both) and sending_id.
--   2. rmt_sendings               ONE joint sending per GRN material line (unique on the line, so a retry can never create a
--                                 second sending). status 'Draft' = progress saved, 'Sent' = Record Sample Sending done.
--                                 Testing Lab is plain text here - there is no laboratory master or supplier link; saved
--                                 names are suggested back from this table.
--   3. Lock trigger on raw_material_testing_entries: once a sending is 'Sent', its rods can no longer be inserted, deleted or
--      have Heat Number / Material Qty / UOM / Tests Requested changed through ordinary editing. (This is done with a trigger
--      so the existing rmt_save_entries / rmt_delete_entry functions from script 161 stay untouched.)
--   4. rmt_save_sending_draft()   progress save. Never marks anything as sent.
--   5. rmt_record_sending()       the explicit action. Validates everything, records once, idempotent on retry.
--   6. rmt_reports / rmt_report_heats   one report row per uploaded file; one link row per (report, rod/Heat) holding that
--                                 heat's own Tests Covered. Reports are never merged and never copy a decision between heats.
--   7. rmt_save_report()          add / edit a report against explicitly selected heats. Incomplete progress may be saved.
--   8. rmt_heat_report_status()   the single source of truth for per-heat report completeness (used by the screen and available
--                                 to the future Quality Decision step to block Approve for Use).
--   9. Private storage bucket rmt-reports (20 MB per file, same limit as other attachment buckets).
--
-- Not changed: grn_receive_into_stock, GRN QC, grn_line_heat_sources, Current Stock, Available / Reserved, Work Orders,
-- Stores, Inventory. Nothing here approves, rejects, receives, reserves or issues stock, and the small laboratory sample is
-- never deducted from Material Qty.

-- 1. New columns on the rod table ------------------------------------------------
ALTER TABLE public.raw_material_testing_entries
  ADD COLUMN IF NOT EXISTS tests_requested text,
  ADD COLUMN IF NOT EXISTS sending_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rmt_entries_tests_requested_chk'
  ) THEN
    ALTER TABLE public.raw_material_testing_entries
      ADD CONSTRAINT rmt_entries_tests_requested_chk
      CHECK (tests_requested IS NULL OR tests_requested IN ('UT', 'Chemical', 'Both'));
  END IF;
END $$;

-- 2. Sending record --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rmt_sendings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_line_item_id  uuid NOT NULL,
  grn_id            uuid,
  status            text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Sent')),
  testing_lab       text CHECK (testing_lab IS NULL OR btrim(testing_lab) <> ''),
  sample_sent_date  date,
  sent_at           timestamptz,
  sent_by           uuid,
  sent_by_name      text,
  created_by        uuid,
  created_by_name   text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        uuid,
  updated_by_name   text,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rmt_sendings_line ON public.rmt_sendings (grn_line_item_id);
CREATE INDEX IF NOT EXISTS idx_rmt_sendings_lab ON public.rmt_sendings (lower(btrim(testing_lab))) WHERE testing_lab IS NOT NULL;

ALTER TABLE public.rmt_sendings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_rmt_sendings" ON public.rmt_sendings;
CREATE POLICY "auth_read_rmt_sendings" ON public.rmt_sendings FOR SELECT TO authenticated USING (true);

-- 3. Lock rods once their sending is recorded -----------------------------------
CREATE OR REPLACE FUNCTION public.rmt_entries_sent_lock()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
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

DROP TRIGGER IF EXISTS trg_rmt_entries_sent_lock ON public.raw_material_testing_entries;
CREATE TRIGGER trg_rmt_entries_sent_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.raw_material_testing_entries
  FOR EACH ROW EXECUTE FUNCTION public.rmt_entries_sent_lock();

-- Shared checks: a submitted GRN, QC-required Raw Material line. Returns the Receipt Date. ----
CREATE OR REPLACE FUNCTION public.rmt_assert_line_ok(p_line_id uuid)
RETURNS date
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_line public.grn_line_items%ROWTYPE;
  v_grn  public.grn%ROWTYPE;
  v_type text;
BEGIN
  SELECT * INTO v_line FROM public.grn_line_items WHERE id = p_line_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The saved receipt connection was not found.';
  END IF;
  SELECT * INTO v_grn FROM public.grn WHERE id = v_line.grn_id;
  IF NOT FOUND OR lower(coalesce(v_grn.status, '')) IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION 'The receipt for this line is not a submitted Goods Receipt.';
  END IF;
  IF v_line.qc_required IS NOT TRUE THEN
    RAISE EXCEPTION 'This receipt line does not require Quality Control.';
  END IF;
  SELECT t.name INTO v_type
    FROM public.inventory_items i
    LEFT JOIN public.inventory_item_types t ON t.id = i.item_type_id
   WHERE lower(btrim(i.item_code)) = lower(btrim(v_line.item_code))
   LIMIT 1;
  IF lower(btrim(coalesce(v_type, ''))) <> 'raw material' THEN
    RAISE EXCEPTION 'Item % is not a Raw Material Item.', v_line.item_code;
  END IF;
  RETURN v_grn.grn_date::date;
END;
$$;

-- 4. Progress save (never marks samples as sent) ---------------------------------
CREATE OR REPLACE FUNCTION public.rmt_save_sending_draft(
  p_grn_line_item_id uuid,
  p_tests            jsonb,   -- [{ "entry_id": uuid, "tests_requested": "UT" | "Chemical" | "Both" | "" }]
  p_testing_lab      text,
  p_sample_sent_date date,
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_line     public.grn_line_items%ROWTYPE;
  v_receipt  date;
  v_today    date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_lab      text := nullif(btrim(coalesce(p_testing_lab, '')), '');
  v_sending  public.rmt_sendings%ROWTYPE;
  t          jsonb;
  v_entry    uuid;
  v_tests    text;
  v_seen     uuid[] := '{}';
BEGIN
  SELECT * INTO v_line FROM public.grn_line_items WHERE id = p_grn_line_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The saved receipt connection was not found.';
  END IF;
  v_receipt := public.rmt_assert_line_ok(p_grn_line_item_id);

  SELECT * INTO v_sending FROM public.rmt_sendings WHERE grn_line_item_id = p_grn_line_item_id FOR UPDATE;
  IF FOUND AND v_sending.status = 'Sent' THEN
    RAISE EXCEPTION 'Sample sending is already recorded for this receipt line. Use the Correct Entry process to change it.';
  END IF;

  IF p_tests IS NULL OR jsonb_typeof(p_tests) <> 'array' THEN
    RAISE EXCEPTION 'Tests Requested entries are missing or invalid.';
  END IF;
  IF v_lab IS NOT NULL AND length(v_lab) > 200 THEN
    RAISE EXCEPTION 'Testing Lab can be at most 200 characters.';
  END IF;
  IF p_sample_sent_date IS NOT NULL THEN
    IF p_sample_sent_date > v_today THEN
      RAISE EXCEPTION 'Sample Sent Date cannot be in the future.';
    END IF;
    IF v_receipt IS NOT NULL AND p_sample_sent_date < v_receipt THEN
      RAISE EXCEPTION 'Sample Sent Date cannot be before the GRN Receipt Date (%).', to_char(v_receipt, 'DD Mon YYYY');
    END IF;
  END IF;

  FOR t IN SELECT * FROM jsonb_array_elements(p_tests) LOOP
    v_entry := nullif(btrim(coalesce(t->>'entry_id', '')), '')::uuid;
    v_tests := nullif(btrim(coalesce(t->>'tests_requested', '')), '');
    IF v_entry IS NULL THEN
      RAISE EXCEPTION 'A rod reference is missing. Reload and try again.';
    END IF;
    IF v_entry = ANY (v_seen) THEN
      RAISE EXCEPTION 'The same rod is submitted twice.';
    END IF;
    v_seen := v_seen || v_entry;
    IF v_tests IS NOT NULL AND v_tests NOT IN ('UT', 'Chemical', 'Both') THEN
      RAISE EXCEPTION 'Tests Requested must be UT, Chemical or Both.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.raw_material_testing_entries WHERE id = v_entry AND grn_line_item_id = p_grn_line_item_id
    ) THEN
      RAISE EXCEPTION 'A rod no longer exists on this receipt line. Reload and try again.';
    END IF;
    UPDATE public.raw_material_testing_entries
       SET tests_requested = v_tests, updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
     WHERE id = v_entry AND tests_requested IS DISTINCT FROM v_tests;
  END LOOP;

  IF v_sending.id IS NULL THEN
    INSERT INTO public.rmt_sendings
      (grn_line_item_id, grn_id, status, testing_lab, sample_sent_date, created_by, created_by_name, updated_by, updated_by_name)
    VALUES
      (p_grn_line_item_id, v_line.grn_id, 'Draft', v_lab, p_sample_sent_date, p_user_id, p_user_name, p_user_id, p_user_name)
    RETURNING * INTO v_sending;
  ELSE
    UPDATE public.rmt_sendings
       SET testing_lab = v_lab, sample_sent_date = p_sample_sent_date,
           updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
     WHERE id = v_sending.id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', 'Draft', 'sending_id', v_sending.id);
END;
$$;

-- 5. Record Sample Sending (explicit, once) ---------------------------------------
CREATE OR REPLACE FUNCTION public.rmt_record_sending(
  p_grn_line_item_id uuid,
  p_tests            jsonb,
  p_testing_lab      text,
  p_sample_sent_date date,
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_line     public.grn_line_items%ROWTYPE;
  v_sending  public.rmt_sendings%ROWTYPE;
  v_receipt  date;
  v_today    date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_lab      text := nullif(btrim(coalesce(p_testing_lab, '')), '');
  v_count    integer;
  v_total    numeric;
  r          public.raw_material_testing_entries%ROWTYPE;
  n          integer := 0;
BEGIN
  SELECT * INTO v_line FROM public.grn_line_items WHERE id = p_grn_line_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The saved receipt connection was not found.';
  END IF;

  -- Retrying a completed action returns the existing sending; nothing new is created.
  SELECT * INTO v_sending FROM public.rmt_sendings WHERE grn_line_item_id = p_grn_line_item_id FOR UPDATE;
  IF FOUND AND v_sending.status = 'Sent' THEN
    RETURN jsonb_build_object('ok', true, 'already_recorded', true, 'sending_id', v_sending.id);
  END IF;

  v_receipt := public.rmt_assert_line_ok(p_grn_line_item_id);

  -- Apply the submitted tests / lab / date exactly like a progress save, then validate the result.
  PERFORM public.rmt_save_sending_draft(p_grn_line_item_id, p_tests, p_testing_lab, p_sample_sent_date, p_user_id, p_user_name);

  SELECT * INTO v_sending FROM public.rmt_sendings WHERE grn_line_item_id = p_grn_line_item_id FOR UPDATE;

  SELECT count(*), coalesce(sum(material_qty), 0) INTO v_count, v_total
    FROM public.raw_material_testing_entries WHERE grn_line_item_id = p_grn_line_item_id;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'Identify at least one rod (Heat Number and Material Qty) before recording sample sending.';
  END IF;

  FOR r IN
    SELECT * FROM public.raw_material_testing_entries WHERE grn_line_item_id = p_grn_line_item_id ORDER BY created_at, id
  LOOP
    n := n + 1;
    IF r.heat_no IS NULL OR btrim(r.heat_no) = '' THEN
      RAISE EXCEPTION 'Rod %: Heat Number is missing.', n;
    END IF;
    IF r.material_qty IS NULL OR r.material_qty <= 0 THEN
      RAISE EXCEPTION 'Rod % (%): Material Qty must be greater than zero.', n, r.heat_no;
    END IF;
    IF r.uom IS NULL OR btrim(r.uom) = '' THEN
      RAISE EXCEPTION 'Rod % (%): UOM is missing on the receipt line.', n, r.heat_no;
    END IF;
    IF r.tests_requested IS NULL THEN
      RAISE EXCEPTION 'Rod % (%): select Tests Requested (UT, Chemical or Both).', n, r.heat_no;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.grn_line_heat_sources h
       WHERE h.testing_entry_id = r.id AND (h.qc_status <> 'Pending' OR h.stock_received_qty > 0)
    ) THEN
      RAISE EXCEPTION 'Rod % (%): a Quality decision or stock receipt is already recorded, so it cannot be sent for testing.', n, r.heat_no;
    END IF;
  END LOOP;

  IF round(v_total, 3) > round(coalesce(v_line.received_qty, 0), 3) THEN
    RAISE EXCEPTION 'Total rod quantity (%) is above the Received Qty (%) of this line.',
      v_total::double precision, coalesce(v_line.received_qty, 0)::double precision;
  END IF;

  IF v_lab IS NULL THEN
    RAISE EXCEPTION 'Enter the Testing Lab.';
  END IF;
  IF p_sample_sent_date IS NULL THEN
    RAISE EXCEPTION 'Select the Sample Sent Date.';
  END IF;
  IF p_sample_sent_date > v_today THEN
    RAISE EXCEPTION 'Sample Sent Date cannot be in the future.';
  END IF;
  IF v_receipt IS NOT NULL AND p_sample_sent_date < v_receipt THEN
    RAISE EXCEPTION 'Sample Sent Date cannot be before the GRN Receipt Date (%).', to_char(v_receipt, 'DD Mon YYYY');
  END IF;

  UPDATE public.raw_material_testing_entries
     SET sending_id = v_sending.id
   WHERE grn_line_item_id = p_grn_line_item_id;

  UPDATE public.rmt_sendings
     SET status = 'Sent', sent_at = now(), sent_by = p_user_id, sent_by_name = p_user_name,
         updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
   WHERE id = v_sending.id;

  RETURN jsonb_build_object('ok', true, 'already_recorded', false, 'sending_id', v_sending.id, 'rods', v_count);
END;
$$;

-- 6. Reports -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rmt_reports (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_line_item_id      uuid NOT NULL,
  sending_id            uuid,
  report_number         text CHECK (report_number IS NULL OR btrim(report_number) <> ''),
  report_date           date,
  report_received_date  date,
  file_id               uuid,
  file_path             text,
  file_name             text,
  file_size             bigint,
  file_type             text,
  created_by            uuid,
  created_by_name       text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_by            uuid,
  updated_by_name       text,
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rmt_reports_line ON public.rmt_reports (grn_line_item_id);

CREATE TABLE IF NOT EXISTS public.rmt_report_heats (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id      uuid NOT NULL REFERENCES public.rmt_reports(id) ON DELETE CASCADE,
  entry_id       uuid NOT NULL REFERENCES public.raw_material_testing_entries(id),
  tests_covered  text CHECK (tests_covered IS NULL OR tests_covered IN ('UT', 'Chemical', 'Both')),
  UNIQUE (report_id, entry_id)
);
CREATE INDEX IF NOT EXISTS idx_rmt_report_heats_entry ON public.rmt_report_heats (entry_id);

ALTER TABLE public.rmt_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rmt_report_heats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_rmt_reports" ON public.rmt_reports;
CREATE POLICY "auth_read_rmt_reports" ON public.rmt_reports FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "auth_read_rmt_report_heats" ON public.rmt_report_heats;
CREATE POLICY "auth_read_rmt_report_heats" ON public.rmt_report_heats FOR SELECT TO authenticated USING (true);

-- 7. Add / edit a report ----------------------------------------------------------
-- p_file: null keeps the saved file (or none); otherwise { "id", "path", "name", "size", "type" } of a file already stored.
CREATE OR REPLACE FUNCTION public.rmt_save_report(
  p_grn_line_item_id uuid,
  p_report_id        uuid,
  p_report_number    text,
  p_report_date      date,
  p_received_date    date,
  p_file             jsonb,
  p_heats            jsonb,   -- [{ "entry_id": uuid, "tests_covered": "UT" | "Chemical" | "Both" | "" }]
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sending   public.rmt_sendings%ROWTYPE;
  v_report    public.rmt_reports%ROWTYPE;
  v_today     date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_number    text := nullif(btrim(coalesce(p_report_number, '')), '');
  h           jsonb;
  v_entry     uuid;
  v_cov       text;
  v_seen      uuid[] := '{}';
  v_old_path  text;
  v_heat_no   text;
  v_new_id    uuid;
BEGIN
  PERFORM 1 FROM public.grn_line_items WHERE id = p_grn_line_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The saved receipt connection was not found.';
  END IF;
  PERFORM public.rmt_assert_line_ok(p_grn_line_item_id);

  SELECT * INTO v_sending FROM public.rmt_sendings WHERE grn_line_item_id = p_grn_line_item_id;
  IF NOT FOUND OR v_sending.status <> 'Sent' THEN
    RAISE EXCEPTION 'Record Sample Sending before adding laboratory reports.';
  END IF;

  IF v_number IS NOT NULL AND length(v_number) > 100 THEN
    RAISE EXCEPTION 'Report Number can be at most 100 characters.';
  END IF;
  IF p_report_date IS NOT NULL THEN
    IF p_report_date > v_today THEN
      RAISE EXCEPTION 'Report Date cannot be in the future.';
    END IF;
    IF v_sending.sample_sent_date IS NOT NULL AND p_report_date < v_sending.sample_sent_date THEN
      RAISE EXCEPTION 'Report Date cannot be before the Sample Sent Date (%).', to_char(v_sending.sample_sent_date, 'DD Mon YYYY');
    END IF;
  END IF;
  IF p_received_date IS NOT NULL THEN
    IF p_report_date IS NULL THEN
      RAISE EXCEPTION 'Enter the Report Date before the Report Received Date.';
    END IF;
    IF p_received_date > v_today THEN
      RAISE EXCEPTION 'Report Received Date cannot be in the future.';
    END IF;
    IF p_received_date < p_report_date THEN
      RAISE EXCEPTION 'Report Received Date cannot be before the Report Date.';
    END IF;
  END IF;

  IF p_heats IS NULL OR jsonb_typeof(p_heats) <> 'array' OR jsonb_array_length(p_heats) = 0 THEN
    RAISE EXCEPTION 'Select at least one Heat Number covered by this report.';
  END IF;

  -- Validate the explicitly selected heats. A heat with a final Quality decision cannot take part in ordinary editing.
  FOR h IN SELECT * FROM jsonb_array_elements(p_heats) LOOP
    v_entry := nullif(btrim(coalesce(h->>'entry_id', '')), '')::uuid;
    v_cov   := nullif(btrim(coalesce(h->>'tests_covered', '')), '');
    IF v_entry IS NULL THEN
      RAISE EXCEPTION 'A selected Heat Number is missing. Reload and try again.';
    END IF;
    IF v_entry = ANY (v_seen) THEN
      RAISE EXCEPTION 'The same Heat Number is selected twice.';
    END IF;
    v_seen := v_seen || v_entry;
    IF v_cov IS NOT NULL AND v_cov NOT IN ('UT', 'Chemical', 'Both') THEN
      RAISE EXCEPTION 'Tests Covered must be UT, Chemical or Both.';
    END IF;
    SELECT heat_no INTO v_heat_no FROM public.raw_material_testing_entries
     WHERE id = v_entry AND grn_line_item_id = p_grn_line_item_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A selected Heat Number does not belong to this receipt line.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.grn_line_heat_sources s WHERE s.testing_entry_id = v_entry AND s.qc_status <> 'Pending'
    ) THEN
      RAISE EXCEPTION 'Heat % already has a final Quality decision, so reports can no longer be added or changed. Use the Correct Entry process.', v_heat_no;
    END IF;
  END LOOP;

  IF p_report_id IS NULL THEN
    INSERT INTO public.rmt_reports
      (grn_line_item_id, sending_id, report_number, report_date, report_received_date,
       created_by, created_by_name, updated_by, updated_by_name)
    VALUES
      (p_grn_line_item_id, v_sending.id, v_number, p_report_date, p_received_date,
       p_user_id, p_user_name, p_user_id, p_user_name)
    RETURNING id INTO v_new_id;
    v_report.id := v_new_id;
  ELSE
    SELECT * INTO v_report FROM public.rmt_reports
     WHERE id = p_report_id AND grn_line_item_id = p_grn_line_item_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The saved report was not found on this receipt line.';
    END IF;
    -- An existing report linked to a heat that is already decided is locked as a whole (it may be a shared file).
    SELECT e.heat_no INTO v_heat_no
      FROM public.rmt_report_heats rh
      JOIN public.raw_material_testing_entries e ON e.id = rh.entry_id
      JOIN public.grn_line_heat_sources s ON s.testing_entry_id = rh.entry_id AND s.qc_status <> 'Pending'
     WHERE rh.report_id = p_report_id
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'This report is linked to Heat % which already has a final Quality decision, so it can no longer be edited. Use the Correct Entry process.', v_heat_no;
    END IF;
    v_old_path := v_report.file_path;
    UPDATE public.rmt_reports
       SET report_number = v_number, report_date = p_report_date, report_received_date = p_received_date,
           updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
     WHERE id = p_report_id;
  END IF;

  IF p_file IS NOT NULL THEN
    UPDATE public.rmt_reports
       SET file_id   = nullif(p_file->>'id', '')::uuid,
           file_path = nullif(p_file->>'path', ''),
           file_name = nullif(p_file->>'name', ''),
           file_size = nullif(p_file->>'size', '')::bigint,
           file_type = nullif(p_file->>'type', '')
     WHERE id = v_report.id;
  END IF;

  DELETE FROM public.rmt_report_heats WHERE report_id = v_report.id;
  FOR h IN SELECT * FROM jsonb_array_elements(p_heats) LOOP
    INSERT INTO public.rmt_report_heats (report_id, entry_id, tests_covered)
    VALUES (v_report.id, (h->>'entry_id')::uuid, nullif(btrim(coalesce(h->>'tests_covered', '')), ''));
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'report_id', v_report.id,
    'replaced_path', CASE WHEN p_file IS NOT NULL AND v_old_path IS DISTINCT FROM (p_file->>'path') THEN v_old_path ELSE NULL END
  );
END;
$$;

-- 8. Per-heat report completeness (single source of truth) ----------------------------
-- A report counts only when it has a file, a Report Number, a Report Date and a Tests Covered value for that heat.
-- Coverage is per heat: another heat's report never fills a gap unless it is explicitly linked to this heat.
CREATE OR REPLACE FUNCTION public.rmt_heat_report_status(p_grn_line_item_id uuid)
RETURNS TABLE (entry_id uuid, tests_requested text, ut_covered boolean, chemical_covered boolean, complete boolean)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT e.id,
         e.tests_requested,
         c.ut,
         c.chem,
         (e.tests_requested IS NOT NULL
           AND (e.tests_requested = 'Chemical' OR c.ut)
           AND (e.tests_requested = 'UT' OR c.chem)) AS complete
    FROM public.raw_material_testing_entries e
    CROSS JOIN LATERAL (
      SELECT coalesce(bool_or(rh.tests_covered IN ('UT', 'Both')), false)       AS ut,
             coalesce(bool_or(rh.tests_covered IN ('Chemical', 'Both')), false) AS chem
        FROM public.rmt_report_heats rh
        JOIN public.rmt_reports r ON r.id = rh.report_id
       WHERE rh.entry_id = e.id
         AND r.file_path IS NOT NULL
         AND r.report_number IS NOT NULL
         AND r.report_date IS NOT NULL
         AND rh.tests_covered IS NOT NULL
    ) c
   WHERE e.grn_line_item_id = p_grn_line_item_id;
$$;

-- 9. Private bucket for laboratory report files (20 MB per file) -------------------------
-- Files are stored as <grn_line_item_id>/<file_id>.<ext> and opened only through the authenticated
-- /api/qc/raw-material-testing/[lineId]/reports route (service role + short-lived signed URLs).
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('rmt-reports', 'rmt-reports', false, 20971520)
ON CONFLICT (id) DO UPDATE
  SET file_size_limit = EXCLUDED.file_size_limit,
      public = false;

REVOKE ALL ON FUNCTION public.rmt_save_sending_draft(uuid, jsonb, text, date, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rmt_record_sending(uuid, jsonb, text, date, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rmt_save_report(uuid, uuid, text, date, date, jsonb, jsonb, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rmt_save_sending_draft(uuid, jsonb, text, date, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_record_sending(uuid, jsonb, text, date, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_save_report(uuid, uuid, text, date, date, jsonb, jsonb, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_heat_report_status(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_assert_line_ok(uuid) TO service_role;
