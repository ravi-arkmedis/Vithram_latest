-- ============================================================
-- Per-user screen access assignments
-- Run this manually in your Supabase SQL editor
--
-- Lets an owner restrict which sidebar screens a specific user can see.
-- If a user has NO rows in this table, their sidebar keeps behaving exactly
-- as before (role-based access only) — this feature is purely additive.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_screen_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  screen_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, screen_key)
);

CREATE INDEX IF NOT EXISTS idx_user_screen_access_user_id
  ON public.user_screen_access(user_id);

ALTER TABLE public.user_screen_access ENABLE ROW LEVEL SECURITY;

-- Users can read their own assigned screens (used by the sidebar to filter links)
CREATE POLICY "user_screen_access_select_own" ON public.user_screen_access
  FOR SELECT USING (auth.uid() = user_id);

-- Owners can read everyone's assignments (used by the admin screen-access UI)
CREATE POLICY "user_screen_access_select_owner" ON public.user_screen_access
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

-- Only owners can assign screens
CREATE POLICY "user_screen_access_insert_owner" ON public.user_screen_access
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

-- Only owners can remove/change assignments
CREATE POLICY "user_screen_access_delete_owner" ON public.user_screen_access
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );
