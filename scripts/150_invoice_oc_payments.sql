-- ============================================================
-- Vithram Operating System - Invoice payments recorded once per OC
-- Run this manually in your Supabase SQL editor AFTER 149_invoice_amendments_payments.sql.
--
-- Purely additive. It does not drop, rename or change any existing table,
-- column or row.
--
--   * invoice_payment_records - ONE row per customer payment (the full amount
--       actually received, with its Payment Received Date). Linked to its OC.
--   * invoice_payments.payment_record_id - NEW nullable column. Each existing
--       invoice_payments row becomes "the part of a payment applied to one
--       Invoice" when this is set. Older rows (NULL) stay exactly as they are
--       and keep counting as single-Invoice payments.
--   * record_invoice_payment(...) - saves a payment and its allocations in
--       ONE database transaction. It locks the OC's Invoices, re-checks every
--       balance, and refuses duplicate submissions and overpayment.
--
-- Advance Paid, Amount Payable, Gross Weight, Payment Date and Pump Serial
-- Numbers are stored inside the existing JSONB columns of public.invoices
-- (amounts, invoice_details, lines), so they need no schema change.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.invoice_payment_records (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  amount         NUMERIC(16, 2) NOT NULL CHECK (amount > 0),
  -- The actual date the customer's payment was received.
  received_date  DATE NOT NULL,
  mode           TEXT,
  reference      TEXT,
  notes          TEXT,
  -- Idempotency key so a repeated submit never records the same payment twice.
  request_key    TEXT,
  created_by     UUID REFERENCES auth.users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS invoice_payment_records_request_key_uidx
  ON public.invoice_payment_records (request_key)
  WHERE request_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS invoice_payment_records_order_id_idx
  ON public.invoice_payment_records (order_id);

ALTER TABLE public.invoice_payments
  ADD COLUMN IF NOT EXISTS payment_record_id UUID REFERENCES public.invoice_payment_records(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS invoice_payments_payment_record_id_idx
  ON public.invoice_payments (payment_record_id);

-- Same access model as invoices: the app reads and writes through the
-- server-side service role, so RLS is enabled with no public policy.
ALTER TABLE public.invoice_payment_records ENABLE ROW LEVEL SECURITY;

-- Saves one payment and its allocations atomically.
-- Returns { ok: true, payment_id, duplicate? } or { ok: false, code, message }.
CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_invoice_id    UUID,
  p_amount        NUMERIC,
  p_received_date DATE,
  p_mode          TEXT,
  p_reference     TEXT,
  p_notes         TEXT,
  p_request_key   TEXT,
  p_created_by    UUID,
  p_allocations   JSONB
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_order_id          UUID;
  v_status            TEXT;
  v_existing          UUID;
  v_amount            NUMERIC := ROUND(COALESCE(p_amount, 0), 2);
  v_total_outstanding NUMERIC := 0;
  v_alloc_sum         NUMERIC := 0;
  v_payment_id        UUID;
  v_seen              UUID[] := '{}';
  v_alloc             JSONB;
  v_inv               UUID;
  v_amt               NUMERIC;
  v_out               NUMERIC;
  v_found             BOOLEAN;
  r                   RECORD;
BEGIN
  IF p_request_key IS NOT NULL THEN
    SELECT id INTO v_existing FROM public.invoice_payment_records WHERE request_key = p_request_key;
    IF FOUND THEN
      RETURN jsonb_build_object('ok', true, 'duplicate', true, 'payment_id', v_existing);
    END IF;
  END IF;

  SELECT order_id, status INTO v_order_id, v_status FROM public.invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Invoice not found.');
  END IF;
  IF v_status <> 'issued' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_issued', 'message', 'Payments can only be recorded against created Invoices.');
  END IF;

  -- Serialise every payment for this OC so competing saves cannot overpay.
  PERFORM 1 FROM public.invoices WHERE order_id = v_order_id ORDER BY id FOR UPDATE;

  -- A competing request with the same key may have finished while we waited.
  IF p_request_key IS NOT NULL THEN
    SELECT id INTO v_existing FROM public.invoice_payment_records WHERE request_key = p_request_key;
    IF FOUND THEN
      RETURN jsonb_build_object('ok', true, 'duplicate', true, 'payment_id', v_existing);
    END IF;
  END IF;

  IF v_amount <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_amount', 'message', 'Enter a Payment Amount greater than zero.');
  END IF;
  IF p_received_date IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_date', 'message', 'Payment Received Date is required.');
  END IF;
  IF p_allocations IS NULL OR jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_allocation', 'message', 'Allocate the payment to at least one Invoice.');
  END IF;

  -- Combined outstanding balance of the created Invoices of this OC.
  FOR r IN
    SELECT ROUND(
             COALESCE(i.grand_total, 0)
             - COALESCE(NULLIF(i.amounts ->> 'advanceApplied', '')::NUMERIC, 0)
             - COALESCE((SELECT SUM(p.amount) FROM public.invoice_payments p WHERE p.invoice_id = i.id), 0)
           , 2) AS outstanding
    FROM public.invoices i
    WHERE i.order_id = v_order_id AND i.status = 'issued'
  LOOP
    IF r.outstanding > 0 THEN
      v_total_outstanding := v_total_outstanding + r.outstanding;
    END IF;
  END LOOP;

  IF v_amount > v_total_outstanding THEN
    RETURN jsonb_build_object(
      'ok', false, 'code', 'exceeds_outstanding',
      'message', 'Payment Amount ' || to_char(v_amount, 'FM999999999990.00')
        || ' is more than the combined outstanding balance of this OC''s Invoices ('
        || to_char(v_total_outstanding, 'FM999999999990.00')
        || '). Unused credits, refunds and payments for goods not yet invoiced are not recorded here.'
    );
  END IF;

  -- Validate every allocation against the CURRENT balances.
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

    SELECT TRUE,
           ROUND(
             COALESCE(i.grand_total, 0)
             - COALESCE(NULLIF(i.amounts ->> 'advanceApplied', '')::NUMERIC, 0)
             - COALESCE((SELECT SUM(p.amount) FROM public.invoice_payments p WHERE p.invoice_id = i.id), 0)
           , 2)
      INTO v_found, v_out
      FROM public.invoices i
     WHERE i.id = v_inv AND i.order_id = v_order_id AND i.status = 'issued';

    IF v_found IS NOT TRUE THEN
      RETURN jsonb_build_object('ok', false, 'code', 'invalid_allocation', 'message', 'An allocation refers to an Invoice that is not a created Invoice of this OC.');
    END IF;
    IF v_amt > GREATEST(v_out, 0) THEN
      RETURN jsonb_build_object(
        'ok', false, 'code', 'balance_changed',
        'message', 'An Invoice balance has changed (now ' || to_char(GREATEST(v_out, 0), 'FM999999999990.00')
          || ') and the allocation no longer fits. Review the refreshed allocation and save again.'
      );
    END IF;
    v_alloc_sum := v_alloc_sum + v_amt;
    v_found := NULL;
  END LOOP;

  IF v_alloc_sum <> v_amount THEN
    RETURN jsonb_build_object(
      'ok', false, 'code', 'allocation_total',
      'message', 'The allocated total (' || to_char(v_alloc_sum, 'FM999999999990.00')
        || ') must equal the Payment Amount (' || to_char(v_amount, 'FM999999999990.00') || ').'
    );
  END IF;

  INSERT INTO public.invoice_payment_records (order_id, amount, received_date, mode, reference, notes, request_key, created_by)
  VALUES (v_order_id, v_amount, p_received_date, NULLIF(BTRIM(p_mode), ''), NULLIF(BTRIM(p_reference), ''),
          NULLIF(BTRIM(p_notes), ''), p_request_key, p_created_by)
  RETURNING id INTO v_payment_id;

  INSERT INTO public.invoice_payments (invoice_id, amount, payment_date, mode, reference, notes, payment_record_id, created_by)
  SELECT (a ->> 'invoiceId')::UUID,
         ROUND((a ->> 'amount')::NUMERIC, 2),
         p_received_date,
         NULLIF(BTRIM(p_mode), ''),
         NULLIF(BTRIM(p_reference), ''),
         NULLIF(BTRIM(p_notes), ''),
         v_payment_id,
         p_created_by
    FROM jsonb_array_elements(p_allocations) AS a
   WHERE ROUND((a ->> 'amount')::NUMERIC, 2) > 0;

  RETURN jsonb_build_object('ok', true, 'payment_id', v_payment_id);
END;
$$;

-- Only the server-side service role may call it.
REVOKE ALL ON FUNCTION public.record_invoice_payment(UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_invoice_payment(UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, UUID, JSONB) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_invoice_payment(UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, UUID, JSONB) TO service_role;
