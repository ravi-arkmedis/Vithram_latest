-- 046_dispatch_crud_policies.sql
-- Adds missing UPDATE/DELETE RLS policies for dispatch sub-tables so the
-- detail-page CRUD routes (accessories, serials, documents) can update and
-- delete rows via the service-role client.
-- Run manually in the Supabase SQL editor.

-- ── dispatch_accessories ─────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'dispatch_accessories' AND policyname = 'da_update'
  ) THEN
    CREATE POLICY da_update ON public.dispatch_accessories
      FOR UPDATE USING (auth.role() = 'authenticated');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'dispatch_accessories' AND policyname = 'da_delete'
  ) THEN
    CREATE POLICY da_delete ON public.dispatch_accessories
      FOR DELETE USING (auth.role() = 'authenticated');
  END IF;
END $$;

-- ── dispatch_serial_numbers ───────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'dispatch_serial_numbers' AND policyname = 'dsn_update'
  ) THEN
    CREATE POLICY dsn_update ON public.dispatch_serial_numbers
      FOR UPDATE USING (auth.role() = 'authenticated');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'dispatch_serial_numbers' AND policyname = 'dsn_delete'
  ) THEN
    CREATE POLICY dsn_delete ON public.dispatch_serial_numbers
      FOR DELETE USING (auth.role() = 'authenticated');
  END IF;
END $$;

-- ── dispatch_documents ────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'dispatch_documents' AND policyname = 'dd_update'
  ) THEN
    CREATE POLICY dd_update ON public.dispatch_documents
      FOR UPDATE USING (auth.role() = 'authenticated');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'dispatch_documents' AND policyname = 'dd_delete'
  ) THEN
    CREATE POLICY dd_delete ON public.dispatch_documents
      FOR DELETE USING (auth.role() = 'authenticated');
  END IF;
END $$;
