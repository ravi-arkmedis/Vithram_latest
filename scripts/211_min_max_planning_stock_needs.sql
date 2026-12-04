-- 211: Planning stock-need decisions. No shadow stock balances or PO/WO claims.
create sequence if not exists public.min_max_stock_need_seq;
create table if not exists public.min_max_stock_needs (
 id uuid primary key default gen_random_uuid(),
 stock_need_no text not null unique,
 item_id uuid not null references public.inventory_items(id),
 uom text not null,
 preferred_method text not null,
 required_quantity numeric(18,4) not null check(required_quantity>0),
 status text not null default 'Awaiting order' check(status in ('Awaiting order','Linked','Closed')),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists min_max_one_active_need_per_item on public.min_max_stock_needs(item_id) where status in ('Awaiting order','Linked');
create table if not exists public.min_max_stock_need_events (
 id uuid primary key default gen_random_uuid(),
 stock_need_id uuid references public.min_max_stock_needs(id),
 item_id uuid not null references public.inventory_items(id),
 event text not null check(event in ('Confirmed','Quantity Corrected','No additional order needed')),
 old_quantity numeric(18,4), new_quantity numeric(18,4),
 reason text, available_at_review numeric(18,4), min_at_review numeric(18,4), reorder_at_review numeric(18,4),
 actor_id uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists min_max_events_item_idx on public.min_max_stock_need_events(item_id,created_at desc);
alter table public.min_max_stock_needs enable row level security;
alter table public.min_max_stock_need_events enable row level security;
drop policy if exists min_max_needs_read on public.min_max_stock_needs;
create policy min_max_needs_read on public.min_max_stock_needs for select to authenticated using (true);
drop policy if exists min_max_events_read on public.min_max_stock_need_events;
create policy min_max_events_read on public.min_max_stock_need_events for select to authenticated using (true);
create or replace function public.min_max_save_planning_decision(p_item_id uuid,p_action text,p_quantity numeric default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_item record; v_need public.min_max_stock_needs%rowtype; v_actor uuid:=auth.uid(); v_no text; v_last_review record;
begin
 if v_actor is null then raise exception 'Not authenticated'; end if;
 if p_action not in ('confirm','correct','no_additional') then raise exception 'Invalid action'; end if;
 select i.id,i.status,i.current_stock,i.reserved_stock,i.min_level,i.reorder_level,i.max_level,
        coalesce(u.abbreviation,u.name,'') as uom, coalesce(f.name,'') as method
 into v_item from public.inventory_items i
 left join public.inventory_uoms u on u.id=i.uom_id
 left join public.inventory_fulfillment_methods f on f.id=i.fulfillment_method_id
 where i.id=p_item_id for update of i;
 if not found then raise exception 'Inventory Item not found'; end if;
 if lower(coalesce(v_item.status,''))<>'active' then raise exception 'Item is not active'; end if;
 -- Current alert condition is checked at save, not merely in the browser.
 if p_action in ('confirm','no_additional') and (coalesce(v_item.current_stock,0)-coalesce(v_item.reserved_stock,0)) > greatest(coalesce(v_item.min_level,0),coalesce(v_item.reorder_level,0)) then
   raise exception 'Item no longer has an active Min Max alert';
 end if;
 select * into v_need from public.min_max_stock_needs where item_id=p_item_id and status in ('Awaiting order','Linked') for update;
 if p_action in ('confirm','no_additional') and v_need.id is null then
   select available_at_review,min_at_review,reorder_at_review into v_last_review
     from public.min_max_stock_need_events where item_id=p_item_id
       and event='No additional order needed' order by created_at desc limit 1;
   if found and v_last_review.min_at_review=coalesce(v_item.min_level,0)
      and v_last_review.reorder_at_review=coalesce(v_item.reorder_level,0)
      and (coalesce(v_item.current_stock,0)-coalesce(v_item.reserved_stock,0))>=v_last_review.available_at_review then
      raise exception 'No additional order already recorded for this alert; a new review is available if the alert worsens or levels change';
   end if;
 end if;
 if p_action='confirm' then
   if v_need.id is not null then raise exception 'Replenishment already in progress'; end if;
   if p_quantity is null or p_quantity<=0 or p_quantity<>trunc(p_quantity,4) then raise exception 'Enter a positive valid required quantity'; end if;
   if v_item.uom='' then raise exception 'Inventory Item UOM missing'; end if;
   if lower(v_item.uom) in ('nos','no','numbers','pieces','pcs') and p_quantity<>trunc(p_quantity) then raise exception 'This Item requires a whole-number quantity'; end if;
   v_no:='SN-'||lpad(nextval('public.min_max_stock_need_seq')::text,7,'0');
   insert into public.min_max_stock_needs(stock_need_no,item_id,uom,preferred_method,required_quantity,created_by)
   values(v_no,p_item_id,v_item.uom,v_item.method,p_quantity,v_actor) returning * into v_need;
   insert into public.min_max_stock_need_events(stock_need_id,item_id,event,new_quantity,actor_id) values(v_need.id,p_item_id,'Confirmed',p_quantity,v_actor);
 elsif p_action='correct' then
   if v_need.id is null or v_need.status<>'Awaiting order' then raise exception 'No unlinked active need is available for correction'; end if;
   if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Correction reason is required'; end if;
   if p_quantity is null or p_quantity<=0 or p_quantity<>trunc(p_quantity,4) then raise exception 'Enter a positive valid quantity'; end if;
   if lower(v_item.uom) in ('nos','no','numbers','pieces','pcs') and p_quantity<>trunc(p_quantity) then raise exception 'This Item requires a whole-number quantity'; end if;
   insert into public.min_max_stock_need_events(stock_need_id,item_id,event,old_quantity,new_quantity,reason,actor_id)
   values(v_need.id,p_item_id,'Quantity Corrected',v_need.required_quantity,p_quantity,trim(p_reason),v_actor);
   update public.min_max_stock_needs set required_quantity=p_quantity,updated_at=now() where id=v_need.id returning * into v_need;
 else
   if v_need.id is not null then raise exception 'Replenishment already in progress'; end if;
   if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason is required'; end if;
   insert into public.min_max_stock_need_events(item_id,event,reason,actor_id,available_at_review,min_at_review,reorder_at_review)
    values(p_item_id,'No additional order needed',trim(p_reason),v_actor,coalesce(v_item.current_stock,0)-coalesce(v_item.reserved_stock,0),coalesce(v_item.min_level,0),coalesce(v_item.reorder_level,0));
 end if;
 return jsonb_build_object('stock_need_no',v_need.stock_need_no,'action',p_action);
end $$;
revoke all on function public.min_max_save_planning_decision(uuid,text,numeric,text) from public;
grant execute on function public.min_max_save_planning_decision(uuid,text,numeric,text) to authenticated;
