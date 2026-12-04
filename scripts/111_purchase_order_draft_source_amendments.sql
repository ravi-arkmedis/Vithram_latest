-- ============================================================
-- 111_purchase_order_draft_source_amendments.sql
-- Run manually in the Supabase SQL Editor (safe to re-run).
--
-- Adds, without changing any existing column or behaviour:
--   1. purchase_orders: reference_no, purchase_reason, amendment_no,
--      released_at, released_by
--   2. purchase_order_amendments : the single open amendment DRAFT per PO
--   3. purchase_order_versions   : read-only archive of superseded released versions
--   4. grn.source_amendment_no   : which PO version a receipt was posted against
--
-- Design: the purchase_orders row is always the ACTIVE released version
-- (receipts keep linking to its id). An amendment is edited in
-- purchase_order_amendments and only replaces the purchase_orders content
-- when it is released; the replaced version is archived first.
-- ============================================================

-- ── 1. purchase_orders ───────────────────────────────────────────────────────
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS reference_no     text;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS purchase_reason  text;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS amendment_no     integer NOT NULL DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS released_at      timestamptz;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS released_by      uuid;

-- Existing POs that were already past Draft/Planned count as released "now-ish".
UPDATE public.purchase_orders
   SET released_at = COALESCE(updated_at, created_at)
 WHERE released_at IS NULL
   AND status NOT IN ('Draft', 'Planned');

-- ── 2. Open amendment draft (max one per PO) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.purchase_order_amendments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id         uuid NOT NULL REFERENCES public.purchase_orders(id),
  amendment_no  integer NOT NULL,          -- number this amendment takes when released
  status        text NOT NULL DEFAULT 'Draft',   -- Draft | Released
  content       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by    uuid,
  updated_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  released_at   timestamptz,
  released_by   uuid
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_po_amendments_one_open_draft
  ON public.purchase_order_amendments (po_id) WHERE status = 'Draft';
CREATE INDEX IF NOT EXISTS idx_po_amendments_po_id
  ON public.purchase_order_amendments (po_id);

CREATE OR REPLACE FUNCTION public.set_po_amendment_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_po_amendment_updated_at ON public.purchase_order_amendments;
CREATE TRIGGER trg_po_amendment_updated_at
  BEFORE UPDATE ON public.purchase_order_amendments
  FOR EACH ROW EXECUTE FUNCTION public.set_po_amendment_updated_at();

ALTER TABLE public.purchase_order_amendments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_po_amendments" ON public.purchase_order_amendments;
CREATE POLICY "auth_read_po_amendments"
  ON public.purchase_order_amendments FOR SELECT TO authenticated USING (true);

-- ── 3. Read-only archive of superseded released versions ─────────────────────
CREATE TABLE IF NOT EXISTS public.purchase_order_versions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id         uuid NOT NULL REFERENCES public.purchase_orders(id),
  amendment_no  integer NOT NULL,
  snapshot      jsonb NOT NULL,            -- full purchase_orders row at that version
  released_at   timestamptz,
  released_by   uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (po_id, amendment_no)
);

CREATE INDEX IF NOT EXISTS idx_po_versions_po_id
  ON public.purchase_order_versions (po_id, amendment_no DESC);

-- Archived versions can be inserted but never changed or deleted.
CREATE OR REPLACE FUNCTION public.block_po_version_changes()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Released purchase order versions are read-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_po_versions_readonly ON public.purchase_order_versions;
CREATE TRIGGER trg_po_versions_readonly
  BEFORE UPDATE OR DELETE ON public.purchase_order_versions
  FOR EACH ROW EXECUTE FUNCTION public.block_po_version_changes();

ALTER TABLE public.purchase_order_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_po_versions" ON public.purchase_order_versions;
CREATE POLICY "auth_read_po_versions"
  ON public.purchase_order_versions FOR SELECT TO authenticated USING (true);

-- ── 4. Receipt -> PO version linkage (no application code change needed) ─────
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS source_amendment_no integer;

UPDATE public.grn
   SET source_amendment_no = 0
 WHERE source_type = 'PO' AND source_id IS NOT NULL AND source_amendment_no IS NULL;

CREATE OR REPLACE FUNCTION public.set_grn_source_amendment_no()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source_type = 'PO' AND NEW.source_id IS NOT NULL AND NEW.source_amendment_no IS NULL THEN
    SELECT amendment_no INTO NEW.source_amendment_no
      FROM public.purchase_orders WHERE id = NEW.source_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grn_source_amendment_no ON public.grn;
CREATE TRIGGER trg_grn_source_amendment_no
  BEFORE INSERT ON public.grn
  FOR EACH ROW EXECUTE FUNCTION public.set_grn_source_amendment_no();
