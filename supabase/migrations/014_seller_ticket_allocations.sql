create table public.seller_allocations (
  seller_id uuid not null references public.profiles(id) on delete restrict,
  tier_id uuid not null references public.ticket_tiers(id) on delete restrict,
  allocated_quantity integer not null check (allocated_quantity > 0),
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (seller_id, tier_id)
);

insert into public.seller_allocations (
  seller_id,
  tier_id,
  allocated_quantity
)
select
  seller_id,
  tier_id,
  count(*)::integer
from public.tickets
where seller_id is not null
  and status::text not in ('cancelled', 'refunded')
group by seller_id, tier_id;

create index seller_allocations_tier_id_idx
  on public.seller_allocations(tier_id);

alter table public.seller_allocations enable row level security;

create policy "Sellers read own allocations"
on public.seller_allocations for select
to authenticated
using (
  seller_id = auth.uid()
  or public.is_admin()
);

grant usage on schema public to authenticated, service_role;
revoke all on table public.seller_allocations from public, anon, authenticated;
grant select on table public.seller_allocations to authenticated;
grant all privileges on table public.seller_allocations to service_role;

create or replace view public.seller_allocation_inventory
with (security_invoker = true)
as
select
  allocation.seller_id,
  allocation.tier_id,
  tier.event_id,
  event.name as event_name,
  tier.name as tier_name,
  tier.price_usd,
  allocation.allocated_quantity,
  count(ticket.id) filter (
    where ticket.status::text not in ('cancelled', 'refunded')
  )::integer as reserved_quantity,
  count(ticket.id) filter (
    where ticket.payment_confirmed
      and ticket.status::text in ('valid', 'used')
  )::integer as activated_quantity,
  count(ticket.id) filter (
    where ticket.status::text = 'pending'
  )::integer as pending_quantity,
  greatest(
    allocation.allocated_quantity
      - count(ticket.id) filter (
        where ticket.status::text not in ('cancelled', 'refunded')
      )::integer,
    0
  ) as remaining_quantity
from public.seller_allocations allocation
join public.ticket_tiers tier on tier.id = allocation.tier_id
join public.events event on event.id = tier.event_id
left join public.tickets ticket
  on ticket.seller_id = allocation.seller_id
  and ticket.tier_id = allocation.tier_id
group by
  allocation.seller_id,
  allocation.tier_id,
  tier.event_id,
  event.name,
  tier.name,
  tier.price_usd,
  allocation.allocated_quantity;

revoke all on table public.seller_allocation_inventory
  from public, anon, authenticated;
grant select on public.seller_allocation_inventory to authenticated, service_role;

create or replace function public.set_seller_allocation(
  p_seller_id uuid,
  p_tier_id uuid,
  p_allocated_quantity integer
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_seller public.profiles%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_current_allocation integer := 0;
  v_existing_usage integer := 0;
  v_other_allocations integer := 0;
  v_public_reservations integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_allocated_quantity is null or p_allocated_quantity < 0 then
    raise exception 'Allocated quantity must be zero or greater';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = p_seller_id
  for update;

  if not found or v_seller.role <> 'vendeur' then
    raise exception 'Seller not found';
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = p_tier_id
  for update;

  if not found then
    raise exception 'Ticket category not found';
  end if;

  select allocated_quantity
  into v_current_allocation
  from public.seller_allocations
  where seller_id = p_seller_id
    and tier_id = p_tier_id
  for update;

  v_current_allocation := coalesce(v_current_allocation, 0);

  select count(*)::integer
  into v_existing_usage
  from public.tickets
  where seller_id = p_seller_id
    and tier_id = p_tier_id
    and status::text not in ('cancelled', 'refunded');

  if p_allocated_quantity < v_existing_usage then
    raise exception 'Allocation cannot be lower than reserved tickets';
  end if;

  select coalesce(sum(allocated_quantity), 0)::integer
  into v_other_allocations
  from public.seller_allocations
  where tier_id = p_tier_id
    and seller_id <> p_seller_id;

  select count(*)::integer
  into v_public_reservations
  from public.tickets
  where tier_id = p_tier_id
    and seller_id is null
    and status::text not in ('cancelled', 'refunded');

  if v_other_allocations + p_allocated_quantity + v_public_reservations
    > v_tier.total_quota then
    raise exception 'Allocation exceeds the category stock available';
  end if;

  if p_allocated_quantity = 0 then
    delete from public.seller_allocations
    where seller_id = p_seller_id
      and tier_id = p_tier_id;
  else
    insert into public.seller_allocations (
      seller_id,
      tier_id,
      allocated_quantity,
      created_by,
      updated_by,
      updated_at
    )
    values (
      p_seller_id,
      p_tier_id,
      p_allocated_quantity,
      v_admin.id,
      v_admin.id,
      timezone('utc', now())
    )
    on conflict (seller_id, tier_id)
    do update set
      allocated_quantity = excluded.allocated_quantity,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at;
  end if;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_admin.id,
    'seller_stock_allocation_updated',
    'seller_allocation',
    null,
    jsonb_build_object(
      'seller_id', p_seller_id,
      'event_id', v_tier.event_id,
      'tier_id', p_tier_id,
      'previous_quantity', v_current_allocation,
      'allocated_quantity', p_allocated_quantity
    )
  );

  return p_allocated_quantity;
end;
$$;

revoke all on function public.set_seller_allocation(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.set_seller_allocation(uuid, uuid, integer)
  to authenticated;

create or replace function public.prevent_quota_below_seller_allocations()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allocated_quantity integer := 0;
  v_public_reservations integer := 0;
begin
  if new.total_quota >= old.total_quota then
    return new;
  end if;

  select coalesce(sum(allocated_quantity), 0)::integer
  into v_allocated_quantity
  from public.seller_allocations
  where tier_id = new.id;

  select count(*)::integer
  into v_public_reservations
  from public.tickets
  where tier_id = new.id
    and seller_id is null
    and status::text not in ('cancelled', 'refunded');

  if v_allocated_quantity + v_public_reservations > new.total_quota then
    raise exception 'Category quota cannot be lower than allocated stock and public reservations';
  end if;

  return new;
end;
$$;

create trigger ticket_tiers_preserve_allocations
before update of total_quota on public.ticket_tiers
for each row execute function public.prevent_quota_below_seller_allocations();

revoke all on function public.prevent_quota_below_seller_allocations()
  from public, anon, authenticated;

create or replace function public.enforce_seller_ticket_allocation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier public.ticket_tiers%rowtype;
  v_allocated_quantity integer;
  v_reserved_quantity integer;
begin
  if new.seller_id is null
    or new.status::text in ('cancelled', 'refunded') then
    return new;
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = new.tier_id
  for update;

  if not found or v_tier.event_id <> new.event_id then
    raise exception 'Ticket category does not belong to the event';
  end if;

  select allocated_quantity
  into v_allocated_quantity
  from public.seller_allocations
  where seller_id = new.seller_id
    and tier_id = new.tier_id;

  if not found then
    raise exception 'Seller has no allocation for this ticket category';
  end if;

  select count(*)::integer
  into v_reserved_quantity
  from public.tickets
  where seller_id = new.seller_id
    and tier_id = new.tier_id
    and id is distinct from new.id
    and status::text not in ('cancelled', 'refunded');

  if v_reserved_quantity >= v_allocated_quantity then
    raise exception 'Seller ticket allocation exhausted';
  end if;

  return new;
end;
$$;

create trigger tickets_enforce_seller_allocation_insert
before insert on public.tickets
for each row execute function public.enforce_seller_ticket_allocation();

create trigger tickets_enforce_seller_allocation_update
before update of seller_id, tier_id, event_id, status on public.tickets
for each row execute function public.enforce_seller_ticket_allocation();

revoke all on function public.enforce_seller_ticket_allocation()
  from public, anon, authenticated;

revoke all on function public.sell_ticket(uuid, uuid, text, text, boolean, text, text)
  from public, anon, authenticated;
revoke all on function public.record_seller_settlement(uuid, numeric, text)
  from public, anon, authenticated;
revoke all on function public.set_seller_cash_policy(numeric, integer, boolean)
  from public, anon, authenticated;
