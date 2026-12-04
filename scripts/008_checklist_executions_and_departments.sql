-- ============================================================
-- Vithram OS - Script 008
-- Creates: departments, checklist_executions, checklist_task_comments,
--          checklist_task_documents, checklist_activity_log
-- Run AFTER 002_orders_schema.sql (which creates checklist_items + order_checklists)
-- All statements use IF NOT EXISTS so re-running is safe.
-- ============================================================

-- 1. DEPARTMENTS
--    Stores the list of departments shown in the sidebar and used across the app.
CREATE TABLE IF NOT EXISTS public.departments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL UNIQUE,         -- slug, e.g. 'sales', 'finance'
  display_name TEXT NOT NULL,                -- human label, e.g. 'Sales / OC'
  icon         TEXT DEFAULT '📂',
  color        TEXT DEFAULT 'blue',
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  sequence     INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "departments_select_authenticated" ON public.departments
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "departments_insert_owner" ON public.departments
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "departments_update_owner" ON public.departments
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "departments_delete_owner" ON public.departments
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- Seed default departments (safe to re-run — conflict on name is ignored)
INSERT INTO public.departments (name, display_name, icon, sequence) VALUES
  ('sales',       'Sales / OC',    '📋', 1),
  ('finance',     'Finance',       '💰', 2),
  ('engineering', 'Engineering',   '🔧', 3),
  ('planning',    'Planning',      '📅', 4),
  ('stores',      'Stores',        '📦', 5),
  ('purchase',    'Purchase',      '🛒', 6),
  ('grn',         'GRN',           '📍', 7),
  ('incoming_qc', 'Incoming QC',   '✓',  8),
  ('work_order',  'Work Order',    '📝', 9),
  ('assembly',    'Assembly',      '⚙️', 10),
  ('testing',     'Testing',       '🧪', 11),
  ('final_qc',    'Final QC',      '🎯', 12),
  ('dispatch',    'Dispatch',      '🚚', 13),
  ('accounts',    'Accounts',      '📊', 14),
  ('qms',         'QMS',           '📋', 15)
ON CONFLICT (name) DO NOTHING;


-- 2. CHECKLIST EXECUTIONS
--    One row per (order × checklist_master_item).
--    Tracks real-time status, completion, and links comments/documents.
CREATE TABLE IF NOT EXISTS public.checklist_executions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id              UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  department            TEXT NOT NULL,
  checklist_master_id   UUID REFERENCES public.checklist_items(id) ON DELETE SET NULL,
  -- fallback when master item is referenced via order_checklists instead
  order_checklist_id    UUID REFERENCES public.order_checklists(id) ON DELETE SET NULL,
  status                TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','in_progress','awaiting_information','approved')),
  is_completed          BOOLEAN NOT NULL DEFAULT FALSE,
  completed_by          UUID REFERENCES auth.users(id),
  completed_at          TIMESTAMPTZ,
  notes                 TEXT,
  status_changed_at     TIMESTAMPTZ,
  status_changed_by     UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Each order_checklist row can have at most one execution record
  UNIQUE (order_id, order_checklist_id)
);

ALTER TABLE public.checklist_executions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "executions_select_authenticated" ON public.checklist_executions
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "executions_insert_authenticated" ON public.checklist_executions
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "executions_update_authenticated" ON public.checklist_executions
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_executions_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS executions_updated_at ON public.checklist_executions;
CREATE TRIGGER executions_updated_at
  BEFORE UPDATE ON public.checklist_executions
  FOR EACH ROW EXECUTE FUNCTION public.set_executions_updated_at();


-- 3. CHECKLIST TASK COMMENTS
CREATE TABLE IF NOT EXISTS public.checklist_task_comments (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_execution_id UUID NOT NULL REFERENCES public.checklist_executions(id) ON DELETE CASCADE,
  user_id               UUID NOT NULL REFERENCES auth.users(id),
  comment_text          TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.checklist_task_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "comments_select_authenticated" ON public.checklist_task_comments
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "comments_insert_authenticated" ON public.checklist_task_comments
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);


-- 4. CHECKLIST TASK DOCUMENTS
CREATE TABLE IF NOT EXISTS public.checklist_task_documents (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_execution_id UUID NOT NULL REFERENCES public.checklist_executions(id) ON DELETE CASCADE,
  document_name         TEXT NOT NULL,
  document_url          TEXT NOT NULL,
  document_type         TEXT DEFAULT 'unknown',
  uploaded_by           UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.checklist_task_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "documents_select_authenticated" ON public.checklist_task_documents
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "documents_insert_authenticated" ON public.checklist_task_documents
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);


-- 5. CHECKLIST ACTIVITY LOG
CREATE TABLE IF NOT EXISTS public.checklist_activity_log (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id              UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  checklist_execution_id UUID REFERENCES public.checklist_executions(id) ON DELETE SET NULL,
  user_id               UUID NOT NULL REFERENCES auth.users(id),
  action                TEXT NOT NULL,
  old_value             TEXT,
  new_value             TEXT,
  description           TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.checklist_activity_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "activity_log_select_authenticated" ON public.checklist_activity_log
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "activity_log_insert_authenticated" ON public.checklist_activity_log
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);


-- 6. STORAGE BUCKET: "documents" (used by /api/tasks/documents)
-- If the bucket doesn't exist yet, create it (non-public):
INSERT INTO storage.buckets (id, name, public) VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO NOTHING;

-- RLS for the documents bucket
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'objects' AND policyname = 'documents_bucket_authenticated'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "documents_bucket_authenticated" ON storage.objects
        FOR ALL
        USING (bucket_id = 'documents' AND auth.uid() IS NOT NULL)
        WITH CHECK (bucket_id = 'documents' AND auth.uid() IS NOT NULL);
    $policy$;
  END IF;
END $$;
