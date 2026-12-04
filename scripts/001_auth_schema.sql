-- ============================================================
-- Vithram Operating System - Auth Schema
-- Run this manually in your Supabase SQL editor
-- ============================================================

-- 1. PROFILES TABLE
-- Mirrors auth.users and stores role/department info
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'sales',
  department TEXT NOT NULL DEFAULT 'sales',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Admins (owner role) can read all profiles
CREATE POLICY "profiles_select_all_for_owner" ON public.profiles
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

-- Users can read their own profile
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

-- Only owners can insert profiles (via service role in API routes)
CREATE POLICY "profiles_insert_owner" ON public.profiles
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

-- Owners can update any profile
CREATE POLICY "profiles_update_owner" ON public.profiles
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

-- Owners can delete any profile
CREATE POLICY "profiles_delete_owner" ON public.profiles
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );


-- 2. DEPARTMENTS TABLE
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

-- Everyone authenticated can read departments
CREATE POLICY "departments_select_authenticated" ON public.departments
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Only owners can manage departments
CREATE POLICY "departments_insert_owner" ON public.departments
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

CREATE POLICY "departments_delete_owner" ON public.departments
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );


-- 3. CHECKLIST ITEMS TABLE
CREATE TABLE IF NOT EXISTS public.checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  item TEXT NOT NULL,
  mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  sequence INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.checklist_items ENABLE ROW LEVEL SECURITY;

-- Everyone authenticated can read checklist items
CREATE POLICY "checklist_items_select_authenticated" ON public.checklist_items
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Only owners can manage checklist items
CREATE POLICY "checklist_items_insert_owner" ON public.checklist_items
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

CREATE POLICY "checklist_items_delete_owner" ON public.checklist_items
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );


-- 4. SEED DEFAULT DEPARTMENTS
INSERT INTO public.departments (name, display_name) VALUES
  ('sales', 'Sales'),
  ('finance', 'Finance'),
  ('engineering', 'Engineering'),
  ('planning', 'Planning'),
  ('stores', 'Stores'),
  ('purchase', 'Purchase'),
  ('grn', 'GRN'),
  ('incoming_qc', 'Incoming QC'),
  ('work_order', 'Work Order'),
  ('assembly', 'Assembly'),
  ('testing', 'Testing'),
  ('final_qc', 'Final QC'),
  ('dispatch', 'Dispatch'),
  ('accounts', 'Accounts'),
  ('qms', 'QMS')
ON CONFLICT (name) DO NOTHING;


-- 5. AUTO-CREATE PROFILE TRIGGER
-- When a new auth user signs up, auto-create their profile row
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, role, department)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'name', NEW.email),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'role', 'sales'),
    COALESCE(NEW.raw_user_meta_data ->> 'department', 'sales')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();


-- ============================================================
-- NOTE: The first admin user must be created via the
-- /auth/signup page. After the first owner signs up, all
-- subsequent users should be added through the Admin Settings
-- dashboard (/dashboard/settings/admin).
-- ============================================================
