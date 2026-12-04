-- ============================================================
-- 097_component_routings.sql
-- Run this manually in your Supabase SQL editor.
--
-- Creates component_routings and component_routing_operations tables.
-- This mirrors the existing routings / routing_operations tables
-- (013_routings.sql) exactly, but scoped to a COMPONENT (an
-- inventory_items row) instead of a product_master row, backing the new
-- "Component Routing Master" screen (/dashboard/component-routing-master).
-- Purely additive — does not touch routings, routing_operations, or any
-- other existing table.
-- ============================================================

-- ── Component Routings ────────────────────────────────────────────────────────
create sequence if not exists public.component_routing_code_seq start 1;

create table if not exists public.component_routings (
  id                uuid primary key default gen_random_uuid(),
  routing_code      text unique not null default '',   -- set by trigger
  component_code    text,
  component_id      uuid references public.inventory_items(id) on delete set null,
  component_name    text,
  component_category text,
  revision          text,
  routing_desc      text,
  effective_from    date,
  effective_to      date,
  status            text not null default 'Active'
                      check (status in ('Active','Inactive','Draft','Obsolete')),
  priority          text not null default 'Normal'
                      check (priority in ('Normal','High','Low','Critical')),
  notes             text,
  created_by        uuid references public.profiles(id) on delete set null,
  updated_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Auto-generate routing code: CROUT-0001, CROUT-0002, …
create or replace function public.set_component_routing_code()
returns trigger language plpgsql as $$
begin
  new.routing_code := 'CROUT-' || lpad(nextval('public.component_routing_code_seq')::text, 4, '0');
  return new;
end;
$$;

drop trigger if exists trg_component_routing_code on public.component_routings;
create trigger trg_component_routing_code
  before insert on public.component_routings
  for each row when (new.routing_code = '' or new.routing_code is null)
  execute function public.set_component_routing_code();

-- updated_at trigger
create or replace function public.update_component_routings_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_component_routings_updated_at on public.component_routings;
create trigger trg_component_routings_updated_at
  before update on public.component_routings
  for each row execute function public.update_component_routings_updated_at();

-- RLS
alter table public.component_routings enable row level security;

create policy "component_routings: authenticated read"
  on public.component_routings for select
  using (auth.role() = 'authenticated');

create policy "component_routings: authenticated insert"
  on public.component_routings for insert
  with check (auth.role() = 'authenticated');

create policy "component_routings: authenticated update"
  on public.component_routings for update
  using (auth.role() = 'authenticated');

create policy "component_routings: authenticated delete"
  on public.component_routings for delete
  using (auth.role() = 'authenticated');


-- ── Component Routing Operations ────────────────────────────────────────────────
create table if not exists public.component_routing_operations (
  id                uuid primary key default gen_random_uuid(),
  routing_id        uuid not null references public.component_routings(id) on delete cascade,
  seq_no            integer not null default 10,
  operation_code    text not null,
  operation_name    text not null,
  work_center_code  text,
  work_center_id    uuid references public.work_centers(id) on delete set null,
  std_time_min      numeric(10,2) not null default 0,
  setup_time_min    numeric(10,2) not null default 0,
  qc_checkpoint     boolean not null default false,
  outsource         boolean not null default false,
  remarks           text,
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- updated_at trigger
create or replace function public.update_component_routing_ops_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_component_routing_ops_updated_at on public.component_routing_operations;
create trigger trg_component_routing_ops_updated_at
  before update on public.component_routing_operations
  for each row execute function public.update_component_routing_ops_updated_at();

-- RLS
alter table public.component_routing_operations enable row level security;

create policy "component_routing_ops: authenticated read"
  on public.component_routing_operations for select
  using (auth.role() = 'authenticated');

create policy "component_routing_ops: authenticated insert"
  on public.component_routing_operations for insert
  with check (auth.role() = 'authenticated');

create policy "component_routing_ops: authenticated update"
  on public.component_routing_operations for update
  using (auth.role() = 'authenticated');

create policy "component_routing_ops: authenticated delete"
  on public.component_routing_operations for delete
  using (auth.role() = 'authenticated');
