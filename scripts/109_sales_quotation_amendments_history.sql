-- ============================================================
-- Vithram Operating System - Sales Quotation: Enquiry Date,
-- Amendments (versions), History log and Payment Terms Master.
-- Run this manually in your Supabase SQL editor.
--
-- Additive only — no existing column, table, policy or trigger is
-- modified or dropped. Existing quotations keep working unchanged:
-- a quotation with root_id IS NULL is simply "version 0 of itself".
-- ============================================================

-- 1. sales_quotations: new columns -----------------------------
ALTER TABLE public.sales_quotations
  ADD COLUMN IF NOT EXISTS enquiry_date TEXT,
  -- For an amended version: the id of the ORIGINAL quotation (version 0).
  -- NULL for original quotations (they are their own root).
  ADD COLUMN IF NOT EXISTS root_id UUID REFERENCES public.sales_quotations(id),
  -- TRUE only for the newest saved version of a quotation. Older versions
  -- stay in the table unchanged (viewable/downloadable) but are hidden from
  -- the default quotation list used elsewhere in the app.
  ADD COLUMN IF NOT EXISTS is_latest BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_sales_quotations_root_id
  ON public.sales_quotations(root_id);

-- 2. Quotation history (creation + every saved amendment) --------
CREATE TABLE IF NOT EXISTS public.sales_quotation_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Original quotation id (the group every version belongs to)
  root_id       UUID NOT NULL REFERENCES public.sales_quotations(id) ON DELETE CASCADE,
  -- The version row this entry produced
  quotation_id  UUID NOT NULL REFERENCES public.sales_quotations(id) ON DELETE CASCADE,
  sq_number     TEXT,
  amendment     TEXT,
  action        TEXT NOT NULL,                 -- 'created' | 'amended'
  user_id       UUID REFERENCES auth.users(id),
  user_name     TEXT,
  -- [ { "field": "...", "label": "...", "previous": "...", "new": "..." } ]
  changes       JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sq_history_root_id
  ON public.sales_quotation_history(root_id, created_at DESC);

ALTER TABLE public.sales_quotation_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sq_history_select_authenticated" ON public.sales_quotation_history
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "sq_history_insert_authenticated" ON public.sales_quotation_history
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Backfill: one "created" entry for every quotation that already exists
INSERT INTO public.sales_quotation_history (root_id, quotation_id, sq_number, amendment, action, user_id, user_name, changes, created_at)
SELECT q.id, q.id, q.sq_number, COALESCE(q.amendment, '0'), 'created', q.created_by, p.name, '[]'::jsonb, q.created_at
FROM public.sales_quotations q
LEFT JOIN public.profiles p ON p.id = q.created_by
WHERE q.root_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.sales_quotation_history h WHERE h.quotation_id = q.id);

-- 3. Payment Terms Master ------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_terms_master (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  status      TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'inactive'
  created_by  UUID REFERENCES auth.users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.payment_terms_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "payment_terms_select_authenticated" ON public.payment_terms_master
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "payment_terms_insert_owner" ON public.payment_terms_master
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner')
  );

CREATE POLICY "payment_terms_update_owner" ON public.payment_terms_master
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner')
  );

CREATE POLICY "payment_terms_delete_owner" ON public.payment_terms_master
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner')
  );

DROP TRIGGER IF EXISTS payment_terms_master_updated_at ON public.payment_terms_master;
CREATE TRIGGER payment_terms_master_updated_at
  BEFORE UPDATE ON public.payment_terms_master
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Starter entries (edit/add your own from Settings)
INSERT INTO public.payment_terms_master (name) VALUES
  ('40% adv and bal agst PI before dispatch'),
  ('100% advance'),
  ('30 days from date of invoice')
ON CONFLICT (name) DO NOTHING;
