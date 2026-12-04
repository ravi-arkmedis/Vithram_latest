-- ============================================================
-- 197_component_routing_operation_master_link.sql
-- Run this manually in your Supabase SQL editor.
--
-- Component Routing Master -> Routing Operations now picks an Active
-- Operations Master entry. This stores that exact master reference on
-- each route row. operation_code / operation_name stay on the row as the
-- recorded snapshot, so a later master code/name/status change never
-- rewrites an already saved route or a released Work Order.
--
-- Purely additive and nullable: older free-text rows keep working and
-- simply have no master reference until a user deliberately re-selects one.
-- ============================================================

alter table public.component_routing_operations
  add column if not exists operation_master_id uuid
    references public.operations_master(id) on delete set null;

create index if not exists idx_component_routing_ops_operation_master
  on public.component_routing_operations (operation_master_id);
