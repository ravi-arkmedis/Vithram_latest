-- ─────────────────────────────────────────────────────────────────────────────
-- OC Amendments and Version History
--
-- Run manually once. Additive only: nothing existing is altered or dropped.
--
--  • orders.oc_amendment_number  – the OC Amendment Number of the latest saved
--    version. 0 = the original OC. Separate from the Quotation Amendment Number
--    (orders.quotation_amendment) and from orders.revision_number.
--  • order_amendments            – one immutable snapshot row per saved OC
--    version (0 = original, 1, 2, ...). Earlier versions are never overwritten.
--    The orders row always holds the latest version; its downstream records
--    (checklists, BOM, work orders, invoices ...) keep pointing at orders.id.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS oc_amendment_number INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.order_amendments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_number      TEXT NOT NULL,
  amendment_number  INT  NOT NULL CHECK (amendment_number >= 0),
  snapshot          JSONB NOT NULL,
  created_by        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Also guards against two people saving the same next amendment at once.
  CONSTRAINT order_amendments_order_amendment_uniq UNIQUE (order_id, amendment_number)
);

CREATE INDEX IF NOT EXISTS idx_order_amendments_order_id
  ON public.order_amendments(order_id);

ALTER TABLE public.order_amendments ENABLE ROW LEVEL SECURITY;

-- Only the service-role API routes read/write this table (same pattern as
-- sales_quotation_history); no client-side policies are required.

-- Optional, NOT run by default: credit_days used to be saved as 0 when the field
-- was left blank, so older OCs cannot be told apart from an entered 0.
-- New OCs save blank as NULL and the PDF omits it. If you want older OCs that
-- show "Credit Days: 0" to be treated as blank, uncomment:
-- UPDATE public.orders SET credit_days = NULL WHERE credit_days = 0;
