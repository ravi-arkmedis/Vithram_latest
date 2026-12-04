-- 228: GRN Invoice Number duplicates + authoritative IST QC rejection date.
-- Run AFTER scripts 194 and 227 in the LOCAL/TEST Supabase only. Do not run in production before UAT.
-- Applies to PO, original JO, and /RW rework GRNs, regardless of partial deliveries.
-- All changes wrapped in one transaction. No GRN, receipt balances, stock or historical sent dates are altered.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.grn') IS NULL OR to_regclass('public.grn_qc_audit') IS NULL
    OR to_regclass('public.jo_debit_note_followups') IS NULL THEN
    RAISE EXCEPTION '228 prerequisites missing: GRN, QC audit or Debit Note follow-ups.';
  END IF;
  IF to_regprocedure('public.jo_debit_followup_mark_sent(uuid,date,uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'Apply 194 Debit Note actions before 228.';
  END IF;
END;
$preflight$;

-- Normalized invoice + vendor indexes support lookups; unique enforcement is in a
-- trigger because historical duplicates may exist and vendor identity can be code OR name.
CREATE INDEX IF NOT EXISTS idx_grn_invoice_check_228
ON public.grn (lower(btrim(invoice_number)))
WHERE status <> 'Draft' AND invoice_number IS NOT NULL;

CREATE OR REPLACE FUNCTION public.grn_invoice_duplicate_guard_228() RETURNS trigger
LANGUAGE plpgsql AS $body$
DECLARE
  v_invoice text;
  v_code text;
  v_name text;
  v_conflict text;
BEGIN
  IF NEW.status = 'Draft' OR NEW.status = 'Cancelled' THEN
    RETURN NEW;
  END IF;
  v_invoice := lower(btrim(coalesce(NEW.invoice_number,'')));
  IF v_invoice = '' THEN RETURN NEW; END IF;
  v_code := lower(btrim(coalesce(NEW.supplier_code,'')));
  v_name := lower(regexp_replace(btrim(coalesce(NEW.supplier_name,'')), '[[:space:]]+', ' ', 'g'));
  IF v_code = '' AND v_name = '' THEN
    RAISE EXCEPTION 'Invoice Number validation requires a saved Supplier / Vendor identity.';
  END IF;

  -- On an amendment of unrelated fields or one that keeps the original invoice
  -- and vendor unchanged, do not reject historical duplicates or self-matches.
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status NOT IN ('Draft', 'Cancelled')
      AND lower(btrim(coalesce(OLD.invoice_number,''))) = v_invoice
      AND lower(btrim(coalesce(OLD.supplier_code,''))) = v_code
      AND lower(regexp_replace(btrim(coalesce(OLD.supplier_name,'')), '[[:space:]]+', ' ', 'g')) = v_name THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Serialise competing saves even when they target different PO/JO rows.
  -- Lock by invoice alone (superset of supplier+invoice) prevents concurrent duplicates.
  PERFORM pg_advisory_xact_lock(hashtextextended('grn-invoice-228:' || v_invoice, 0));
  SELECT coalesce(nullif(g.grn_number,''), g.id::text)
    INTO v_conflict
    FROM public.grn g
   WHERE g.id IS DISTINCT FROM NEW.id
     AND g.status <> 'Draft'
     AND g.status <> 'Cancelled'
     AND lower(btrim(coalesce(g.invoice_number,''))) = v_invoice
     AND (
       (v_code <> '' AND lower(btrim(coalesce(g.supplier_code,''))) = v_code)
       OR (v_name <> '' AND lower(regexp_replace(btrim(coalesce(g.supplier_name,'')), '[[:space:]]+', ' ', 'g')) = v_name)
     )
   ORDER BY g.created_at ASC, g.id
   LIMIT 1;
  IF v_conflict IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate Invoice Number: "%" already belongs to GRN % for the same Supplier / Vendor. Nothing was saved.', NEW.invoice_number, v_conflict
      USING ERRCODE = '23505', COLUMN = 'invoice_number', CONSTRAINT = 'grn_supplier_invoice_duplicate_228';
  END IF;
  RETURN NEW;
END;
$body$;

DROP TRIGGER IF EXISTS trg_grn_invoice_duplicate_228 ON public.grn;
CREATE TRIGGER trg_grn_invoice_duplicate_228
BEFORE INSERT OR UPDATE OF status, invoice_number, supplier_code, supplier_name
ON public.grn FOR EACH ROW EXECUTE FUNCTION public.grn_invoice_duplicate_guard_228();

-- Event time of the FIRST saved QC result that recorded non-reusable rejection
-- for this exact GRN line. GRN Date / Invoice Date / JO Date / server-local date
-- are NEVER used as substitutes. A QC correction without new rejection preserves
-- the original saved rejection event's date.
CREATE OR REPLACE FUNCTION public.jo_debit_qc_rejection_ist_date_228(p_grn_line_id uuid)
RETURNS date LANGUAGE sql STABLE AS $body$
  SELECT (a.saved_at AT TIME ZONE 'Asia/Kolkata')::date
    FROM public.grn_qc_audit a
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(a.changes) = 'array' THEN a.changes ELSE '[]'::jsonb END
    ) change
   WHERE change->>'line_id' = p_grn_line_id::text
     AND (CASE WHEN jsonb_typeof(change->'non_reusable_qty') = 'number'
               THEN (change->>'non_reusable_qty')::numeric ELSE 0 END) > 0
   ORDER BY a.saved_at ASC, a.id
   LIMIT 1;
$body$;

-- Correct previously derived display dates WHERE the saved QC event exists.
-- Entries without auditable rejection timestamps show NULL rather than a false date.
UPDATE public.jo_debit_note_followups f
   SET qc_rejection_date = public.jo_debit_qc_rejection_ist_date_228(f.grn_line_id)
 WHERE qc_rejection_date IS DISTINCT FROM public.jo_debit_qc_rejection_ist_date_228(f.grn_line_id);

-- Guarantee every subsequent QC-sync update and Mark Sent uses this same source.
CREATE OR REPLACE FUNCTION public.jo_debit_qc_date_guard_228() RETURNS trigger
LANGUAGE plpgsql AS $body$
DECLARE
  v_date date;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  v_date := public.jo_debit_qc_rejection_ist_date_228(NEW.grn_line_id);
  NEW.qc_rejection_date := v_date;
  -- Enforce only when marking sent or correcting Sent Date. Do not prevent
  -- unrelated edits to historically Sent entries whose legacy dates were inconsistent.
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Debit Note Sent' AND NEW.sent_date IS NULL THEN
      RETURN NEW;
    END IF;
  ELSE
    IF NOT ((NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'Debit Note Sent')
            OR NEW.sent_date IS DISTINCT FROM OLD.sent_date) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.status = 'Debit Note Sent' OR NEW.sent_date IS NOT NULL THEN
    IF v_date IS NULL THEN
      RAISE EXCEPTION 'Saved QC Rejection Date is unavailable. Verify the QC audit before marking the debit note sent.';
    END IF;
    IF NEW.sent_date IS NULL OR NEW.sent_date < v_date OR NEW.sent_date > v_today THEN
      RAISE EXCEPTION 'Sent Date must be from QC Rejection Date (%) through today (%) in IST, inclusive.',
        to_char(v_date,'DD Mon YYYY'), to_char(v_today,'DD Mon YYYY');
    END IF;
  END IF;
  RETURN NEW;
END;
$body$;

DROP TRIGGER IF EXISTS trg_jo_debit_qc_date_guard_228 ON public.jo_debit_note_followups;
CREATE TRIGGER trg_jo_debit_qc_date_guard_228
BEFORE INSERT OR UPDATE ON public.jo_debit_note_followups
FOR EACH ROW EXECUTE FUNCTION public.jo_debit_qc_date_guard_228();

COMMIT;

-- READ-ONLY CHECK: investigate any historical conflicting invoices (migration does not delete/change them).
SELECT a.grn_number AS first_grn, b.grn_number AS second_grn,
       a.supplier_name AS supplier_a, b.supplier_name AS supplier_b, a.invoice_number
  FROM public.grn a JOIN public.grn b ON a.id < b.id
 WHERE a.status NOT IN ('Draft','Cancelled') AND b.status NOT IN ('Draft','Cancelled')
   AND lower(btrim(coalesce(a.invoice_number,''))) = lower(btrim(coalesce(b.invoice_number,'')))
   AND nullif(btrim(coalesce(a.invoice_number,'')),'') IS NOT NULL
   AND ((nullif(btrim(coalesce(a.supplier_code,'')),'') IS NOT NULL AND lower(btrim(a.supplier_code))=lower(btrim(b.supplier_code)))
      OR (nullif(btrim(coalesce(a.supplier_name,'')),'') IS NOT NULL AND lower(btrim(a.supplier_name))=lower(btrim(b.supplier_name))))
 LIMIT 100;
