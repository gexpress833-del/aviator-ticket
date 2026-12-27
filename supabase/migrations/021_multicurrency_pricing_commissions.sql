drop view if exists public.public_ticket_tier_availability;
drop view if exists public.seller_allocation_inventory;
drop trigger if exists payment_attempts_success_requires_active_ticket
  on public.payment_attempts;

alter table public.ticket_tiers
  alter column price_usd type numeric(18, 2)
    using price_usd::numeric(18, 2),
  add column price_cdf numeric(18, 2) not null default 0
    check (price_cdf >= 0),
  add column seller_markup_usd numeric(18, 2) not null default 0
    check (seller_markup_usd >= 0),
  add column seller_markup_cdf numeric(18, 2) not null default 0
    check (seller_markup_cdf >= 0),
  add column seller_commission_type text not null default 'percent'
    check (seller_commission_type in ('percent', 'fixed')),
  add column seller_commission_rate_pct numeric(5, 2) not null default 70
    check (seller_commission_rate_pct between 0 and 100),
  add column seller_commission_fixed_usd numeric(18, 2) not null default 0
    check (seller_commission_fixed_usd >= 0),
  add column seller_commission_fixed_cdf numeric(18, 2) not null default 0
    check (seller_commission_fixed_cdf >= 0),
  add constraint ticket_tiers_fixed_commission_within_markup_check check (
    seller_commission_fixed_usd <= seller_markup_usd
    and seller_commission_fixed_cdf <= seller_markup_cdf
  );

alter table public.tickets
  add column currency text not null default 'USD'
    check (currency in ('USD', 'CDF')),
  add column base_price numeric(18, 2),
  add column seller_markup numeric(18, 2),
  add column total_price numeric(18, 2),
  add column seller_commission_amount numeric(18, 2),
  add column platform_share_amount numeric(18, 2),
  add column commission_rule_snapshot jsonb;

alter table public.payment_attempts
  alter column amount_usd type numeric(18, 2)
    using amount_usd::numeric(18, 2),
  add column base_price numeric(18, 2),
  add column seller_markup numeric(18, 2),
  add column total_price numeric(18, 2),
  add column seller_commission_amount numeric(18, 2),
  add column platform_share_amount numeric(18, 2),
  add column commission_rule_snapshot jsonb;

update public.tickets ticket
set base_price = tier.price_usd,
    seller_markup = 0,
    total_price = tier.price_usd,
    seller_commission_amount = 0,
    platform_share_amount = 0,
    commission_rule_snapshot = jsonb_build_object(
      'source', 'legacy',
      'commission_type', 'percent',
      'seller_commission_rate_pct', 0
    )
from public.ticket_tiers tier
where tier.id = ticket.tier_id;

update public.tickets ticket
set base_price = attempt.amount_usd,
      total_price = attempt.amount_usd
from public.payment_attempts attempt
where attempt.ticket_id = ticket.id;

update public.payment_attempts attempt
set base_price = attempt.amount_usd,
    seller_markup = 0,
    total_price = attempt.amount_usd,
    seller_commission_amount = 0,
    platform_share_amount = 0,
    commission_rule_snapshot = jsonb_build_object(
      'source', 'legacy',
      'commission_type', 'percent',
      'seller_commission_rate_pct', 0
    );

alter table public.tickets
  alter column base_price set not null,
  alter column seller_markup set not null,
  alter column total_price set not null,
  alter column seller_commission_amount set not null,
  alter column platform_share_amount set not null,
  alter column commission_rule_snapshot set not null,
  add constraint tickets_financial_snapshot_nonnegative_check check (
    base_price >= 0
    and seller_markup >= 0
    and total_price >= 0
    and seller_commission_amount >= 0
    and platform_share_amount >= 0
  ),
  add constraint tickets_financial_snapshot_balanced_check check (
    total_price = base_price + seller_markup
    and seller_commission_amount + platform_share_amount = seller_markup
  ),
  add constraint tickets_financial_snapshot_json_object_check
    check (jsonb_typeof(commission_rule_snapshot) = 'object');

alter table public.payment_attempts
  drop constraint if exists payment_attempts_currency_check,
  alter column base_price set not null,
  alter column seller_markup set not null,
  alter column total_price set not null,
  alter column seller_commission_amount set not null,
  alter column platform_share_amount set not null,
  alter column commission_rule_snapshot set not null,
  add constraint payment_attempts_currency_check
    check (currency in ('USD', 'CDF')),
  add constraint payment_attempts_financial_snapshot_nonnegative_check check (
    base_price >= 0
    and seller_markup >= 0
    and total_price > 0
    and seller_commission_amount >= 0
    and platform_share_amount >= 0
  ),
  add constraint payment_attempts_financial_snapshot_balanced_check check (
    total_price = base_price + seller_markup
    and seller_commission_amount + platform_share_amount = seller_markup
    and amount_usd = total_price
  ),
  add constraint payment_attempts_financial_snapshot_json_object_check
    check (jsonb_typeof(commission_rule_snapshot) = 'object');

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
  greatest(
    tier.total_quota
      - seller_stock.allocated_quantity
      - public_sales.reserved_quantity,
    0
  ) as public_remaining,
  tier.price_cdf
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
  tier.price_cdf,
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
  tier.price_cdf,
  allocation.allocated_quantity;

revoke all on table public.seller_allocation_inventory
  from public, anon, authenticated;
grant select on public.seller_allocation_inventory
  to authenticated, service_role;

revoke all on function public.initiate_mock_payment(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.initiate_mock_seller_payment(uuid, text, text)
  from public, anon, authenticated, service_role;

revoke select on table public.ticket_tiers
  from public, anon, authenticated;
grant select (
  id,
  event_id,
  name,
  price_usd,
  price_cdf,
  total_quota,
  sold_count
) on table public.ticket_tiers
  to anon;
grant select (
  id,
  event_id,
  name,
  price_usd,
  price_cdf,
  total_quota,
  sold_count,
  seller_markup_usd,
  seller_markup_cdf,
  seller_commission_type,
  seller_commission_rate_pct,
  seller_commission_fixed_usd,
  seller_commission_fixed_cdf,
  created_at,
  updated_at
) on table public.ticket_tiers
  to authenticated;

revoke select on table public.payment_attempts
  from public, anon, authenticated;
grant select (
  id,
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
  status,
  provider_payload,
  confirmed_at,
  created_at,
  updated_at,
  order_number,
  provider_reference,
  currency,
  late_success_at,
  late_success_provider_reference,
  late_success_payload,
  base_price,
  seller_markup,
  total_price,
  seller_commission_amount,
  commission_rule_snapshot
) on table public.payment_attempts
  to authenticated;

revoke select on table public.tickets
  from public, anon, authenticated;
grant select (
  id,
  event_id,
  tier_id,
  seller_id,
  channel,
  ticket_code,
  qr_token,
  status,
  payment_confirmed,
  buyer_name,
  buyer_phone,
  verified_by,
  used_at,
  created_at,
  updated_at,
  currency,
  base_price,
  seller_markup,
  total_price,
  seller_commission_amount
) on table public.tickets
  to authenticated;

revoke select on table public.point_transactions
  from public, anon, authenticated;
revoke all on function public.pay_seller_points(uuid, numeric, text)
  from public, anon, authenticated, service_role;
revoke all on function public.adjust_seller_points(uuid, numeric, text)
  from public, anon, authenticated, service_role;
drop trigger if exists reverse_ticket_points_on_cancellation
  on public.tickets;

create or replace function public.prevent_financial_snapshot_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if row(
    new.currency,
    new.base_price,
    new.seller_markup,
    new.total_price,
    new.seller_commission_amount,
    new.platform_share_amount,
    new.commission_rule_snapshot
  ) is distinct from row(
    old.currency,
    old.base_price,
    old.seller_markup,
    old.total_price,
    old.seller_commission_amount,
    old.platform_share_amount,
    old.commission_rule_snapshot
  ) then
    raise exception 'Financial sale snapshots are immutable';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_financial_snapshot_mutation()
  from public, anon, authenticated, service_role;

create trigger tickets_financial_snapshot_immutable
before update on public.tickets
for each row execute function public.prevent_financial_snapshot_mutation();

create trigger payment_attempts_financial_snapshot_immutable
before update on public.payment_attempts
for each row execute function public.prevent_financial_snapshot_mutation();

create or replace function public.require_confirmed_payment_for_ticket_activation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status::text in ('valid', 'used') or new.payment_confirmed then
    if new.status::text not in ('valid', 'used')
      or not new.payment_confirmed
      or not exists (
        select 1
        from public.payment_attempts attempt
        where attempt.ticket_id = new.id
          and attempt.status = 'success'
          and attempt.event_id = new.event_id
          and attempt.tier_id = new.tier_id
          and attempt.seller_id is not distinct from new.seller_id
          and attempt.channel = new.channel
          and attempt.currency = new.currency
          and attempt.base_price = new.base_price
          and attempt.seller_markup = new.seller_markup
          and attempt.total_price = new.total_price
          and attempt.seller_commission_amount = new.seller_commission_amount
          and attempt.platform_share_amount = new.platform_share_amount
          and attempt.commission_rule_snapshot = new.commission_rule_snapshot
          and attempt.amount_usd = new.total_price
          and attempt.currency in ('USD', 'CDF')
          and new.total_price = new.base_price + new.seller_markup
          and new.seller_commission_amount + new.platform_share_amount
            = new.seller_markup
          and nullif(trim(attempt.reference), '') is not null
          and nullif(trim(attempt.order_number), '') is not null
          and nullif(trim(attempt.provider_reference), '') is not null
      ) then
      raise exception
        'Ticket activation requires its matching confirmed payment and immutable financial snapshot';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.require_active_ticket_for_successful_payment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'success'
    and not exists (
      select 1
      from public.tickets ticket
      where ticket.id = new.ticket_id
        and ticket.status::text in ('valid', 'used')
        and ticket.payment_confirmed
        and ticket.event_id = new.event_id
        and ticket.tier_id = new.tier_id
        and ticket.seller_id is not distinct from new.seller_id
        and ticket.channel = new.channel
        and ticket.currency = new.currency
        and ticket.base_price = new.base_price
        and ticket.seller_markup = new.seller_markup
        and ticket.total_price = new.total_price
        and ticket.seller_commission_amount = new.seller_commission_amount
        and ticket.platform_share_amount = new.platform_share_amount
        and ticket.commission_rule_snapshot = new.commission_rule_snapshot
        and new.amount_usd = new.total_price
        and new.currency in ('USD', 'CDF')
        and new.total_price = new.base_price + new.seller_markup
        and new.seller_commission_amount + new.platform_share_amount
          = new.seller_markup
        and nullif(trim(new.reference), '') is not null
        and nullif(trim(new.order_number), '') is not null
        and nullif(trim(new.provider_reference), '') is not null
    ) then
    raise exception
      'Successful payment must match the activated ticket financial snapshot';
  end if;

  return new;
end;
$$;

drop trigger if exists payment_attempts_success_requires_active_ticket
  on public.payment_attempts;
create constraint trigger payment_attempts_success_requires_active_ticket
after insert or update on public.payment_attempts
deferrable initially deferred
for each row execute function public.require_active_ticket_for_successful_payment();

revoke all on function public.require_active_ticket_for_successful_payment()
  from public, anon, authenticated, service_role;

create or replace function public.private_initiate_multicurrency_mock_payment(
  p_event_id uuid,
  p_tier_id uuid,
  p_currency text,
  p_buyer_name text,
  p_buyer_phone text,
  p_seller_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier public.ticket_tiers%rowtype;
  v_event public.events%rowtype;
  v_seller_allocation integer;
  v_reserved integer;
  v_seller_allocated integer;
  v_public_reserved integer;
  v_base_price numeric(18, 2);
  v_seller_markup numeric(18, 2);
  v_total_price numeric(18, 2);
  v_seller_commission numeric(18, 2);
  v_platform_share numeric(18, 2);
  v_commission_rule jsonb;
  v_reference text;
  v_ticket_id uuid;
  v_ticket_code text;
  v_qr_token text;
  v_attempt_id uuid;
  v_channel text;
begin
  if p_currency is null or p_currency not in ('USD', 'CDF') then
    raise exception 'Currency must be USD or CDF';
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

  if p_currency = 'USD' then
    v_base_price := v_tier.price_usd;
  else
    v_base_price := v_tier.price_cdf;
  end if;

  if v_base_price <= 0 then
    raise exception 'Ticket category is not priced in the selected currency';
  end if;

  if p_seller_id is null then
    v_channel := 'public';
    v_seller_markup := 0;
    v_seller_commission := 0;
    v_platform_share := 0;

    select coalesce(sum(allocation.allocated_quantity), 0)::integer
    into v_seller_allocated
    from public.seller_allocations allocation
    where allocation.tier_id = p_tier_id;

    select count(*)::integer
    into v_public_reserved
    from public.tickets ticket
    where ticket.tier_id = p_tier_id
      and ticket.seller_id is null
      and ticket.status::text not in ('cancelled', 'refunded');

    if v_seller_allocated + v_public_reserved >= v_tier.total_quota then
      raise exception 'Public ticket quota exhausted';
    end if;
  else
    v_channel := 'seller';

    if p_currency = 'USD' then
      v_seller_markup := v_tier.seller_markup_usd;
    else
      v_seller_markup := v_tier.seller_markup_cdf;
    end if;

    if v_tier.seller_commission_type = 'percent' then
      v_seller_commission := round(
        v_seller_markup * v_tier.seller_commission_rate_pct / 100,
        2
      );
    elsif p_currency = 'USD' then
      v_seller_commission := v_tier.seller_commission_fixed_usd;
    else
      v_seller_commission := v_tier.seller_commission_fixed_cdf;
    end if;

    if v_seller_commission < 0 or v_seller_commission > v_seller_markup then
      raise exception 'Seller commission must be within the seller markup';
    end if;

    v_platform_share := v_seller_markup - v_seller_commission;

    select allocation.allocated_quantity
    into v_seller_allocation
    from public.seller_allocations allocation
    where allocation.seller_id = p_seller_id
      and allocation.tier_id = p_tier_id
    for update;

    if not found then
      raise exception 'No stock is allocated for this category';
    end if;

    select count(*)::integer
    into v_reserved
    from public.tickets ticket
    where ticket.seller_id = p_seller_id
      and ticket.tier_id = p_tier_id
      and ticket.status::text not in ('cancelled', 'refunded');

    if v_reserved >= v_seller_allocation then
      raise exception 'Seller ticket allocation exhausted';
    end if;
  end if;

  if v_tier.sold_count >= v_tier.total_quota then
    raise exception 'Ticket quota exhausted';
  end if;

  v_total_price := v_base_price + v_seller_markup;
  if v_total_price <= 0 or v_total_price > 9999999999999999.99 then
    raise exception 'Calculated ticket price is outside the supported range';
  end if;

  v_commission_rule := jsonb_build_object(
    'type', v_tier.seller_commission_type,
    'rate_pct', v_tier.seller_commission_rate_pct,
    'fixed_usd', v_tier.seller_commission_fixed_usd,
    'fixed_cdf', v_tier.seller_commission_fixed_cdf
  );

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
    buyer_phone,
    currency,
    base_price,
    seller_markup,
    total_price,
    seller_commission_amount,
    platform_share_amount,
    commission_rule_snapshot
  )
  values (
    p_event_id,
    p_tier_id,
    p_seller_id,
    v_channel,
    v_ticket_code,
    v_qr_token,
    'pending',
    false,
    trim(p_buyer_name),
    trim(p_buyer_phone),
    p_currency,
    v_base_price,
    v_seller_markup,
    v_total_price,
    v_seller_commission,
    v_platform_share,
    v_commission_rule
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
    status,
    currency,
    base_price,
    seller_markup,
    total_price,
    seller_commission_amount,
    platform_share_amount,
    commission_rule_snapshot
  )
  values (
    v_reference,
    'mock',
    v_channel,
    p_seller_id,
    p_event_id,
    p_tier_id,
    v_ticket_id,
    trim(p_buyer_name),
    trim(p_buyer_phone),
    v_total_price,
    'pending',
    p_currency,
    v_base_price,
    v_seller_markup,
    v_total_price,
    v_seller_commission,
    v_platform_share,
    v_commission_rule
  )
  returning id into v_attempt_id;

  if p_seller_id is not null then
    insert into public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    values (
      p_seller_id,
      'payment_initiated',
      'payment_attempt',
      v_attempt_id,
      jsonb_build_object(
        'provider', 'mock',
        'channel', v_channel,
        'reference', v_reference,
        'event_id', p_event_id,
        'tier_id', p_tier_id,
        'ticket_id', v_ticket_id,
        'currency', p_currency,
        'total_price', v_total_price,
        'seller_commission_amount', v_seller_commission
      )
    );
  end if;

  return jsonb_build_object(
    'reference', v_reference,
    'ticket_id', v_ticket_id,
    'ticket_code', v_ticket_code,
    'currency', p_currency,
    'total_price', v_total_price,
    'seller_commission_amount', v_seller_commission,
    'channel', v_channel
  );
end;
$$;

revoke all on function public.private_initiate_multicurrency_mock_payment(
  uuid, uuid, text, text, text, uuid
) from public, anon, authenticated, service_role;

create or replace function public.initiate_multicurrency_mock_payment(
  p_event_id uuid,
  p_tier_id uuid,
  p_currency text,
  p_buyer_name text,
  p_buyer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' or auth.uid() is not null then
    raise exception 'Public payment initiation is server-only';
  end if;

  return public.private_initiate_multicurrency_mock_payment(
    p_event_id,
    p_tier_id,
    p_currency,
    p_buyer_name,
    p_buyer_phone,
    null
  );
end;
$$;

revoke all on function public.initiate_multicurrency_mock_payment(
  uuid, uuid, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.initiate_multicurrency_mock_payment(
  uuid, uuid, text, text, text
) to service_role;

create or replace function public.initiate_multicurrency_mock_seller_payment(
  p_tier_id uuid,
  p_currency text,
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
  v_event_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = auth.uid()
  for share;

  if not found or not v_seller.is_active or v_seller.role <> 'vendeur' then
    raise exception 'Active seller role required';
  end if;

  select event_id
  into v_event_id
  from public.ticket_tiers
  where id = p_tier_id;

  if not found then
    raise exception 'Ticket category not found';
  end if;

  return public.private_initiate_multicurrency_mock_payment(
    v_event_id,
    p_tier_id,
    p_currency,
    p_buyer_name,
    p_buyer_phone,
    v_seller.id
  );
end;
$$;

revoke all on function public.initiate_multicurrency_mock_seller_payment(
  uuid, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.initiate_multicurrency_mock_seller_payment(
  uuid, text, text, text
) to authenticated;

create or replace function public.handle_ticket_commission_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.payment_attempts%rowtype;
  v_seller public.profiles%rowtype;
  v_wallet public.seller_wallets%rowtype;
  v_entry public.wallet_ledger_entries%rowtype;
  v_related public.wallet_ledger_entries%rowtype;
  v_entry_id uuid;
  v_pending_debit numeric(18, 2);
  v_available_debit numeric(18, 2);
  v_reversed_amount numeric(18, 2);
  v_is_simulated boolean;
  v_credit_key text;
  v_reversal_key text;
begin
  if new.seller_id is null then
    return new;
  end if;

  if old.status::text not in ('valid', 'used')
    and new.status::text in ('valid', 'used')
    and new.payment_confirmed then
    select *
    into v_attempt
    from public.payment_attempts
    where ticket_id = new.id
    for update;

    if not found or v_attempt.status <> 'success' then
      raise exception 'Seller commission requires a confirmed payment';
    end if;
    if v_attempt.seller_id is distinct from new.seller_id
      or v_attempt.channel <> 'seller'
      or new.channel <> 'seller'
      or v_attempt.currency <> new.currency
      or v_attempt.base_price <> new.base_price
      or v_attempt.seller_markup <> new.seller_markup
      or v_attempt.total_price <> new.total_price
      or v_attempt.seller_commission_amount <> new.seller_commission_amount
      or v_attempt.platform_share_amount <> new.platform_share_amount
      or v_attempt.commission_rule_snapshot <> new.commission_rule_snapshot
      or v_attempt.amount_usd <> new.total_price
      or v_attempt.currency not in ('USD', 'CDF') then
      raise exception 'Seller commission snapshot does not match the payment';
    end if;

    select *
    into v_seller
    from public.profiles
    where id = new.seller_id
    for share;

    if not found or v_seller.role <> 'vendeur' then
      raise exception 'Ticket seller profile is invalid';
    end if;

    if new.seller_commission_amount = 0 then
      return new;
    end if;

    v_credit_key := 'seller-commission:ticket:' || new.id::text;
    select *
    into v_entry
    from public.wallet_ledger_entries
    where idempotency_key = v_credit_key
    for update;

    if found then
      if v_entry.seller_id <> new.seller_id
        or v_entry.currency <> new.currency
        or v_entry.entry_type <> 'commission_credit'
        or v_entry.amount <> new.seller_commission_amount then
        raise exception 'Existing seller commission entry does not match its ticket';
      end if;
      return new;
    end if;

    select *
    into v_wallet
    from public.seller_wallets
    where seller_id = new.seller_id
      and currency = new.currency
    for update;

    if not found then
      raise exception 'Seller wallet for the sale currency is not initialized';
    end if;

    v_is_simulated := v_attempt.provider = 'mock';
    if not v_is_simulated then
      update public.seller_wallets
      set pending_balance = pending_balance + new.seller_commission_amount,
          updated_at = timezone('utc', now())
      where id = v_wallet.id;
    end if;

    insert into public.wallet_ledger_entries (
      wallet_id,
      seller_id,
      currency,
      entry_type,
      amount,
      direction,
      idempotency_key,
      reference_type,
      reference_id,
      is_simulated,
      metadata
    )
    values (
      v_wallet.id,
      new.seller_id,
      new.currency,
      'commission_credit',
      new.seller_commission_amount,
      'credit',
      v_credit_key,
      'ticket',
      new.id,
      v_is_simulated,
      jsonb_build_object(
        'payment_attempt_id', v_attempt.id,
        'payment_reference', v_attempt.reference,
        'total_price', new.total_price,
        'base_price', new.base_price,
        'seller_markup', new.seller_markup,
        'commission_rule_snapshot', new.commission_rule_snapshot
      )
    )
    returning id into v_entry_id;

    insert into public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    values (
      null,
      'seller_wallet_commission_credited',
      'wallet_ledger_entry',
      v_entry_id,
      jsonb_build_object(
        'seller_id', new.seller_id,
        'ticket_id', new.id,
        'currency', new.currency,
        'amount', new.seller_commission_amount,
        'is_simulated', v_is_simulated
      )
    );

    return new;
  end if;

  if old.status::text in ('valid', 'used')
    and old.payment_confirmed
    and new.status::text in ('cancelled', 'refunded') then
    v_credit_key := 'seller-commission:ticket:' || new.id::text;
    v_reversal_key := 'seller-commission-reversal:ticket:' || new.id::text;

    select *
    into v_related
    from public.wallet_ledger_entries
    where idempotency_key = v_credit_key
      and entry_type = 'commission_credit'
    for update;

    if not found then
      return new;
    end if;

    select *
    into v_entry
    from public.wallet_ledger_entries
    where idempotency_key = v_reversal_key
    for update;

    if found then
      return new;
    end if;

    select *
    into v_wallet
    from public.seller_wallets
    where id = v_related.wallet_id
    for update;

    if not found
      or v_wallet.seller_id <> new.seller_id
      or v_wallet.currency <> new.currency then
      raise exception 'Commission wallet does not match the ticket';
    end if;

    v_is_simulated := v_related.is_simulated;
    if not v_is_simulated then
      if v_wallet.pending_balance + v_wallet.available_balance < v_related.amount then
        raise exception 'Wallet balance is insufficient for commission reversal';
      end if;

      v_pending_debit := least(v_wallet.pending_balance, v_related.amount);
      v_available_debit := v_related.amount - v_pending_debit;

      update public.seller_wallets
      set pending_balance = pending_balance - v_pending_debit,
          available_balance = available_balance - v_available_debit,
          updated_at = timezone('utc', now())
      where id = v_wallet.id;
    end if;

    insert into public.wallet_ledger_entries (
      wallet_id,
      seller_id,
      currency,
      entry_type,
      amount,
      direction,
      idempotency_key,
      reference_type,
      reference_id,
      related_entry_id,
      is_simulated,
      metadata
    )
    values (
      v_wallet.id,
      new.seller_id,
      new.currency,
      'commission_reversal',
      v_related.amount,
      'debit',
      v_reversal_key,
      'ticket',
      new.id,
      v_related.id,
      v_is_simulated,
      jsonb_build_object(
        'reason', 'Ticket cancelled after activation',
        'ticket_status', new.status::text
      )
    )
    returning id into v_entry_id;

    insert into public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    values (
      null,
      'seller_wallet_commission_reversed',
      'wallet_ledger_entry',
      v_entry_id,
      jsonb_build_object(
        'seller_id', new.seller_id,
        'ticket_id', new.id,
        'currency', new.currency,
        'amount', v_related.amount,
        'is_simulated', v_is_simulated
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function public.handle_ticket_commission_lifecycle()
  from public, anon, authenticated, service_role;

create trigger ticket_commission_lifecycle
after update of status, payment_confirmed on public.tickets
for each row
when (old.status is distinct from new.status
  or old.payment_confirmed is distinct from new.payment_confirmed)
execute function public.handle_ticket_commission_lifecycle();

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
  v_late_success_reference text;
  v_provider_reference text;
  v_late_success_recorded boolean := false;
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
    if p_outcome = 'success' and v_attempt.status <> 'success' then
      if v_attempt.late_success_at is null then
        v_late_success_recorded := true;
        v_late_success_reference :=
          'MOCK-LATE-' || replace(gen_random_uuid()::text, '-', '');

        update public.payment_attempts
        set late_success_at = timezone('utc', now()),
            late_success_provider_reference = v_late_success_reference,
            late_success_payload = jsonb_build_object(
              'outcome', 'success',
              'provider', 'mock',
              'payment_reference', v_attempt.reference,
              'order_number', v_attempt.order_number,
              'total_price', v_attempt.total_price,
              'currency', v_attempt.currency,
              'previous_status', v_attempt.status,
              'webhook', p_webhook
            ),
            updated_at = timezone('utc', now())
        where id = v_attempt.id;

        insert into public.audit_logs (
          actor_id,
          action,
          entity_type,
          entity_id,
          metadata
        )
        values (
          null,
          'late_payment_success_reconciliation_required',
          'payment_attempt',
          v_attempt.id,
          jsonb_build_object(
            'provider', 'mock',
            'reference', v_attempt.reference,
            'order_number', v_attempt.order_number,
            'late_success_provider_reference', v_late_success_reference,
            'ticket_id', v_attempt.ticket_id,
            'total_price', v_attempt.total_price,
            'currency', v_attempt.currency,
            'previous_status', v_attempt.status,
            'webhook', p_webhook,
            'ticket_activated', false
          )
        );
      else
        v_late_success_reference := v_attempt.late_success_provider_reference;
      end if;

      return jsonb_build_object(
        'idempotent', not v_late_success_recorded,
        'status', v_attempt.status,
        'ticket_id', v_attempt.ticket_id,
        'reference', v_attempt.reference,
        'reconciliation_required', true,
        'late_success_provider_reference', v_late_success_reference
      );
    end if;

    return jsonb_build_object(
      'idempotent', true,
      'status', v_attempt.status,
      'ticket_id', v_attempt.ticket_id,
      'reference', v_attempt.reference,
      'reconciliation_required', v_attempt.late_success_at is not null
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
  if v_attempt.event_id <> v_ticket.event_id
    or v_attempt.tier_id <> v_ticket.tier_id
    or v_attempt.seller_id is distinct from v_ticket.seller_id
    or v_attempt.channel <> v_ticket.channel
    or v_attempt.currency <> v_ticket.currency
    or v_attempt.base_price <> v_ticket.base_price
    or v_attempt.seller_markup <> v_ticket.seller_markup
    or v_attempt.total_price <> v_ticket.total_price
    or v_attempt.seller_commission_amount <> v_ticket.seller_commission_amount
    or v_attempt.platform_share_amount <> v_ticket.platform_share_amount
    or v_attempt.commission_rule_snapshot <> v_ticket.commission_rule_snapshot
    or v_attempt.total_price <> v_attempt.base_price + v_attempt.seller_markup
    or v_attempt.seller_commission_amount + v_attempt.platform_share_amount
      <> v_attempt.seller_markup
    or v_attempt.amount_usd <> v_attempt.total_price
    or v_attempt.currency not in ('USD', 'CDF')
    or v_attempt.order_number <> v_attempt.reference then
    raise exception
      'Payment reference, order, ticket or financial snapshot does not match';
  end if;

  if p_outcome = 'success' then
    v_provider_reference := coalesce(
      v_attempt.provider_reference,
      'MOCK-TXN-' || replace(gen_random_uuid()::text, '-', '')
    );

    update public.payment_attempts
    set status = 'success',
        provider_reference = v_provider_reference,
        confirmed_at = timezone('utc', now()),
        provider_payload = provider_payload || jsonb_build_object(
          'outcome', 'success',
          'provider', 'mock',
          'transaction_reference', v_provider_reference,
          'order_number', v_attempt.order_number,
          'total_price', v_attempt.total_price,
          'currency', v_attempt.currency,
          'webhook', p_webhook
        ),
        updated_at = timezone('utc', now())
    where id = v_attempt.id;

    update public.tickets
    set status = 'valid',
        payment_confirmed = true,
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
      null,
      'payment_confirmed',
      'payment_attempt',
      v_attempt.id,
      jsonb_build_object(
        'provider', 'mock',
        'channel', v_attempt.channel,
        'reference', v_attempt.reference,
        'order_number', v_attempt.order_number,
        'provider_reference', v_provider_reference,
        'ticket_id', v_ticket.id,
        'total_price', v_attempt.total_price,
        'currency', v_attempt.currency,
        'webhook', p_webhook
      )
    );
  else
    update public.payment_attempts
    set status = p_outcome,
        confirmed_at = timezone('utc', now()),
        provider_payload = provider_payload || jsonb_build_object(
          'outcome', p_outcome,
          'provider', 'mock',
          'order_number', v_attempt.order_number,
          'total_price', v_attempt.total_price,
          'currency', v_attempt.currency,
          'webhook', p_webhook
        ),
        updated_at = timezone('utc', now())
    where id = v_attempt.id;

    update public.tickets
    set status = 'cancelled',
        payment_confirmed = false,
        updated_at = timezone('utc', now())
    where id = v_ticket.id;

    update public.ticket_tiers
    set sold_count = greatest(sold_count - 1, 0),
        updated_at = timezone('utc', now())
    where id = v_attempt.tier_id;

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
        'order_number', v_attempt.order_number,
        'ticket_id', v_ticket.id,
        'total_price', v_attempt.total_price,
        'currency', v_attempt.currency,
        'outcome', p_outcome,
        'webhook', p_webhook
      )
    );
  end if;

  return jsonb_build_object(
    'idempotent', false,
    'status', p_outcome,
    'ticket_id', v_ticket.id,
    'reference', v_attempt.reference,
    'reconciliation_required', false
  );
end;
$$;

revoke all on function public.confirm_mock_payment(text, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.confirm_mock_payment(text, text, boolean)
  to service_role;

grant usage on schema public to authenticated, service_role;
