alter table public.tickets
  add column if not exists channel text not null default 'public';

update public.tickets
set channel = case
  when seller_id is null then 'public'
  else 'seller'
end;

alter table public.tickets
  drop constraint if exists tickets_channel_consistency_check;

alter table public.tickets
  add constraint tickets_channel_consistency_check check (
    (seller_id is null and channel = 'public')
    or (seller_id is not null and channel = 'seller')
  );

alter table public.payment_attempts
  add column if not exists channel text not null default 'public',
  add column if not exists seller_id uuid references public.profiles(id);

update public.payment_attempts attempt
set seller_id = ticket.seller_id,
    channel = case
      when ticket.seller_id is null then 'public'
      else 'seller'
    end
from public.tickets ticket
where ticket.id = attempt.ticket_id;

alter table public.payment_attempts
  drop constraint if exists payment_attempts_status_check,
  drop constraint if exists payment_attempts_channel_consistency_check;

alter table public.payment_attempts
  add constraint payment_attempts_status_check
    check (status in ('pending', 'success', 'failed', 'expired', 'cancelled')),
  add constraint payment_attempts_channel_consistency_check check (
    (seller_id is null and channel = 'public')
    or (seller_id is not null and channel = 'seller')
  );

create index if not exists payment_attempts_seller_id_created_at_idx
  on public.payment_attempts(seller_id, created_at desc)
  where seller_id is not null;

drop policy if exists "Payment attempts server only"
  on public.payment_attempts;
drop policy if exists "Owners and admins read payment attempts"
  on public.payment_attempts;

create policy "Owners and admins read payment attempts"
on public.payment_attempts for select
to authenticated
using (
  seller_id = auth.uid()
  or public.is_admin()
);

revoke all on table public.payment_attempts from public, anon, authenticated;
grant select on table public.payment_attempts to authenticated;
grant all privileges on table public.payment_attempts to service_role;

create or replace view public.public_ticket_tier_availability
with (security_barrier = true)
as
select
  tier.id,
  tier.event_id,
  tier.name,
  tier.price_usd,
  tier.total_quota,
  tier.sold_count,
  seller_stock.allocated_quantity as seller_allocated,
  public_sales.reserved_quantity as public_reserved,
  greatest(
    tier.total_quota
      - seller_stock.allocated_quantity
      - public_sales.reserved_quantity,
    0
  ) as public_remaining
from public.ticket_tiers tier
join public.events event
  on event.id = tier.event_id
  and event.status = 'published'
cross join lateral (
  select coalesce(sum(allocation.allocated_quantity), 0)::integer
    as allocated_quantity
  from public.seller_allocations allocation
  where allocation.tier_id = tier.id
) seller_stock
cross join lateral (
  select count(*)::integer as reserved_quantity
  from public.tickets ticket
  where ticket.tier_id = tier.id
    and ticket.seller_id is null
    and ticket.status::text not in ('cancelled', 'refunded')
) public_sales;

revoke all on table public.public_ticket_tier_availability
  from public, anon, authenticated;
grant select on table public.public_ticket_tier_availability
  to anon, authenticated, service_role;

create or replace function public.initiate_mock_payment(
  p_event_id uuid,
  p_tier_id uuid,
  p_buyer_name text,
  p_buyer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier public.ticket_tiers%rowtype;
  v_event public.events%rowtype;
  v_seller_allocated integer := 0;
  v_public_reserved integer := 0;
  v_reference text;
  v_ticket_id uuid;
  v_ticket_code text;
  v_qr_token text;
  v_attempt_id uuid;
begin
  if nullif(trim(p_buyer_name), '') is null
    or nullif(trim(p_buyer_phone), '') is null then
    raise exception 'Buyer name and phone are required';
  end if;
  if length(trim(p_buyer_name)) > 120
    or length(trim(p_buyer_phone)) > 40 then
    raise exception 'Buyer details exceed the allowed length';
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = p_tier_id
  for update;

  if not found or v_tier.event_id <> p_event_id then
    raise exception 'Ticket category not found for this event';
  end if;

  select *
  into v_event
  from public.events
  where id = p_event_id
  for update;

  if not found or v_event.status <> 'published' then
    raise exception 'Event is not available';
  end if;

  select coalesce(sum(allocated_quantity), 0)::integer
  into v_seller_allocated
  from public.seller_allocations
  where tier_id = p_tier_id;

  select count(*)::integer
  into v_public_reserved
  from public.tickets
  where tier_id = p_tier_id
    and seller_id is null
    and status::text not in ('cancelled', 'refunded');

  if v_seller_allocated + v_public_reserved >= v_tier.total_quota then
    raise exception 'Public ticket quota exhausted';
  end if;

  v_reference := 'MOCK-' || replace(gen_random_uuid()::text, '-', '');
  v_ticket_code :=
    'AVI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_qr_token := replace(gen_random_uuid()::text, '-', '');

  insert into public.tickets (
    event_id,
    tier_id,
    seller_id,
    channel,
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
    null,
    'public',
    v_ticket_code,
    v_qr_token,
    'pending',
    false,
    trim(p_buyer_name),
    trim(p_buyer_phone)
  )
  returning id into v_ticket_id;

  update public.ticket_tiers
  set sold_count = sold_count + 1,
      updated_at = timezone('utc', now())
  where id = p_tier_id;

  insert into public.payment_attempts (
    reference,
    provider,
    channel,
    seller_id,
    event_id,
    tier_id,
    ticket_id,
    buyer_name,
    buyer_phone,
    amount_usd,
    status
  )
  values (
    v_reference,
    'mock',
    'public',
    null,
    p_event_id,
    p_tier_id,
    v_ticket_id,
    trim(p_buyer_name),
    trim(p_buyer_phone),
    v_tier.price_usd,
    'pending'
  )
  returning id into v_attempt_id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    null,
    'payment_initiated',
    'payment_attempt',
    v_attempt_id,
    jsonb_build_object(
      'provider', 'mock',
      'channel', 'public',
      'reference', v_reference,
      'event_id', p_event_id,
      'tier_id', p_tier_id,
      'ticket_id', v_ticket_id
    )
  );

  return jsonb_build_object(
    'reference', v_reference,
    'ticket_id', v_ticket_id,
    'ticket_code', v_ticket_code,
    'amount_usd', v_tier.price_usd,
    'channel', 'public'
  );
end;
$$;

create or replace function public.initiate_mock_seller_payment(
  p_tier_id uuid,
  p_buyer_name text,
  p_buyer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller public.profiles%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_event public.events%rowtype;
  v_allocation integer;
  v_reserved integer;
  v_reference text;
  v_ticket_id uuid;
  v_ticket_code text;
  v_qr_token text;
  v_attempt_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(p_buyer_name), '') is null
    or nullif(trim(p_buyer_phone), '') is null then
    raise exception 'Buyer name and phone are required';
  end if;
  if length(trim(p_buyer_name)) > 120
    or length(trim(p_buyer_phone)) > 40 then
    raise exception 'Buyer details exceed the allowed length';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_seller.is_active or v_seller.role <> 'vendeur' then
    raise exception 'Active seller role required';
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = p_tier_id
  for update;

  if not found then
    raise exception 'Ticket category not found';
  end if;

  select *
  into v_event
  from public.events
  where id = v_tier.event_id
  for update;

  if not found or v_event.status <> 'published' then
    raise exception 'Event is not available';
  end if;

  select allocated_quantity
  into v_allocation
  from public.seller_allocations
  where seller_id = v_seller.id
    and tier_id = v_tier.id
  for update;

  if not found then
    raise exception 'No stock is allocated for this category';
  end if;

  select count(*)::integer
  into v_reserved
  from public.tickets
  where seller_id = v_seller.id
    and tier_id = v_tier.id
    and status::text not in ('cancelled', 'refunded');

  if v_reserved >= v_allocation then
    raise exception 'Seller ticket allocation exhausted';
  end if;

  if v_tier.sold_count >= v_tier.total_quota then
    raise exception 'Ticket quota exhausted';
  end if;

  v_reference := 'MOCK-' || replace(gen_random_uuid()::text, '-', '');
  v_ticket_code :=
    'AVI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_qr_token := replace(gen_random_uuid()::text, '-', '');

  insert into public.tickets (
    event_id,
    tier_id,
    seller_id,
    channel,
    ticket_code,
    qr_token,
    status,
    payment_confirmed,
    buyer_name,
    buyer_phone
  )
  values (
    v_tier.event_id,
    v_tier.id,
    v_seller.id,
    'seller',
    v_ticket_code,
    v_qr_token,
    'pending',
    false,
    trim(p_buyer_name),
    trim(p_buyer_phone)
  )
  returning id into v_ticket_id;

  update public.ticket_tiers
  set sold_count = sold_count + 1,
      updated_at = timezone('utc', now())
  where id = v_tier.id;

  insert into public.payment_attempts (
    reference,
    provider,
    channel,
    seller_id,
    event_id,
    tier_id,
    ticket_id,
    buyer_name,
    buyer_phone,
    amount_usd,
    status
  )
  values (
    v_reference,
    'mock',
    'seller',
    v_seller.id,
    v_tier.event_id,
    v_tier.id,
    v_ticket_id,
    trim(p_buyer_name),
    trim(p_buyer_phone),
    v_tier.price_usd,
    'pending'
  )
  returning id into v_attempt_id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_seller.id,
    'payment_initiated',
    'payment_attempt',
    v_attempt_id,
    jsonb_build_object(
      'provider', 'mock',
      'channel', 'seller',
      'reference', v_reference,
      'event_id', v_tier.event_id,
      'tier_id', v_tier.id,
      'ticket_id', v_ticket_id
    )
  );

  return jsonb_build_object(
    'reference', v_reference,
    'ticket_id', v_ticket_id,
    'ticket_code', v_ticket_code,
    'amount_usd', v_tier.price_usd,
    'channel', 'seller'
  );
end;
$$;

create or replace function public.confirm_mock_payment(
  p_reference text,
  p_outcome text,
  p_webhook boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.payment_attempts%rowtype;
  v_ticket public.tickets%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_seller public.profiles%rowtype;
begin
  if p_outcome is null
    or p_outcome not in ('success', 'failed', 'expired', 'cancelled') then
    raise exception 'Invalid payment outcome';
  end if;

  if nullif(trim(p_reference), '') is null then
    raise exception 'Payment reference is required';
  end if;

  select *
  into v_attempt
  from public.payment_attempts
  where reference = trim(p_reference)
  for update;

  if not found then
    raise exception 'Payment reference not found';
  end if;

  if v_attempt.provider <> 'mock' then
    raise exception 'Only mock payment attempts can be simulated';
  end if;

  if v_attempt.status <> 'pending' then
    return jsonb_build_object(
      'idempotent', true,
      'status', v_attempt.status,
      'ticket_id', v_attempt.ticket_id,
      'reference', v_attempt.reference
    );
  end if;

  select *
  into v_ticket
  from public.tickets
  where id = v_attempt.ticket_id
  for update;

  if not found then
    raise exception 'Payment ticket not found';
  end if;

  if v_ticket.status <> 'pending' or v_ticket.payment_confirmed then
    raise exception 'Payment ticket is not awaiting confirmation';
  end if;

  if v_ticket.seller_id is not null then
    select *
    into v_seller
    from public.profiles
    where id = v_ticket.seller_id
    for update;
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_attempt.tier_id
  for update;

  if not found then
    raise exception 'Ticket category not found';
  end if;

  update public.payment_attempts
  set status = p_outcome,
      confirmed_at = timezone('utc', now()),
      provider_payload = provider_payload || jsonb_build_object(
        'outcome', p_outcome,
        'webhook', p_webhook
      ),
      updated_at = timezone('utc', now())
  where id = v_attempt.id;

  if p_outcome = 'success' then
    update public.tickets
    set status = 'valid',
        payment_confirmed = true,
        updated_at = timezone('utc', now())
    where id = v_ticket.id;

    if v_ticket.seller_id is not null
      and v_seller.role = 'vendeur' then
      perform public.credit_confirmed_sale_points(v_ticket.id);
    end if;

    insert into public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    values (
      null,
      'payment_confirmed',
      'payment_attempt',
      v_attempt.id,
      jsonb_build_object(
        'provider', 'mock',
        'channel', v_attempt.channel,
        'reference', v_attempt.reference,
        'ticket_id', v_ticket.id,
        'webhook', p_webhook
      )
    );
  else
    update public.tickets
    set status = 'cancelled',
        payment_confirmed = false,
        updated_at = timezone('utc', now())
    where id = v_ticket.id;

    update public.ticket_tiers
    set sold_count = greatest(sold_count - 1, 0),
        updated_at = timezone('utc', now())
    where id = v_tier.id;

    insert into public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    values (
      null,
      'payment_terminal_failure',
      'payment_attempt',
      v_attempt.id,
      jsonb_build_object(
        'provider', 'mock',
        'channel', v_attempt.channel,
        'reference', v_attempt.reference,
        'ticket_id', v_ticket.id,
        'outcome', p_outcome,
        'webhook', p_webhook
      )
    );
  end if;

  return jsonb_build_object(
    'idempotent', false,
    'status', p_outcome,
    'ticket_id', v_ticket.id,
    'reference', v_attempt.reference
  );
end;
$$;

revoke all on function public.initiate_mock_payment(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.initiate_mock_payment(uuid, uuid, text, text)
  to service_role;

revoke all on function public.initiate_mock_seller_payment(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.initiate_mock_seller_payment(uuid, text, text)
  to authenticated;

revoke all on function public.confirm_mock_payment(text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.confirm_mock_payment(text, text, boolean)
  to service_role;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'payment_attempts'
  ) then
    alter publication supabase_realtime add table public.payment_attempts;
  end if;
end;
$$;

alter table public.payment_attempts replica identity full;
