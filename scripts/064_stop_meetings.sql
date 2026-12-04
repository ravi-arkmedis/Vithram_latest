-- ============================================================
-- Vithram OS - Script 064
-- STOP Meetings module — core tables
-- Creates: stop_meetings, stop_meeting_participants, stop_meeting_outcomes
-- Run manually in your Supabase SQL editor.
-- Safe to re-run — uses IF NOT EXISTS throughout.
--
-- NOTE: The original build spec numbered this migration 063, assuming
-- 062 was the last script in the repo. Since this project already has a
-- 063_daily_production_plan_reports.sql, this STOP Meetings migration is
-- renumbered to 064 (and the follow-up action-items migration to 065) so
-- nothing already applied is overwritten or reordered.
-- ============================================================

-- 1. STOP MEETINGS (header / shell)
CREATE TABLE IF NOT EXISTS public.stop_meetings (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_name         TEXT NOT NULL,
  department        TEXT,
  meeting_date      DATE NOT NULL,
  frequency         TEXT NOT NULL DEFAULT 'daily',
  duration_minutes  INT  NOT NULL DEFAULT 15,
  mode              TEXT NOT NULL DEFAULT 'offline' CHECK (mode IN ('offline', 'online')),
  meeting_link      TEXT,
  facilitator_id    UUID NOT NULL REFERENCES public.profiles(id),
  status            TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'in_progress', 'completed')),
  closure_note      TEXT,
  created_by        UUID NOT NULL REFERENCES public.profiles(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at      TIMESTAMPTZ,
  UNIQUE (team_name, meeting_date)
);

CREATE INDEX IF NOT EXISTS idx_stop_meetings_meeting_date   ON public.stop_meetings(meeting_date);
CREATE INDEX IF NOT EXISTS idx_stop_meetings_department     ON public.stop_meetings(department);
CREATE INDEX IF NOT EXISTS idx_stop_meetings_facilitator_id ON public.stop_meetings(facilitator_id);
CREATE INDEX IF NOT EXISTS idx_stop_meetings_status         ON public.stop_meetings(status);

ALTER TABLE public.stop_meetings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stop_meetings_select_authenticated" ON public.stop_meetings
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meetings_insert_authenticated" ON public.stop_meetings
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meetings_update_authenticated" ON public.stop_meetings
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meetings_delete_creator_or_owner" ON public.stop_meetings
  FOR DELETE USING (
    created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'owner')
  );

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_stop_meetings_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS stop_meetings_updated_at ON public.stop_meetings;
CREATE TRIGGER stop_meetings_updated_at
  BEFORE UPDATE ON public.stop_meetings
  FOR EACH ROW EXECUTE FUNCTION public.set_stop_meetings_updated_at();


-- 2. STOP MEETING PARTICIPANTS (Completion round: previous-day one word)
CREATE TABLE IF NOT EXISTS public.stop_meeting_participants (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id        UUID NOT NULL REFERENCES public.stop_meetings(id) ON DELETE CASCADE,
  profile_id        UUID NOT NULL REFERENCES public.profiles(id),
  attended          BOOLEAN NOT NULL DEFAULT TRUE,
  completion_word   TEXT CHECK (completion_word IN ('breakdown', 'breakthrough') OR completion_word IS NULL),
  completion_note   TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (meeting_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_stop_meeting_participants_meeting_id ON public.stop_meeting_participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_stop_meeting_participants_profile_id ON public.stop_meeting_participants(profile_id);

ALTER TABLE public.stop_meeting_participants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stop_meeting_participants_select_authenticated" ON public.stop_meeting_participants
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_participants_insert_authenticated" ON public.stop_meeting_participants
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_participants_update_authenticated" ON public.stop_meeting_participants
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_participants_delete_creator_or_owner" ON public.stop_meeting_participants
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.stop_meetings m
      WHERE m.id = meeting_id
        AND (m.created_by = auth.uid()
             OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'owner'))
    )
  );


-- 3. STOP MEETING OUTCOMES (Clarity round: top 2-3 outcomes per participant)
CREATE TABLE IF NOT EXISTS public.stop_meeting_outcomes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id        UUID NOT NULL REFERENCES public.stop_meetings(id) ON DELETE CASCADE,
  participant_id    UUID NOT NULL REFERENCES public.stop_meeting_participants(id) ON DELETE CASCADE,
  outcome_text      TEXT NOT NULL,
  sort_order        INT NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stop_meeting_outcomes_meeting_id     ON public.stop_meeting_outcomes(meeting_id);
CREATE INDEX IF NOT EXISTS idx_stop_meeting_outcomes_participant_id ON public.stop_meeting_outcomes(participant_id);

ALTER TABLE public.stop_meeting_outcomes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stop_meeting_outcomes_select_authenticated" ON public.stop_meeting_outcomes
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_outcomes_insert_authenticated" ON public.stop_meeting_outcomes
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_outcomes_update_authenticated" ON public.stop_meeting_outcomes
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "stop_meeting_outcomes_delete_authenticated" ON public.stop_meeting_outcomes
  FOR DELETE USING (auth.uid() IS NOT NULL);
