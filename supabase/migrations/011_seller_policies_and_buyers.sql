alter table public.profiles
  add column if not exists cash_ticket_limit integer not null default 10
  constraint profiles_cash_ticket_limit_nonnegative check (cash_ticket_limit >= 0);

create table if not exists public.seller_cash_policy (
  id boolean primary key default true
    constraint seller_cash_policy_singleton check (id),
  default_max_unsettled_cash numeric(12, 2) not null default 100
    check (default_max_unsettled_cash >= 0),
  default_cash_ticket_limit integer not null default 10
    check (default_cash_ticket_limit >= 0),
  updated_at timestamptz not null default timezone('utc', now()),
  updated_by uuid references public.profiles(id)
);

insert into public.seller_cash_policy (
  id,
  default_max_unsettled_cash,
  default_cash_ticket_limit
)
values (true, 100, 10)
on conflict (id) do nothing;

alter table public.seller_cash_policy enable row level security;

drop policy if exists "Admins read seller cash policy" on public.seller_cash_policy;
create policy "Admins read seller cash policy"
on public.seller_cash_policy for select
to authenticated
using (public.is_admin());

drop policy if exists "Admins manage seller cash policy" on public.seller_cash_policy;
create policy "Admins manage seller cash policy"
on public.seller_cash_policy for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

grant usage on schema public to anon, authenticated, service_role;
grant select on table public.seller_cash_policy to authenticated;
grant all privileges on table public.seller_cash_policy to service_role;

do $$
declare
  v_policy public.seller_cash_policy%rowtype;
begin
  select * into v_policy
  from public.seller_cash_policy
  where id = true
  limit 1;

  update public.profiles
  set max_unsettled_cash = v_policy.default_max_unsettled_cash,
      cash_ticket_limit = v_policy.default_cash_ticket_limit,
      updated_at = timezone('utc', now())
  where role = 'vendeur'
    and (max_unsettled_cash = 0 or cash_ticket_limit = 0);
end;
$$;

drop function if exists public.sell_ticket(uuid, uuid, text, text, boolean);
drop function if exists public.sell_ticket(uuid, uuid, text, text, boolean, text, text);

create or replace function public.sell_ticket(
  p_event_id uuid,
  p_tier_id uuid,
  p_ticket_code text,
  p_qr_token text,
  p_payment_confirmed boolean default true,
  p_buyer_name text default null,
  p_buyer_phone text default null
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
  v_pending_cash_tickets integer;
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
    select count(*)
    into v_pending_cash_tickets
    from public.tickets
    where seller_id = v_seller.id
      and status = 'pending'
      and not payment_confirmed;

    if v_pending_cash_tickets >= v_seller.cash_ticket_limit then
      raise exception 'Seller cash ticket limit reached';
    end if;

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
    buyer_name,
    buyer_phone
  )
  values (
    p_event_id,
    p_tier_id,
    v_seller.id,
    trim(p_ticket_code),
    trim(p_qr_token),
    v_status,
    p_payment_confirmed,
    nullif(trim(p_buyer_name), ''),
    nullif(trim(p_buyer_phone), '')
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
      'Points credited for confirmed physical ticket sale',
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
      'status', v_status,
      'channel', 'physical'
    )
  );

  return v_ticket_id;
end;
$$;

revoke all on function public.sell_ticket(uuid, uuid, text, text, boolean, text, text) from public, anon;
grant execute on function public.sell_ticket(uuid, uuid, text, text, boolean, text, text) to authenticated;

drop function if exists public.record_seller_settlement(uuid, numeric, text);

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
  v_new_settled numeric(12, 2);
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

  if nullif(trim(p_reason), '') is null then
    raise exception 'A reason is required';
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
    trim(p_reason),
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
    v_new_settled := v_ticket.settled_amount + v_allocation;

    update public.tickets
    set settled_amount = v_new_settled,
        status = case
          when v_new_settled >= v_ticket.price_usd then 'valid'::public.ticket_status
          else status
        end,
        payment_confirmed = case
          when v_new_settled >= v_ticket.price_usd then true
          else payment_confirmed
        end,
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

    if v_new_settled >= v_ticket.price_usd then
      perform public.credit_confirmed_sale_points(v_ticket.id);
    end if;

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
      'reason', trim(p_reason)
    )
  );

  return v_settlement_id;
end;
$$;

revoke all on function public.record_seller_settlement(uuid, numeric, text) from public, anon;
grant execute on function public.record_seller_settlement(uuid, numeric, text) to authenticated;

create or replace function public.set_seller_cash_policy(
  p_default_max_unsettled_cash numeric,
  p_default_cash_ticket_limit integer,
  p_apply_to_existing_sellers boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.profiles%rowtype;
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

  if p_default_max_unsettled_cash is null
    or p_default_max_unsettled_cash < 0 then
    raise exception 'Default cash limit must be positive or zero';
  end if;

  if p_default_cash_ticket_limit is null
    or p_default_cash_ticket_limit < 0 then
    raise exception 'Default ticket limit must be positive or zero';
  end if;

  update public.seller_cash_policy
  set default_max_unsettled_cash = p_default_max_unsettled_cash,
      default_cash_ticket_limit = p_default_cash_ticket_limit,
      updated_at = timezone('utc', now()),
      updated_by = v_admin.id
  where id = true;

  if p_apply_to_existing_sellers then
    update public.profiles
    set max_unsettled_cash = p_default_max_unsettled_cash,
        cash_ticket_limit = p_default_cash_ticket_limit,
        updated_at = timezone('utc', now())
    where role = 'vendeur';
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
    'seller_cash_policy_updated',
    'seller_cash_policy',
    null,
    jsonb_build_object(
      'default_max_unsettled_cash', p_default_max_unsettled_cash,
      'default_cash_ticket_limit', p_default_cash_ticket_limit,
      'apply_to_existing_sellers', p_apply_to_existing_sellers
    )
  );

  return true;
end;
$$;

revoke all on function public.set_seller_cash_policy(numeric, integer, boolean) from public, anon;
grant execute on function public.set_seller_cash_policy(numeric, integer, boolean) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'tickets'
  ) then
    alter publication supabase_realtime add table public.tickets;
  end if;
end;
$$;
