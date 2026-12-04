-- ============================================================
-- Vithram Operating System - Edit recorded payments + change history
-- Run this manually in your Supabase SQL editor AFTER 150_invoice_oc_payments.sql.
--
-- Additive, with ONE deliberate relaxation: the "amount > 0" check on
-- invoice_payments and invoice_payment_records becomes "amount >= 0", so a
-- wholly mistaken payment can be corrected to zero WITHOUT deleting it.
-- New payments are still refused at zero by record_invoice_payment() and by the API.
--
--   * revision / updated_at / updated_by - new columns on both payment tables.
--       revision is bumped on every correction and is what stops a stale or
--       repeated submit from overwriting a newer change.
--   * invoice_payment_changes - append-only change history (previous values,
--       new values, allocation changes, user, date/time, reason). Rows cannot be
--       updated or deleted.
--   * edit_invoice_payment(...) - corrects ONE payment and its COMPLETE
--       allocation list in a single transaction. It locks the OC's Invoices,
--       re-validates every balance against the OTHER payments only, and never
--       touches an Invoice, a saved Invoice version/PDF or OC quantities.
-- ============================================================

-- 1) Allow a payment to be corrected to zero (record is retained).
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT con.conname, rel.relname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = rel.relnamespace
     WHERE n.nspname = 'public'
       AND rel.relname IN ('invoice_payments', 'invoice_payment_records')
       AND con.contype = 'c'
       AND pg_get_constraintdef(con.oid) ILIKE '%amount%'
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', c.relname, c.conname);
  END LOOP;
END $$;

ALTER TABLE public.invoice_payments
  ADD CONSTRAINT invoice_payments_amount_nonneg CHECK (amount >= 0);
ALTER TABLE public.invoice_payment_records
  ADD CONSTRAINT invoice_payment_records_amount_nonneg CHECK (amount >= 0);

-- 2) Revision tracking.
ALTER TABLE public.invoice_payment_records
  ADD COLUMN IF NOT EXISTS revision   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id);

ALTER TABLE public.invoice_payments
  ADD COLUMN IF NOT EXISTS revision   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id);

-- 3) Change history (append-only).
CREATE TABLE IF NOT EXISTS public.invoice_payment_changes (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  -- Exactly one of these identifies the corrected payment.
  payment_record_id  UUID REFERENCES public.invoice_payment_records(id) ON DELETE RESTRICT,
  legacy_payment_id  UUID REFERENCES public.invoice_payments(id) ON DELETE RESTRICT,
  revision           INTEGER NOT NULL,
  reason             TEXT NOT NULL,
  previous_values    JSONB NOT NULL,
  new_values         JSONB NOT NULL,
  changed_by         UUID REFERENCES auth.users(id),
  changed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Idempotency key so a repeated submit never records the same correction twice.
  request_key        TEXT,
  CONSTRAINT invoice_payment_changes_target CHECK (payment_record_id IS NOT NULL OR legacy_payment_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS invoice_payment_changes_request_key_uidx
  ON public.invoice_payment_changes (request_key)
  WHERE request_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS invoice_payment_changes_record_idx
  ON public.invoice_payment_changes (payment_record_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS invoice_payment_changes_legacy_idx
  ON public.invoice_payment_changes (legacy_payment_id, changed_at DESC);

ALTER TABLE public.invoice_payment_changes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.invoice_payment_changes_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payment change history cannot be edited or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS invoice_payment_changes_no_update ON public.invoice_payment_changes;
CREATE TRIGGER invoice_payment_changes_no_update
  BEFORE UPDATE OR DELETE ON public.invoice_payment_changes
  FOR EACH ROW EXECUTE FUNCTION public.invoice_payment_changes_immutable();

-- 4) Correct one payment and its complete allocation list atomically.
-- p_payment_id is the invoice_payment_records id (shared payments) or, for a payment
-- saved before scripts/150, the invoice_payments row id.
-- Returns { ok: true, payment_id, revision, duplicate? } or { ok: false, code, message }.
CREATE OR REPLACE FUNCTION public.edit_invoice_payment(
  p_invoice_id        UUID,
  p_payment_id        UUID,
  p_amount            NUMERIC,
  p_received_date     DATE,
  p_mode              TEXT,
  p_reference         TEXT,
  p_notes             TEXT,
  p_reason            TEXT,
  p_expected_revision INTEGER,
  p_request_key       TEXT,
  p_edited_by         UUID,
  p_allocations       JSONB
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_order_id       UUID;
  v_existing       UUID;
  v_amount         NUMERIC := ROUND(COALESCE(p_amount, 0), 2);
  v_reason         TEXT := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
  v_mode           TEXT := NULLIF(BTRIM(COALESCE(p_mode, '')), '');
  v_reference      TEXT := NULLIF(BTRIM(COALESCE(p_reference, '')), '');
  v_notes          TEXT := NULLIF(BTRIM(COALESCE(p_notes, '')), '');
  v_is_record      BOOLEAN := FALSE;
  v_rev            INTEGER;
  v_old_amount     NUMERIC;
  v_old_date       DATE;
  v_old_mode       TEXT;
  v_old_reference  TEXT;
  v_old_notes      TEXT;
  v_legacy_invoice UUID;
  v_prev_alloc     JSONB;
  v_new_alloc      JSONB;
  v_final          JSONB := '{}'::JSONB;
  v_seen           UUID[] := '{}';
  v_alloc_sum      NUMERIC := 0;
  v_alloc          JSONB;
  v_inv            UUID;
  v_amt            NUMERIC;
  v_cap            NUMERIC;
  v_found          BOOLEAN;
  v_number         TEXT;
  r                RECORD;
BEGIN
  IF p_request_key IS NOT NULL THEN
    SELECT id INTO v_existing FROM public.invoice_payment_changes WHERE request_key = p_request_key;
    IF FOUND THEN
      RETURN jsonb_build_object('ok', true, 'duplicate', true, 'payment_id', p_payment_id);
    END IF;
  END IF;

  SELECT order_id INTO v_order_id FROM public.invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Invoice not found.');
  END IF;

  -- Serialise every payment change for this OC.
  PERFORM 1 FROM public.invoices WHERE order_id = v_order_id ORDER BY id FOR UPDATE;

  IF p_request_key IS NOT NULL THEN
    SELECT id INTO v_existing FROM public.invoice_payment_changes WHERE request_key = p_request_key;
    IF FOUND THEN
      RETURN jsonb_build_object('ok', true, 'duplicate', true, 'payment_id', p_payment_id);
    END IF;
  END IF;

  IF v_reason IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required', 'message', 'Enter a Reason for Change before saving.');
  END IF;

  -- Find the payment: a shared payment record first, then a single-Invoice payment from before shared payments.
  SELECT amount, received_date, mode, reference, notes, revision
    INTO v_old_amount, v_old_date, v_old_mode, v_old_reference, v_old_notes, v_rev
    FROM public.invoice_payment_records
   WHERE id = p_payment_id AND order_id = v_order_id
   FOR UPDATE;
  IF FOUND THEN
    v_is_record := TRUE;
  ELSE
    SELECT invoice_id, amount, payment_date, mode, reference, notes, revision
      INTO v_legacy_invoice, v_old_amount, v_old_date, v_old_mode, v_old_reference, v_old_notes, v_rev
      FROM public.invoice_payments
     WHERE id = p_payment_id
       AND payment_record_id IS NULL
       AND invoice_id IN (SELECT id FROM public.invoices WHERE order_id = v_order_id)
     FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Payment not found for this OC.');
    END IF;
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision <> v_rev THEN
    RETURN jsonb_build_object('ok', false, 'code', 'stale',
      'message', 'This payment was changed after you opened it. Reload it and review the latest values before saving.');
  END IF;

  IF v_amount < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_amount', 'message', 'Payment Amount cannot be negative.');
  END IF;
  IF p_received_date IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_date', 'message', 'Payment Received Date is required.');
  END IF;

  -- Allocations before the change (kept for the history).
  IF v_is_record THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('invoiceId', p.invoice_id, 'invoiceNumber', i.invoice_number, 'amount', p.amount)
                              ORDER BY i.invoice_number), '[]'::JSONB)
      INTO v_prev_alloc
      FROM public.invoice_payments p
      JOIN public.invoices i ON i.id = p.invoice_id
     WHERE p.payment_record_id = p_payment_id;
  ELSE
    SELECT jsonb_build_array(jsonb_build_object('invoiceId', v_legacy_invoice, 'invoiceNumber', i.invoice_number, 'amount', v_old_amount))
      INTO v_prev_alloc
      FROM public.invoices i WHERE i.id = v_legacy_invoice;
  END IF;

  -- A payment corrected to zero sets every allocation to zero; otherwise validate the replacement list.
  IF v_amount > 0 THEN
    IF p_allocations IS NULL OR jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'invalid_allocation', 'message', 'Allocate the payment to at least one Invoice.');
    END IF;

    FOR v_alloc IN SELECT * FROM jsonb_array_elements(p_allocations)
    LOOP
      v_inv := (v_alloc ->> 'invoiceId')::UUID;
      v_amt := ROUND(COALESCE((v_alloc ->> 'amount')::NUMERIC, 0), 2);

      IF v_amt < 0 THEN
        RETURN jsonb_build_object('ok', false, 'code', 'invalid_allocation', 'message', 'An allocation cannot be negative.');
      END IF;
      IF v_inv = ANY (v_seen) THEN
        RETURN jsonb_build_object('ok', false, 'code', 'invalid_allocation', 'message', 'An Invoice appears more than once in the allocation.');
      END IF;
      v_seen := v_seen || v_inv;

      IF v_amt > 0 AND NOT v_is_record AND v_inv <> v_legacy_invoice THEN
        RETURN jsonb_build_object('ok', false, 'code', 'invalid_allocation',
          'message', 'This payment was recorded against one Invoice and can only be applied to that Invoice.');
      END IF;

      -- Available balance counts every OTHER payment, never this payment's old allocation.
      SELECT TRUE,
             i.invoice_number,
             ROUND(
               COALESCE(i.grand_total, 0)
               - COALESCE(NULLIF(i.amounts ->> 'advanceApplied', '')::NUMERIC, 0)
               - COALESCE((
                   SELECT SUM(p.amount) FROM public.invoice_payments p
                    WHERE p.invoice_id = i.id
                      AND (CASE WHEN v_is_record THEN p.payment_record_id IS DISTINCT FROM p_payment_id
                                ELSE p.id <> p_payment_id END)
                 ), 0)
             , 2)
        INTO v_found, v_number, v_cap
        FROM public.invoices i
       WHERE i.id = v_inv AND i.order_id = v_order_id AND i.status = 'issued';

      IF v_found IS NOT TRUE THEN
        RETURN jsonb_build_object('ok', false, 'code', 'invalid_allocation',
          'message', 'An allocation refers to an Invoice that is not a created Invoice of this OC.');
      END IF;
      IF v_amt > GREATEST(v_cap, 0) THEN
        RETURN jsonb_build_object('ok', false, 'code', 'balance_changed',
          'message', 'Invoice ' || COALESCE(v_number, '') || ' can take at most '
            || to_char(GREATEST(v_cap, 0), 'FM999999999990.00')
            || ' from this payment. Review the allocation and save again.');
      END IF;

      v_alloc_sum := v_alloc_sum + v_amt;
      IF v_amt > 0 THEN
        v_final := v_final || jsonb_build_object(v_inv::TEXT, v_amt);
      END IF;
      v_found := NULL;
    END LOOP;

    IF v_alloc_sum <> v_amount THEN
      RETURN jsonb_build_object('ok', false, 'code', 'allocation_total',
        'message', 'The allocated total (' || to_char(v_alloc_sum, 'FM999999999990.00')
          || ') must equal the Payment Amount (' || to_char(v_amount, 'FM999999999990.00') || ').');
    END IF;
  END IF;

  -- Apply: same payment identity, same rows; nothing is deleted.
  IF v_is_record THEN
    UPDATE public.invoice_payment_records
       SET amount = v_amount, received_date = p_received_date, mode = v_mode, reference = v_reference, notes = v_notes,
           revision = revision + 1, updated_at = NOW(), updated_by = p_edited_by
     WHERE id = p_payment_id;

    FOR r IN SELECT id, invoice_id FROM public.invoice_payments WHERE payment_record_id = p_payment_id
    LOOP
      UPDATE public.invoice_payments
         SET amount = COALESCE((v_final ->> r.invoice_id::TEXT)::NUMERIC, 0),
             payment_date = p_received_date, mode = v_mode, reference = v_reference, notes = v_notes,
             revision = revision + 1, updated_at = NOW(), updated_by = p_edited_by
       WHERE id = r.id;
    END LOOP;

    INSERT INTO public.invoice_payments (invoice_id, amount, payment_date, mode, reference, notes, payment_record_id, created_by)
    SELECT k::UUID, (v_final ->> k)::NUMERIC, p_received_date, v_mode, v_reference, v_notes, p_payment_id, p_edited_by
      FROM jsonb_object_keys(v_final) AS k
     WHERE NOT EXISTS (
       SELECT 1 FROM public.invoice_payments p
        WHERE p.payment_record_id = p_payment_id AND p.invoice_id = k::UUID
     );

    SELECT COALESCE(jsonb_agg(jsonb_build_object('invoiceId', p.invoice_id, 'invoiceNumber', i.invoice_number, 'amount', p.amount)
                              ORDER BY i.invoice_number), '[]'::JSONB)
      INTO v_new_alloc
      FROM public.invoice_payments p
      JOIN public.invoices i ON i.id = p.invoice_id
     WHERE p.payment_record_id = p_payment_id;
  ELSE
    UPDATE public.invoice_payments
       SET amount = v_amount, payment_date = p_received_date, mode = v_mode, reference = v_reference, notes = v_notes,
           revision = revision + 1, updated_at = NOW(), updated_by = p_edited_by
     WHERE id = p_payment_id;

    SELECT jsonb_build_array(jsonb_build_object('invoiceId', v_legacy_invoice, 'invoiceNumber', i.invoice_number, 'amount', v_amount))
      INTO v_new_alloc
      FROM public.invoices i WHERE i.id = v_legacy_invoice;
  END IF;

  INSERT INTO public.invoice_payment_changes
    (order_id, payment_record_id, legacy_payment_id, revision, reason, previous_values, new_values, changed_by, request_key)
  VALUES (
    v_order_id,
    CASE WHEN v_is_record THEN p_payment_id ELSE NULL END,
    CASE WHEN v_is_record THEN NULL ELSE p_payment_id END,
    v_rev + 1,
    v_reason,
    jsonb_build_object('amount', v_old_amount, 'receivedDate', v_old_date, 'mode', v_old_mode,
                       'reference', v_old_reference, 'notes', v_old_notes, 'allocations', v_prev_alloc),
    jsonb_build_object('amount', v_amount, 'receivedDate', p_received_date, 'mode', v_mode,
                       'reference', v_reference, 'notes', v_notes, 'allocations', v_new_alloc),
    p_edited_by,
    p_request_key
  );

  RETURN jsonb_build_object('ok', true, 'payment_id', p_payment_id, 'revision', v_rev + 1);
END;
$$;

REVOKE ALL ON FUNCTION public.edit_invoice_payment(UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.edit_invoice_payment(UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID, JSONB) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.edit_invoice_payment(UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID, JSONB) TO service_role;
