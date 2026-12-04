-- ============================================================
-- 013_routings.sql
-- Run this manually in your Supabase SQL editor.
-- Creates routings and routing_operations tables.
-- ============================================================

-- ── Routings ─────────────────────────────────────────────────────────────────
create sequence if not exists public.routing_code_seq start 1;

create table if not exists public.routings (
  id               uuid primary key default gen_random_uuid(),
  routing_code     text unique not null default '',   -- set by trigger
  product_code     text,
  product_id       uuid references public.product_master(id) on delete set null,
  product_name     text,
  product_family   text,
  revision         text,
  routing_desc     text,
  effective_from   date,
  effective_to     date,
  status           text not null default 'Active'
                     check (status in ('Active','Inactive','Draft','Obsolete')),
  priority         text not null default 'Normal'
                     check (priority in ('Normal','High','Low','Critical')),
  notes            text,
  created_by       uuid references public.profiles(id) on delete set null,
  updated_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Auto-generate routing code: ROUT-0001, ROUT-0002, …
create or replace function public.set_routing_code()
returns trigger language plpgsql as $$
begin
  new.routing_code := 'ROUT-' || lpad(nextval('public.routing_code_seq')::text, 4, '0');
  return new;
end;
$$;

drop trigger if exists trg_routing_code on public.routings;
create trigger trg_routing_code
  before insert on public.routings
  for each row when (new.routing_code = '' or new.routing_code is null)
  execute function public.set_routing_code();

-- updated_at trigger
create or replace function public.update_routings_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_routings_updated_at on public.routings;
create trigger trg_routings_updated_at
  before update on public.routings
  for each row execute function public.update_routings_updated_at();

-- RLS
alter table public.routings enable row level security;

create policy "routings: authenticated read"
  on public.routings for select
  using (auth.role() = 'authenticated');

create policy "routings: authenticated insert"
  on public.routings for insert
  with check (auth.role() = 'authenticated');

create policy "routings: authenticated update"
  on public.routings for update
  using (auth.role() = 'authenticated');

create policy "routings: authenticated delete"
  on public.routings for delete
  using (auth.role() = 'authenticated');


-- ── Routing Operations ────────────────────────────────────────────────────────
create table if not exists public.routing_operations (
  id               uuid primary key default gen_random_uuid(),
  routing_id       uuid not null references public.routings(id) on delete cascade,
  seq_no           integer not null default 10,
  operation_code   text not null,
  operation_name   text not null,
  work_center_code text,
  work_center_id   uuid references public.work_centers(id) on delete set null,
  std_time_min     numeric(10,2) not null default 0,
  setup_time_min   numeric(10,2) not null default 0,
  qc_checkpoint    boolean not null default false,
  outsource        boolean not null default false,
  remarks          text,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- updated_at trigger
create or replace function public.update_routing_ops_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_routing_ops_updated_at on public.routing_operations;
create trigger trg_routing_ops_updated_at
  before update on public.routing_operations
  for each row execute function public.update_routing_ops_updated_at();

-- RLS
alter table public.routing_operations enable row level security;

create policy "routing_ops: authenticated read"
  on public.routing_operations for select
  using (auth.role() = 'authenticated');

create policy "routing_ops: authenticated insert"
  on public.routing_operations for insert
  with check (auth.role() = 'authenticated');

create policy "routing_ops: authenticated update"
  on public.routing_operations for update
  using (auth.role() = 'authenticated');

create policy "routing_ops: authenticated delete"
  on public.routing_operations for delete
  using (auth.role() = 'authenticated');
