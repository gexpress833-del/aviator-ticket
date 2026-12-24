alter table public.profiles
  add column if not exists unsettled_cash numeric(12, 2) not null default 0
  constraint profiles_unsettled_cash_nonnegative check (unsettled_cash >= 0);

alter table public.tickets
  add column if not exists settled_amount numeric(12, 2) not null default 0
  constraint tickets_settled_amount_nonnegative check (settled_amount >= 0);

create table if not exists public.seller_settlements (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  amount_usd numeric(12, 2) not null
    check (amount_usd > 0),
  reason text,
  recorded_by uuid not null references public.profiles(id),
  settled_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.seller_settlement_items (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.seller_settlements(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id),
  seller_id uuid not null references public.profiles(id),
  amount_usd numeric(12, 2) not null
    check (amount_usd > 0),
  created_at timestamptz not null default timezone('utc', now()),
  unique (settlement_id, ticket_id)
);

with pending_totals as (
  select
    t.seller_id,
    coalesce(sum(tt.price_usd - t.settled_amount), 0)::numeric(12, 2) as unsettled
  from public.tickets t
  join public.ticket_tiers tt on tt.id = t.tier_id
  where t.status = 'pending'
    and not t.payment_confirmed
  group by t.seller_id
)
update public.profiles p
set unsettled_cash = pending_totals.unsettled,
    updated_at = timezone('utc', now())
from pending_totals
where p.id = pending_totals.seller_id;

alter table public.seller_settlements enable row level security;
alter table public.seller_settlement_items enable row level security;

drop policy if exists "Sellers read own settlements" on public.seller_settlements;
create policy "Sellers read own settlements"
on public.seller_settlements for select
to authenticated
using (
  seller_id = auth.uid()
  or public.is_admin()
);

drop policy if exists "Admins manage settlements" on public.seller_settlements;
create policy "Admins manage settlements"
on public.seller_settlements for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Sellers read own settlement items" on public.seller_settlement_items;
create policy "Sellers read own settlement items"
on public.seller_settlement_items for select
to authenticated
using (
  seller_id = auth.uid()
  or public.is_admin()
);

drop policy if exists "Admins manage settlement items" on public.seller_settlement_items;
create policy "Admins manage settlement items"
on public.seller_settlement_items for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

grant usage on schema public to anon, authenticated, service_role;

grant select on table public.seller_settlements to authenticated;
grant select on table public.seller_settlement_items to authenticated;

grant all privileges on table public.seller_settlements to service_role;
grant all privileges on table public.seller_settlement_items to service_role;

create or replace function public.sell_ticket(
  p_event_id uuid,
  p_tier_id uuid,
  p_ticket_code text,
  p_qr_token text,
  p_payment_confirmed boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller public.profiles%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_event public.events%rowtype;
  v_ticket_id uuid;
  v_status public.ticket_status;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_seller.is_active
    or v_seller.role <> 'vendeur' then
    raise exception 'Active seller role required';
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = p_tier_id
  for update;

  if not found then
    raise exception 'Ticket tier not found';
  end if;

  if v_tier.event_id <> p_event_id then
    raise exception 'Tier does not belong to event';
  end if;

  select *
  into v_event
  from public.events
  where id = p_event_id
  for update;

  if not found or v_event.status <> 'published' then
    raise exception 'Event is not available for sale';
  end if;

  if v_tier.sold_count >= v_tier.total_quota then
    raise exception 'Ticket quota exhausted';
  end if;

  if nullif(trim(p_ticket_code), '') is null
    or nullif(trim(p_qr_token), '') is null then
    raise exception 'Ticket code and QR token are required';
  end if;

  if not p_payment_confirmed then
    if v_seller.unsettled_cash + v_tier.price_usd
      > v_seller.max_unsettled_cash then
      raise exception 'Seller unsettled cash limit exceeded';
    end if;
    v_status := 'pending';
  else
    v_status := 'valid';
  end if;

  insert into public.tickets (
    event_id,
    tier_id,
    seller_id,
    ticket_code,
    qr_token,
    status,
    payment_confirmed,
    settled_amount
  )
  values (
    p_event_id,
    p_tier_id,
    v_seller.id,
    trim(p_ticket_code),
    trim(p_qr_token),
    v_status,
    p_payment_confirmed,
    case when p_payment_confirmed then v_tier.price_usd else 0 end
  )
  returning id into v_ticket_id;

  update public.ticket_tiers
  set sold_count = sold_count + 1,
      updated_at = timezone('utc', now())
  where id = p_tier_id;

  if not p_payment_confirmed then
    update public.profiles
    set unsettled_cash = unsettled_cash + v_tier.price_usd,
        updated_at = timezone('utc', now())
    where id = v_seller.id;
  end if;

  if p_payment_confirmed and v_tier.seller_points > 0 then
    update public.profiles
    set points_balance = points_balance + v_tier.seller_points,
        updated_at = timezone('utc', now())
    where id = v_seller.id
    returning points_balance into v_seller.points_balance;

    insert into public.point_transactions (
      seller_id,
      ticket_id,
      type,
      points,
      balance_after,
      reason,
      created_by
    )
    values (
      v_seller.id,
      v_ticket_id,
      'sale_reward',
      v_tier.seller_points,
      v_seller.points_balance,
      'Points credited for confirmed ticket sale',
      v_seller.id
    );
  end if;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_seller.id,
    'ticket_sold',
    'ticket',
    v_ticket_id,
    jsonb_build_object(
      'event_id', p_event_id,
      'tier_id', p_tier_id,
      'payment_confirmed', p_payment_confirmed,
      'status', v_status
    )
  );

  return v_ticket_id;
end;
$$;

revoke all on function public.sell_ticket(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.sell_ticket(uuid, uuid, text, text, boolean) to authenticated;

create or replace function public.record_seller_settlement(
  p_seller_id uuid,
  p_amount_usd numeric,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.profiles%rowtype;
  v_seller public.profiles%rowtype;
  v_settlement_id uuid;
  v_remaining numeric(12, 2);
  v_ticket record;
  v_allocation numeric(12, 2);
  v_ticket_outstanding numeric(12, 2);
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_admin.is_active
    or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  if p_amount_usd is null or p_amount_usd <= 0 then
    raise exception 'Settlement amount must be greater than zero';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = p_seller_id
  for update;

  if not found or v_seller.role <> 'vendeur' then
    raise exception 'Seller not found';
  end if;

  if p_amount_usd > v_seller.unsettled_cash then
    raise exception 'Settlement amount exceeds unsettled cash';
  end if;

  insert into public.seller_settlements (
    seller_id,
    amount_usd,
    reason,
    recorded_by
  )
  values (
    p_seller_id,
    p_amount_usd,
    nullif(trim(p_reason), ''),
    v_admin.id
  )
  returning id into v_settlement_id;

  v_remaining := p_amount_usd;

  for v_ticket in
    select t.id, tt.price_usd, t.settled_amount
    from public.tickets t
    join public.ticket_tiers tt on tt.id = t.tier_id
    where t.seller_id = p_seller_id
      and t.status = 'pending'
      and not t.payment_confirmed
      and t.settled_amount < tt.price_usd
    order by t.created_at, t.id
    for update of t
  loop
    exit when v_remaining <= 0;

    v_ticket_outstanding := v_ticket.price_usd - v_ticket.settled_amount;
    v_allocation := least(v_remaining, v_ticket_outstanding);

    update public.tickets
    set settled_amount = settled_amount + v_allocation,
        updated_at = timezone('utc', now())
    where id = v_ticket.id;

    insert into public.seller_settlement_items (
      settlement_id,
      ticket_id,
      seller_id,
      amount_usd
    )
    values (
      v_settlement_id,
      v_ticket.id,
      p_seller_id,
      v_allocation
    );

    v_remaining := v_remaining - v_allocation;
  end loop;

  update public.profiles
  set unsettled_cash = greatest(unsettled_cash - p_amount_usd, 0),
      updated_at = timezone('utc', now())
  where id = p_seller_id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_admin.id,
    'seller_cash_settlement',
    'seller',
    p_seller_id,
    jsonb_build_object(
      'settlement_id', v_settlement_id,
      'amount_usd', p_amount_usd,
      'reason', nullif(trim(p_reason), '')
    )
  );

  return v_settlement_id;
end;
$$;

revoke all on function public.record_seller_settlement(uuid, numeric, text) from public, anon;
grant execute on function public.record_seller_settlement(uuid, numeric, text) to authenticated;
