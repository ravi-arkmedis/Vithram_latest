-- ============================================================
-- 011_operations_master.sql
-- Run this manually in your Supabase SQL editor.
-- Creates the operations_master table for Work Centre operation mapping.
-- ============================================================

create table if not exists public.operations_master (
  id              uuid primary key default gen_random_uuid(),
  operation_code  text not null unique,
  operation_name  text not null,
  category        text,
  description     text,
  std_time_hrs    numeric(10, 2),
  status          text not null default 'active' check (status in ('active', 'inactive')),
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Enable RLS
alter table public.operations_master enable row level security;

-- All authenticated users can read
create policy "operations_master: authenticated read"
  on public.operations_master for select
  using (auth.role() = 'authenticated');

-- Only owners can insert / update / delete
create policy "operations_master: owner insert"
  on public.operations_master for insert
  with check (
    exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'owner'
    )
  );

create policy "operations_master: owner update"
  on public.operations_master for update
  using (
    exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'owner'
    )
  );

create policy "operations_master: owner delete"
  on public.operations_master for delete
  using (
    exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'owner'
    )
  );

-- Seed a few sample operations (optional, remove if not needed)
insert into public.operations_master (operation_code, operation_name, category, std_time_hrs, status)
values
  ('OP-001', 'Turning',       'Machining',  1.00, 'active'),
  ('OP-002', 'Milling',       'Machining',  1.50, 'active'),
  ('OP-003', 'Drilling',      'Machining',  0.50, 'active'),
  ('OP-004', 'Grinding',      'Machining',  2.00, 'active'),
  ('OP-005', 'Welding',       'Fabrication',2.50, 'active'),
  ('OP-006', 'Assembly',      'Assembly',   3.00, 'active'),
  ('OP-007', 'Inspection',    'Quality',    1.00, 'active'),
  ('OP-008', 'Surface Finish','Finishing',  1.50, 'active')
on conflict (operation_code) do nothing;
