-- ============================================================
-- Vithram OS - Script 065
-- STOP Meetings module — action items (Collaboration + Action agenda rows)
-- Creates: stop_meeting_action_items
-- Run AFTER 064_stop_meetings.sql. Safe to re-run.
--
-- IMPORTANT: This table only stores the meeting-side context (who raised it,
-- who owns it, department, due date) plus a LINK (custom_task_id) to the
-- existing custom_tasks table. It does NOT duplicate the task. The real,
-- trackable task lives in custom_tasks exactly like every other task in the
-- app, so it shows up in /dashboard/my-tasks and department task lists
-- unchanged from today's behavior.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.stop_meeting_action_items (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id        UUID NOT NULL REFERENCES public.stop_meetings(id) ON DELETE CASCADE,
  agenda_section    TEXT NOT NULL DEFAULT 'action'
                      CHECK (agenda_section IN ('completion', 'clarity', 'collaboration', 'closure', 'action')),
  description       TEXT NOT NULL,
  highlight         TEXT,
  requested_by      UUID REFERENCES public.profiles(id),
  assigned_to       UUID REFERENCES public.profiles(id),
  department        TEXT,
  due_date          DATE,
  custom_task_id    UUID REFERENCES public.custom_tasks(id) ON DELETE SET NULL,
  status_cache      TEXT DEFAULT 'pending',
  created_by        UUID NOT NULL REFERENCES public.profiles(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stop_meeting_action_items_meeting_id     ON public.stop_meeting_action_items(meeting_id);
CREATE INDEX IF NOT EXISTS idx_stop_meeting_action_items_assigned_to    ON public.stop_meeting_action_items(assigned_to);
CREATE INDEX IF NOT EXISTS idx_stop_meeting_action_items_custom_task_id ON public.stop_meeting_action_items(custom_task_id);
CREATE INDEX IF NOT EXISTS idx_stop_meeting_action_items_department     ON public.stop_meeting_action_items(department);

ALTER TABLE public.stop_meeting_action_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stop_meeting_action_items_select_authenticated" ON public.stop_meeting_action_items
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_action_items_insert_authenticated" ON public.stop_meeting_action_items
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_action_items_update_authenticated" ON public.stop_meeting_action_items
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_action_items_delete_creator_or_owner" ON public.stop_meeting_action_items
  FOR DELETE USING (
    created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'owner')
  );

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_stop_meeting_action_items_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS stop_meeting_action_items_updated_at ON public.stop_meeting_action_items;
CREATE TRIGGER stop_meeting_action_items_updated_at
  BEFORE UPDATE ON public.stop_meeting_action_items
  FOR EACH ROW EXECUTE FUNCTION public.set_stop_meeting_action_items_updated_at();
