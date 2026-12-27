alter table public.events
  add column if not exists scan_enabled boolean not null default false;

alter table public.events
  add constraint events_scan_enabled_published_only
  check (not scan_enabled or status = 'published');

alter table public.events enable row level security;

revoke update on table public.events
  from public, anon, authenticated;
revoke select on table public.events
  from public, anon, authenticated;
grant select (
  id,
  name,
  location,
  description,
  starts_at,
  status
) on table public.events
  to anon;
grant select (
  id,
  name,
  location,
  description,
  starts_at,
  status,
  scan_enabled
) on table public.events
  to authenticated;
revoke select on table public.ticket_tiers
  from public, anon;
grant select (
  id,
  event_id,
  name,
  price_usd,
  total_quota,
  sold_count
) on table public.ticket_tiers
  to anon;
grant usage on schema public to anon, authenticated;

drop view public.public_ticket_tier_availability;
create view public.public_ticket_tier_availability
with (security_barrier = true)
as
select
  tier.id,
  tier.event_id,
  tier.name,
  tier.price_usd,
  tier.total_quota,
  tier.sold_count,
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

revoke select on table public.profiles
  from public, anon, authenticated;
revoke select (
  points_balance,
  points_debt,
  max_unsettled_cash,
  unsettled_cash,
  cash_ticket_limit
) on table public.profiles
  from authenticated;
grant select (
  id,
  role,
  is_active,
  display_name,
  phone
) on table public.profiles
  to authenticated;

drop policy if exists "Sellers read own tickets"
  on public.tickets;
create policy "Sellers read own tickets"
on public.tickets
for select
to authenticated
using (
  seller_id = auth.uid()
  and public.has_profile_role('vendeur')
);

drop policy if exists "Verifiers and admins read tickets"
  on public.tickets;

drop policy if exists "Sellers read own point transactions"
  on public.point_transactions;
create policy "Sellers read own point transactions"
on public.point_transactions
for select
to authenticated
using (
  seller_id = auth.uid()
  and public.has_profile_role('vendeur')
);

drop policy if exists "Sellers read own allocations"
  on public.seller_allocations;
create policy "Sellers read own allocations"
on public.seller_allocations
for select
to authenticated
using (
  (
    seller_id = auth.uid()
    and public.has_profile_role('vendeur')
  )
  or public.is_admin()
);

drop policy if exists "Owners and admins read payment attempts"
  on public.payment_attempts;
create policy "Owners and admins read payment attempts"
on public.payment_attempts
for select
to authenticated
using (
  (
    seller_id = auth.uid()
    and public.has_profile_role('vendeur')
  )
  or public.is_admin()
);

alter table public.tickets enable row level security;
alter table public.point_transactions enable row level security;
alter table public.seller_allocations enable row level security;
alter table public.payment_attempts enable row level security;

create or replace function public.close_scan_for_unpublished_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status <> 'published' then
    new.scan_enabled := false;
  end if;

  return new;
end;
$$;

revoke all on function public.close_scan_for_unpublished_event()
  from public, anon, authenticated, service_role;

drop trigger if exists close_scan_for_unpublished_event
  on public.events;
create trigger close_scan_for_unpublished_event
before insert or update on public.events
for each row execute function public.close_scan_for_unpublished_event();

create or replace function public.audit_event_scan_state_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.scan_enabled is distinct from new.scan_enabled then
    insert into public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    values (
      auth.uid(),
      case
        when new.scan_enabled then 'event_scan_opened'
        else 'event_scan_closed'
      end,
      'event',
      new.id,
      jsonb_build_object(
        'event_name', new.name,
        'scan_enabled_before', old.scan_enabled,
        'scan_enabled_after', new.scan_enabled,
        'event_status', new.status
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function public.audit_event_scan_state_change()
  from public, anon, authenticated, service_role;

drop trigger if exists audit_event_scan_state_change
  on public.events;
create trigger audit_event_scan_state_change
after update on public.events
for each row
when (old.scan_enabled is distinct from new.scan_enabled)
execute function public.audit_event_scan_state_change();

create or replace function public.admin_set_event_scan_enabled(
  p_event_id uuid,
  p_scan_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_event public.events%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_event_id is null or p_scan_enabled is null then
    raise exception 'Event and scan state are required';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for share;

  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  select *
  into v_event
  from public.events
  where id = p_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  if p_scan_enabled and v_event.status <> 'published' then
    raise exception 'Only published events can open ticket scanning';
  end if;

  if v_event.scan_enabled is distinct from p_scan_enabled then
    update public.events
    set scan_enabled = p_scan_enabled,
        updated_at = timezone('utc', now())
    where id = v_event.id;
  end if;

  return p_scan_enabled;
end;
$$;

revoke all on function public.admin_set_event_scan_enabled(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_event_scan_enabled(uuid, boolean)
  to authenticated;

revoke all on function public.resolve_ticket_for_scan(text)
  from public, anon, authenticated, service_role;
drop function if exists public.resolve_ticket_for_scan(text);

revoke all on function public.verify_ticket(text)
  from public, anon, authenticated, service_role;
drop function if exists public.verify_ticket(text);

create function public.verify_ticket(p_input text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_verifier public.profiles%rowtype;
  v_ticket public.tickets%rowtype;
  v_event public.events%rowtype;
  v_attempt public.payment_attempts%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_lookup text;
  v_qr_token text;
  v_events jsonb;
  v_is_ticket_code boolean := false;
  v_scan_open boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_verifier
  from public.profiles
  where id = auth.uid()
  for share;

  if not found or not v_verifier.is_active
    or v_verifier.role not in ('verificateur', 'admin') then
    raise exception 'Active verifier or admin role required';
  end if;

  if nullif(trim(p_input), '') is null then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'event_id', event.id,
          'event_name', event.name,
          'scan_enabled', event.scan_enabled
        )
        order by event.starts_at nulls last, event.name
      ),
      '[]'::jsonb
    )
    into v_events
    from public.events event
    where event.status = 'published';

    return jsonb_build_object(
      'outcome', 'scan_status',
      'events', v_events
    );
  end if;

  v_lookup := trim(p_input);

  if v_lookup ~* '^https?://' then
    v_qr_token := substring(v_lookup from '[?&]token=([^&#]+)');
    if v_qr_token is null then
      return jsonb_build_object('outcome', 'not_found');
    end if;
  elsif upper(v_lookup) like 'AVI-%' then
    v_is_ticket_code := true;
  else
    v_qr_token := v_lookup;
  end if;

  if v_is_ticket_code then
    select *
    into v_ticket
    from public.tickets
    where upper(ticket_code) = upper(v_lookup)
    for update;
  else
    select *
    into v_ticket
    from public.tickets
    where qr_token = v_qr_token
    for update;
  end if;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select *
  into v_event
  from public.events
  where id = v_ticket.event_id
  for share;

  if not found then
    raise exception 'Ticket event not found';
  end if;

  v_scan_open := v_event.scan_enabled and v_event.status = 'published';

  if not v_scan_open then
    return jsonb_build_object(
      'outcome', 'scan_locked',
      'event_id', v_event.id,
      'event_name', v_event.name,
      'scan_enabled', false,
      'ticket_code', v_ticket.ticket_code
    );
  end if;

  if v_ticket.status = 'used' then
    return jsonb_build_object(
      'outcome', 'used',
      'event_id', v_event.id,
      'event_name', v_event.name,
      'scan_enabled', true,
      'ticket_code', v_ticket.ticket_code,
      'status', 'used',
      'used_at', v_ticket.used_at
    );
  end if;

  if v_ticket.status <> 'valid' or not v_ticket.payment_confirmed then
    return jsonb_build_object(
      'outcome', 'invalid',
      'event_id', v_event.id,
      'event_name', v_event.name,
      'scan_enabled', true,
      'ticket_code', v_ticket.ticket_code,
      'status', v_ticket.status
    );
  end if;

  select *
  into v_attempt
  from public.payment_attempts
  where ticket_id = v_ticket.id;

  if not found or v_attempt.status <> 'success' then
    return jsonb_build_object(
      'outcome', 'invalid',
      'event_id', v_event.id,
      'event_name', v_event.name,
      'scan_enabled', true,
      'ticket_code', v_ticket.ticket_code,
      'status', 'invalid_payment'
    );
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_ticket.tier_id;

  if not found
    or v_attempt.event_id <> v_ticket.event_id
    or v_attempt.tier_id <> v_ticket.tier_id
    or v_attempt.seller_id is distinct from v_ticket.seller_id
    or v_attempt.channel <> v_ticket.channel
    or v_attempt.currency <> 'USD'
    or v_attempt.amount_usd <> v_tier.price_usd
    or nullif(trim(v_attempt.reference), '') is null
    or nullif(trim(v_attempt.order_number), '') is null
    or nullif(trim(v_attempt.provider_reference), '') is null then
    return jsonb_build_object(
      'outcome', 'invalid',
      'event_id', v_event.id,
      'event_name', v_event.name,
      'scan_enabled', true,
      'ticket_code', v_ticket.ticket_code,
      'status', 'invalid_payment'
    );
  end if;

  update public.tickets
  set status = 'used',
      verified_by = v_verifier.id,
      used_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  where id = v_ticket.id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_verifier.id,
    'ticket_verified',
    'ticket',
    v_ticket.id,
    jsonb_build_object(
      'previous_status', 'valid',
      'new_status', 'used',
      'event_id', v_event.id,
      'points_credited_to_verifier', false
    )
  );

  return jsonb_build_object(
    'outcome', 'valid',
    'event_id', v_event.id,
    'event_name', v_event.name,
    'scan_enabled', true,
    'ticket_code', v_ticket.ticket_code,
    'status', 'used',
    'used_at', timezone('utc', now())
  );
end;
$$;

revoke all on function public.verify_ticket(text)
  from public, anon, authenticated, service_role;
grant execute on function public.verify_ticket(text)
  to authenticated;
