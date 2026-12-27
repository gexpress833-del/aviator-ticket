alter table public.profiles
  add column if not exists points_debt numeric(12, 2) not null default 0;

alter table public.profiles
  drop constraint if exists profiles_points_debt_nonnegative,
  add constraint profiles_points_debt_nonnegative
    check (points_debt >= 0);

alter table public.point_transactions
  add column if not exists debt_after numeric(12, 2) not null default 0;

alter table public.point_transactions
  drop constraint if exists point_transactions_debt_after_nonnegative,
  add constraint point_transactions_debt_after_nonnegative
    check (debt_after >= 0);

do $$
begin
  if exists (
    with ledger_totals as (
      select seller_id, sum(points) as net_points
      from public.point_transactions
      group by seller_id
    )
    select 1
    from public.profiles profile
    left join ledger_totals ledger on ledger.seller_id = profile.id
    where profile.role = 'vendeur'
      and profile.points_balance < greatest(coalesce(ledger.net_points, 0), 0)
  ) then
    raise exception
      'Points ledger reconciliation stopped: a seller balance is lower than its ledger total';
  end if;

end;
$$;

insert into public.point_transactions (
  seller_id,
  type,
  points,
  balance_after,
  debt_after,
  reason
)
select
  profile.id,
  'adjustment',
  profile.points_balance,
  profile.points_balance,
  0,
  'Opening balance recorded during points ledger migration 017'
from public.profiles profile
where profile.role = 'vendeur'
  and profile.points_balance > 0
  and not exists (
    select 1
    from public.point_transactions transaction
    where transaction.seller_id = profile.id
  );

do $$
begin
  if exists (
    with ledger_totals as (
      select seller_id, sum(points) as net_points
      from public.point_transactions
      group by seller_id
    )
    select 1
    from public.profiles profile
    left join ledger_totals ledger on ledger.seller_id = profile.id
    where profile.role = 'vendeur'
      and profile.points_balance
        <> greatest(coalesce(ledger.net_points, 0), 0)
  ) then
    raise exception
      'Points ledger reconciliation stopped: profile balance differs from ledger history';
  end if;
end;
$$;

insert into public.audit_logs (
  actor_id,
  action,
  entity_type,
  entity_id,
  metadata
)
select
  null,
  'seller_points_opening_balance_recorded',
  'profile',
  transaction.seller_id,
  jsonb_build_object(
    'points', transaction.points,
    'transaction_id', transaction.id,
    'migration', '017_points_cancellation_ledger'
  )
from public.point_transactions transaction
where transaction.type = 'adjustment'
  and transaction.reason =
    'Opening balance recorded during points ledger migration 017';

insert into public.audit_logs (
  actor_id,
  action,
  entity_type,
  entity_id,
  metadata
)
with ledger_totals as (
  select seller_id, sum(points) as net_points
  from public.point_transactions
  group by seller_id
)
select
  null,
  'seller_points_ledger_reconciled',
  'profile',
  profile.id,
  jsonb_build_object(
    'previous_balance', profile.points_balance,
    'ledger_net', coalesce(ledger.net_points, 0),
    'reconciled_balance', greatest(coalesce(ledger.net_points, 0), 0),
    'reconciled_debt', greatest(-coalesce(ledger.net_points, 0), 0)
  )
from public.profiles profile
left join ledger_totals ledger on ledger.seller_id = profile.id
where profile.role = 'vendeur'
  and (
    profile.points_balance
      <> greatest(coalesce(ledger.net_points, 0), 0)
    or profile.points_debt
      <> greatest(-coalesce(ledger.net_points, 0), 0)
  );

with ledger_running as (
  select
    id,
    greatest(
      -sum(points) over (
        partition by seller_id
        order by created_at, id
        rows between unbounded preceding and current row
      ),
      0
    ) as debt_after
  from public.point_transactions
)
update public.point_transactions transaction
set debt_after = ledger_running.debt_after
from ledger_running
where transaction.id = ledger_running.id;

with ledger_totals as (
  select seller_id, sum(points) as net_points
  from public.point_transactions
  group by seller_id
)
update public.profiles profile
set points_balance = greatest(coalesce(ledger.net_points, 0), 0),
    points_debt = greatest(-coalesce(ledger.net_points, 0), 0),
    updated_at = timezone('utc', now())
from ledger_totals ledger
where profile.id = ledger.seller_id
  and profile.role = 'vendeur';

update public.profiles profile
set points_debt = 0,
    updated_at = timezone('utc', now())
where profile.role = 'vendeur'
  and not exists (
    select 1
    from public.point_transactions transaction
    where transaction.seller_id = profile.id
  );

create or replace function public.credit_confirmed_sale_points(
  p_ticket_id uuid
)
returns numeric
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.tickets%rowtype;
  v_attempt public.payment_attempts%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_seller public.profiles%rowtype;
  v_existing uuid;
  v_debt_offset numeric(12, 2);
  v_new_balance numeric(12, 2);
  v_new_debt numeric(12, 2);
begin
  select *
  into v_attempt
  from public.payment_attempts
  where ticket_id = p_ticket_id
    and status = 'success'
  for update;

  if not found then
    raise exception 'Successful payment attempt not found';
  end if;

  select *
  into v_ticket
  from public.tickets
  where id = p_ticket_id
  for update;

  if not found then
    raise exception 'Ticket not found';
  end if;

  if v_ticket.status <> 'valid'
    or not v_ticket.payment_confirmed
    or v_ticket.seller_id is null then
    return 0;
  end if;

  if v_attempt.event_id <> v_ticket.event_id
    or v_attempt.tier_id <> v_ticket.tier_id
    or v_attempt.seller_id is distinct from v_ticket.seller_id
    or v_attempt.channel <> v_ticket.channel
    or v_attempt.currency <> 'USD'
    or nullif(trim(v_attempt.reference), '') is null
    or nullif(trim(v_attempt.order_number), '') is null
    or nullif(trim(v_attempt.provider_reference), '') is null then
    raise exception 'Payment attempt does not match the confirmed ticket';
  end if;

  select id
  into v_existing
  from public.point_transactions
  where ticket_id = p_ticket_id
    and type = 'sale_reward'
  limit 1
  for update;

  if v_existing is not null then
    return 0;
  end if;

  select *
  into v_seller
  from public.profiles
  where id = v_ticket.seller_id
  for update;

  if not found or v_seller.role <> 'vendeur' then
    return 0;
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_ticket.tier_id
  for update;

  if not found or v_attempt.amount_usd <> v_tier.price_usd then
    raise exception 'Payment amount does not match the ticket price';
  end if;

  if v_tier.seller_points <= 0 then
    return 0;
  end if;

  v_debt_offset := least(v_seller.points_debt, v_tier.seller_points);
  v_new_debt := v_seller.points_debt - v_debt_offset;
  v_new_balance :=
    v_seller.points_balance + v_tier.seller_points - v_debt_offset;

  update public.profiles
  set points_balance = v_new_balance,
      points_debt = v_new_debt,
      updated_at = timezone('utc', now())
  where id = v_seller.id;

  insert into public.point_transactions (
    seller_id,
    ticket_id,
    type,
    points,
    balance_after,
    debt_after,
    reason,
    reference,
    created_by
  )
  values (
    v_seller.id,
    v_ticket.id,
    'sale_reward',
    v_tier.seller_points,
    v_new_balance,
    v_new_debt,
    case
      when v_debt_offset > 0 then
        'Confirmed ticket sale reward; applied to outstanding points debt'
      else
        'Points credited for confirmed ticket sale'
    end,
    v_ticket.ticket_code,
    v_seller.id
  );

  return v_tier.seller_points;
end;
$$;

revoke all on function public.credit_confirmed_sale_points(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.reverse_ticket_points(
  p_ticket_id uuid,
  p_reason text
)
returns numeric
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.tickets%rowtype;
  v_reward public.point_transactions%rowtype;
  v_seller public.profiles%rowtype;
  v_reversal numeric(12, 2);
  v_balance_offset numeric(12, 2);
  v_new_balance numeric(12, 2);
  v_new_debt numeric(12, 2);
  v_existing uuid;
begin
  if nullif(trim(p_reason), '') is null then
    raise exception 'A reason is required';
  end if;

  select *
  into v_ticket
  from public.tickets
  where id = p_ticket_id
  for update;

  if not found then
    raise exception 'Ticket not found';
  end if;

  if v_ticket.status not in ('cancelled', 'refunded') then
    raise exception 'Ticket is not cancelled or refunded';
  end if;

  if v_ticket.seller_id is null then
    return 0;
  end if;

  select *
  into v_reward
  from public.point_transactions
  where ticket_id = p_ticket_id
    and type = 'sale_reward'
  limit 1
  for update;

  if not found then
    return 0;
  end if;

  select id
  into v_existing
  from public.point_transactions
  where reversal_of = v_reward.id
  limit 1
  for update;

  if v_existing is not null then
    return 0;
  end if;

  select *
  into v_seller
  from public.profiles
  where id = v_ticket.seller_id
  for update;

  if not found then
    raise exception 'Seller profile not found';
  end if;

  v_reversal := abs(v_reward.points);
  v_balance_offset := least(v_seller.points_balance, v_reversal);
  v_new_balance := v_seller.points_balance - v_balance_offset;
  v_new_debt :=
    v_seller.points_debt + v_reversal - v_balance_offset;

  update public.profiles
  set points_balance = v_new_balance,
      points_debt = v_new_debt,
      updated_at = timezone('utc', now())
  where id = v_seller.id;

  insert into public.point_transactions (
    seller_id,
    ticket_id,
    type,
    points,
    balance_after,
    debt_after,
    reason,
    reference,
    reversal_of,
    created_by
  )
  values (
    v_seller.id,
    v_ticket.id,
    'reversal',
    -v_reversal,
    v_new_balance,
    v_new_debt,
    trim(p_reason),
    v_ticket.ticket_code,
    v_reward.id,
    auth.uid()
  );

  return v_reversal;
end;
$$;

revoke all on function public.reverse_ticket_points(uuid, text)
  from public, anon, authenticated, service_role;

create or replace function public.pay_seller_points(
  p_seller_id uuid,
  p_amount numeric,
  p_reason text
)
returns numeric
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_seller public.profiles%rowtype;
  v_new_balance numeric(12, 2);
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payout amount must be greater than zero';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'A payout reason is required';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = p_seller_id
  for update;

  if not found or v_seller.role <> 'vendeur' then
    raise exception 'Seller not found';
  end if;

  if v_seller.points_debt > 0 then
    raise exception 'Seller has points debt; payout is blocked until compensated';
  end if;

  if p_amount > v_seller.points_balance then
    raise exception 'Payout exceeds available points';
  end if;

  v_new_balance := v_seller.points_balance - p_amount;

  update public.profiles
  set points_balance = v_new_balance,
      updated_at = timezone('utc', now())
  where id = v_seller.id;

  insert into public.point_transactions (
    seller_id,
    ticket_id,
    type,
    points,
    balance_after,
    debt_after,
    reason,
    created_by
  )
  values (
    v_seller.id,
    null,
    'payout',
    -p_amount,
    v_new_balance,
    v_seller.points_debt,
    trim(p_reason),
    v_admin.id
  );

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_admin.id,
    'seller_points_payout',
    'seller',
    v_seller.id,
    jsonb_build_object('amount', p_amount, 'reason', trim(p_reason))
  );

  return p_amount;
end;
$$;

revoke all on function public.pay_seller_points(uuid, numeric, text)
  from public, anon, authenticated;
grant execute on function public.pay_seller_points(uuid, numeric, text)
  to authenticated;

create or replace function public.adjust_seller_points(
  p_seller_id uuid,
  p_amount numeric,
  p_reason text
)
returns numeric
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_seller public.profiles%rowtype;
  v_debt_offset numeric(12, 2) := 0;
  v_new_balance numeric(12, 2);
  v_new_debt numeric(12, 2);
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  if p_amount is null or p_amount = 0 then
    raise exception 'Adjustment amount cannot be zero';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'An adjustment reason is required';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = p_seller_id
  for update;

  if not found or v_seller.role <> 'vendeur' then
    raise exception 'Seller not found';
  end if;

  if p_amount > 0 then
    v_debt_offset := least(v_seller.points_debt, p_amount);
    v_new_debt := v_seller.points_debt - v_debt_offset;
    v_new_balance :=
      v_seller.points_balance + p_amount - v_debt_offset;
  else
    if abs(p_amount) > v_seller.points_balance then
      raise exception 'Adjustment exceeds available points';
    end if;

    v_new_debt := v_seller.points_debt;
    v_new_balance := v_seller.points_balance + p_amount;
  end if;

  update public.profiles
  set points_balance = v_new_balance,
      points_debt = v_new_debt,
      updated_at = timezone('utc', now())
  where id = v_seller.id;

  insert into public.point_transactions (
    seller_id,
    ticket_id,
    type,
    points,
    balance_after,
    debt_after,
    reason,
    created_by
  )
  values (
    v_seller.id,
    null,
    'adjustment',
    p_amount,
    v_new_balance,
    v_new_debt,
    case
      when v_debt_offset > 0 then
        trim(p_reason) || ' (points applied to outstanding debt)'
      else
        trim(p_reason)
    end,
    v_admin.id
  );

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_admin.id,
    'seller_points_adjustment',
    'seller',
    v_seller.id,
    jsonb_build_object(
      'amount', p_amount,
      'debt_offset', v_debt_offset,
      'reason', trim(p_reason),
      'balance_after', v_new_balance,
      'debt_after', v_new_debt
    )
  );

  return p_amount;
end;
$$;

revoke all on function public.adjust_seller_points(uuid, numeric, text)
  from public, anon, authenticated;
grant execute on function public.adjust_seller_points(uuid, numeric, text)
  to authenticated;

create or replace function public.handle_ticket_point_reversal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status is distinct from new.status
    and old.status::text in ('valid', 'used')
    and old.payment_confirmed
    and new.status::text in ('cancelled', 'refunded') then
    perform public.reverse_ticket_points(
      new.id,
      'Automatic reversal after ticket ' || new.status::text
    );
  end if;

  return new;
end;
$$;

drop trigger if exists reverse_ticket_points_on_cancellation
  on public.tickets;
create trigger reverse_ticket_points_on_cancellation
after update of status on public.tickets
for each row execute function public.handle_ticket_point_reversal();

create table public.ticket_refund_requests (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete restrict,
  payment_attempt_id uuid not null references public.payment_attempts(id) on delete restrict,
  requested_by uuid references public.profiles(id),
  reason text not null check (length(trim(reason)) > 0),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'rejected', 'completed')),
  reviewed_by uuid references public.profiles(id),
  review_reason text,
  reviewed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index ticket_refund_requests_active_ticket_unique
  on public.ticket_refund_requests(ticket_id)
  where status in ('requested', 'approved');

create index ticket_refund_requests_status_created_at_idx
  on public.ticket_refund_requests(status, created_at desc);

create table public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique
    references public.ticket_refund_requests(id) on delete restrict,
  ticket_id uuid not null unique
    references public.tickets(id) on delete restrict,
  payment_attempt_id uuid not null unique
    references public.payment_attempts(id) on delete restrict,
  provider text not null check (provider = 'manual'),
  provider_reference text not null check (length(trim(provider_reference)) > 0),
  amount_usd numeric(12, 2) not null check (amount_usd > 0),
  currency text not null default 'USD' check (currency = 'USD'),
  provider_payload jsonb not null
    check (jsonb_typeof(provider_payload) = 'object'
      and provider_payload <> '{}'::jsonb),
  confirmed_by uuid references public.profiles(id),
  confirmed_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now())
);

create unique index payment_refunds_provider_reference_unique
  on public.payment_refunds(provider, provider_reference);

alter table public.ticket_refund_requests enable row level security;
alter table public.payment_refunds enable row level security;

create policy "Admins read ticket refund requests"
on public.ticket_refund_requests for select
to authenticated
using (public.is_admin());

create policy "Admins read confirmed payment refunds"
on public.payment_refunds for select
to authenticated
using (public.is_admin());

revoke all on table public.ticket_refund_requests
  from public, anon, authenticated;
grant select on table public.ticket_refund_requests to authenticated;
grant all privileges on table public.ticket_refund_requests to service_role;

revoke all on table public.payment_refunds
  from public, anon, authenticated;
grant select on table public.payment_refunds to authenticated;
grant all privileges on table public.payment_refunds to service_role;

insert into public.audit_logs (
  actor_id,
  action,
  entity_type,
  entity_id,
  metadata
)
select
  null,
  'legacy_refund_label_reclassified',
  'ticket',
  ticket.id,
  jsonb_build_object(
    'previous_status', 'refunded',
    'new_status', 'cancelled',
    'reason', 'Legacy ticket status did not contain a confirmed financial refund record'
  )
from public.tickets ticket
where ticket.status::text = 'refunded';

update public.tickets
set status = 'cancelled',
    payment_confirmed = false,
    updated_at = timezone('utc', now())
where status::text = 'refunded';

create or replace function public.require_confirmed_refund_for_ticket_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status::text = 'refunded'
    and not exists (
      select 1
      from public.payment_refunds refund
      join public.payment_attempts attempt
        on attempt.id = refund.payment_attempt_id
      join public.ticket_tiers tier
        on tier.id = new.tier_id
      where refund.ticket_id = new.id
        and attempt.ticket_id = new.id
        and attempt.status = 'success'
        and attempt.amount_usd = refund.amount_usd
        and attempt.currency = refund.currency
        and tier.price_usd = refund.amount_usd
        and refund.currency = 'USD'
        and nullif(trim(refund.provider_reference), '') is not null
    ) then
    raise exception
      'A ticket can be marked refunded only after a confirmed financial refund is recorded';
  end if;

  return new;
end;
$$;

drop trigger if exists tickets_require_confirmed_refund
  on public.tickets;
create trigger tickets_require_confirmed_refund_on_insert
before insert on public.tickets
for each row execute function public.require_confirmed_refund_for_ticket_status();

create trigger tickets_require_confirmed_refund_on_update
before update of status on public.tickets
for each row execute function public.require_confirmed_refund_for_ticket_status();

revoke all on function public.require_confirmed_refund_for_ticket_status()
  from public, anon, authenticated, service_role;

create or replace function public.require_refunded_ticket_for_payment_refund()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1
    from public.tickets ticket
    join public.payment_attempts attempt
      on attempt.id = new.payment_attempt_id
    join public.ticket_tiers tier
      on tier.id = ticket.tier_id
    where ticket.id = new.ticket_id
      and ticket.status::text = 'refunded'
      and ticket.payment_confirmed = false
      and attempt.ticket_id = ticket.id
      and attempt.status = 'success'
      and attempt.amount_usd = new.amount_usd
      and attempt.currency = new.currency
      and tier.price_usd = new.amount_usd
      and new.currency = 'USD'
  ) then
    raise exception
      'A financial refund must match the confirmed payment and refunded ticket';
  end if;

  return new;
end;
$$;

create constraint trigger payment_refunds_require_refunded_ticket
after insert or update on public.payment_refunds
deferrable initially deferred
for each row execute function public.require_refunded_ticket_for_payment_refund();

revoke all on function public.require_refunded_ticket_for_payment_refund()
  from public, anon, authenticated, service_role;

create or replace function public.request_ticket_refund(
  p_ticket_id uuid,
  p_qr_token text,
  p_reason text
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
  v_request public.ticket_refund_requests%rowtype;
begin
  if nullif(trim(p_qr_token), '') is null
    or nullif(trim(p_reason), '') is null then
    raise exception 'Ticket token and refund reason are required';
  end if;
  if length(trim(p_reason)) > 1000 then
    raise exception 'Refund reason exceeds the allowed length';
  end if;

  select *
  into v_attempt
  from public.payment_attempts
  where ticket_id = p_ticket_id
    and status = 'success'
  for update;

  if not found then
    raise exception 'Confirmed payment attempt not found';
  end if;

  select *
  into v_ticket
  from public.tickets
  where id = p_ticket_id
  for update;

  if not found
    or v_ticket.qr_token <> trim(p_qr_token)
    or v_ticket.status not in ('valid', 'cancelled')
    or (
      v_ticket.status = 'valid'
      and not v_ticket.payment_confirmed
    ) then
    raise exception 'Only an active ticket can request a refund';
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_ticket.tier_id;

  if not found
    or v_attempt.amount_usd <> v_tier.price_usd
    or v_attempt.currency <> 'USD'
    or nullif(trim(v_attempt.reference), '') is null
    or nullif(trim(v_attempt.order_number), '') is null
    or nullif(trim(v_attempt.provider_reference), '') is null then
    raise exception 'Confirmed payment details do not match the ticket';
  end if;

  select *
  into v_request
  from public.ticket_refund_requests
  where ticket_id = v_ticket.id
    and status in ('requested', 'approved')
  order by created_at desc
  limit 1
  for update;

  if found then
    return jsonb_build_object(
      'id', v_request.id,
      'status', v_request.status,
      'idempotent', true
    );
  end if;

  if exists (
    select 1
    from public.payment_refunds
    where ticket_id = v_ticket.id
  ) then
    raise exception 'A refund has already been confirmed for this ticket';
  end if;

  insert into public.ticket_refund_requests (
    ticket_id,
    payment_attempt_id,
    requested_by,
    reason
  )
  values (
    v_ticket.id,
    v_attempt.id,
    auth.uid(),
    trim(p_reason)
  )
  returning * into v_request;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    auth.uid(),
    'ticket_refund_requested',
    'ticket_refund_request',
    v_request.id,
    jsonb_build_object(
      'ticket_id', v_ticket.id,
      'payment_attempt_id', v_attempt.id,
      'payment_reference', v_attempt.reference,
      'amount_usd', v_attempt.amount_usd,
      'currency', v_attempt.currency,
      'reason', trim(p_reason)
    )
  );

  return jsonb_build_object(
    'id', v_request.id,
    'status', v_request.status,
    'idempotent', false
  );
end;
$$;

revoke all on function public.request_ticket_refund(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.request_ticket_refund(uuid, text, text)
  to service_role;

create or replace function public.admin_resolve_ticket_refund_request(
  p_request_id uuid,
  p_action text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_request public.ticket_refund_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_action not in ('approved', 'rejected') then
    raise exception 'Refund request action must be approved or rejected';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'A review reason is required';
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
  into v_request
  from public.ticket_refund_requests
  where id = p_request_id
  for update;

  if not found or v_request.status <> 'requested' then
    raise exception 'Refund request is no longer awaiting review';
  end if;

  update public.ticket_refund_requests
  set status = p_action,
      reviewed_by = v_admin.id,
      review_reason = trim(p_reason),
      reviewed_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  where id = v_request.id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_admin.id,
    'ticket_refund_request_' || p_action,
    'ticket_refund_request',
    v_request.id,
    jsonb_build_object(
      'ticket_id', v_request.ticket_id,
      'reason', trim(p_reason)
    )
  );

  return v_request.id;
end;
$$;

revoke all on function public.admin_resolve_ticket_refund_request(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_resolve_ticket_refund_request(uuid, text, text)
  to authenticated;

create or replace function public.confirm_ticket_refund(
  p_request_id uuid,
  p_provider text,
  p_provider_reference text,
  p_amount_usd numeric,
  p_currency text,
  p_provider_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.ticket_refund_requests%rowtype;
  v_attempt public.payment_attempts%rowtype;
  v_ticket public.tickets%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_seller public.profiles%rowtype;
  v_refund_id uuid;
begin
  select *
  into v_request
  from public.ticket_refund_requests
  where id = p_request_id;

  if not found then
    raise exception 'Refund request not found';
  end if;

  select *
  into v_attempt
  from public.payment_attempts
  where id = v_request.payment_attempt_id
  for update;

  if not found then
    raise exception 'Original payment attempt not found';
  end if;

  select *
  into v_ticket
  from public.tickets
  where id = v_request.ticket_id
  for update;

  if not found then
    raise exception 'Refund ticket not found';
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
  where id = v_ticket.tier_id
  for update;

  if not found then
    raise exception 'Ticket category not found';
  end if;

  select *
  into v_request
  from public.ticket_refund_requests
  where id = p_request_id
  for update;

  if v_request.status = 'completed' then
    select id
    into v_refund_id
    from public.payment_refunds
    where request_id = v_request.id;

    if v_refund_id is not null then
      return v_refund_id;
    end if;

    raise exception 'Completed refund request has no financial refund record';
  end if;

  if v_request.status <> 'approved' then
    raise exception 'Refund request must be approved before confirmation';
  end if;

  if v_ticket.status not in ('valid', 'cancelled')
    or (
      v_ticket.status = 'valid'
      and not v_ticket.payment_confirmed
    ) then
    raise exception 'Ticket is not eligible for financial refund confirmation';
  end if;

  if v_attempt.status <> 'success'
    or v_attempt.ticket_id <> v_ticket.id
    or v_attempt.amount_usd <> v_tier.price_usd
    or p_amount_usd <> v_attempt.amount_usd
    or p_currency <> v_attempt.currency
    or p_currency <> 'USD'
    or p_provider is null
    or p_provider <> 'manual'
    or nullif(trim(v_attempt.reference), '') is null
    or nullif(trim(v_attempt.order_number), '') is null
    or nullif(trim(v_attempt.provider_reference), '') is null
    or nullif(trim(p_provider_reference), '') is null
    or p_provider_payload is null
    or jsonb_typeof(p_provider_payload) <> 'object'
    or p_provider_payload = '{}'::jsonb then
    raise exception
      'Refund proof, provider reference, amount or currency does not match the original payment';
  end if;

  if coalesce(p_provider_payload->>'method', '') <> 'manual'
    or nullif(trim(p_provider_payload->>'evidence'), '') is null then
    raise exception 'A manual refund must include its recorded evidence';
  end if;

  if exists (
    select 1
    from public.payment_refunds
    where ticket_id = v_ticket.id
      or payment_attempt_id = v_attempt.id
      or provider = p_provider
        and provider_reference = trim(p_provider_reference)
  ) then
    raise exception 'A refund is already recorded for this ticket or reference';
  end if;

  insert into public.payment_refunds (
    request_id,
    ticket_id,
    payment_attempt_id,
    provider,
    provider_reference,
    amount_usd,
    currency,
    provider_payload,
    confirmed_by
  )
  values (
    v_request.id,
    v_ticket.id,
    v_attempt.id,
    p_provider,
    trim(p_provider_reference),
    p_amount_usd,
    p_currency,
    p_provider_payload,
    auth.uid()
  )
  returning id into v_refund_id;

  update public.tickets
  set status = 'refunded',
      payment_confirmed = false,
      updated_at = timezone('utc', now())
  where id = v_ticket.id;

  if v_ticket.status = 'valid' then
    update public.ticket_tiers
    set sold_count = greatest(sold_count - 1, 0),
        updated_at = timezone('utc', now())
    where id = v_tier.id;
  end if;

  update public.ticket_refund_requests
  set status = 'completed',
      completed_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  where id = v_request.id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    auth.uid(),
    'ticket_financial_refund_confirmed',
    'payment_refund',
    v_refund_id,
    jsonb_build_object(
      'request_id', v_request.id,
      'ticket_id', v_ticket.id,
      'payment_attempt_id', v_attempt.id,
      'provider', p_provider,
      'provider_reference', trim(p_provider_reference),
      'amount_usd', p_amount_usd,
      'currency', p_currency
    )
  );

  return v_refund_id;
end;
$$;

revoke all on function public.confirm_ticket_refund(
  uuid, text, text, numeric, text, jsonb
) from public, anon, authenticated, service_role;

create or replace function public.admin_confirm_manual_ticket_refund(
  p_request_id uuid,
  p_provider_reference text,
  p_evidence text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_attempt public.payment_attempts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(p_provider_reference), '') is null
    or length(trim(p_provider_reference)) > 120
    or nullif(trim(p_evidence), '') is null
    or length(trim(p_evidence)) > 2000 then
    raise exception 'Manual refund reference and evidence are required';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  select attempt.*
  into v_attempt
  from public.ticket_refund_requests request
  join public.payment_attempts attempt
    on attempt.id = request.payment_attempt_id
  where request.id = p_request_id;

  if not found then
    raise exception 'Refund request or original payment not found';
  end if;

  return public.confirm_ticket_refund(
    p_request_id,
    'manual',
    trim(p_provider_reference),
    v_attempt.amount_usd,
    v_attempt.currency,
    jsonb_build_object(
      'method', 'manual',
      'evidence', trim(p_evidence),
      'recorded_by_admin', v_admin.id
    )
  );
end;
$$;

revoke all on function public.admin_confirm_manual_ticket_refund(
  uuid, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.admin_confirm_manual_ticket_refund(
  uuid, text, text
) to authenticated;

create or replace function public.admin_cancel_ticket(
  p_ticket_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_attempt public.payment_attempts%rowtype;
  v_ticket public.tickets%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_attempt_found boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'A cancellation reason is required';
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
  into v_attempt
  from public.payment_attempts
  where ticket_id = p_ticket_id
  for update;
  v_attempt_found := found;

  select *
  into v_ticket
  from public.tickets
  where id = p_ticket_id
  for update;

  if not found then
    raise exception 'Ticket not found';
  end if;

  if v_ticket.status not in ('pending', 'valid') then
    raise exception 'Only pending or active tickets can be cancelled';
  end if;

  if v_ticket.status = 'valid' and not v_ticket.payment_confirmed then
    raise exception 'Active ticket has no confirmed payment';
  end if;

  if v_ticket.status = 'valid'
    and (not v_attempt_found or v_attempt.status <> 'success') then
    raise exception 'Active ticket has no successful payment attempt';
  end if;

  if v_attempt_found and v_attempt.status = 'pending' then
    update public.payment_attempts
    set status = 'cancelled',
        confirmed_at = timezone('utc', now()),
        provider_payload = provider_payload || jsonb_build_object(
          'outcome', 'cancelled',
          'source', 'administrative_ticket_cancellation',
          'reason', trim(p_reason)
        ),
        updated_at = timezone('utc', now())
    where id = v_attempt.id;
  end if;

  update public.tickets
  set status = 'cancelled',
      payment_confirmed = false,
      verified_by = null,
      used_at = null,
      updated_at = timezone('utc', now())
  where id = v_ticket.id;

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_ticket.tier_id
  for update;

  if not found then
    raise exception 'Ticket category not found';
  end if;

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
    v_admin.id,
    'ticket_administratively_cancelled',
    'ticket',
    v_ticket.id,
    jsonb_build_object(
      'reason', trim(p_reason),
      'previous_status', v_ticket.status,
      'financial_refund_confirmed', false,
      'payment_attempt_id', v_attempt.id
    )
  );

  return v_ticket.id;
end;
$$;

revoke all on function public.admin_cancel_ticket(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_cancel_ticket(uuid, text)
  to authenticated;

revoke all on function public.admin_cancel_or_refund_ticket(uuid, text, text)
  from public, anon, authenticated, service_role;

grant usage on schema public to authenticated, service_role;

revoke all on table public.point_transactions
  from public, anon, authenticated;
grant select on table public.point_transactions to authenticated;
grant all privileges on table public.point_transactions to service_role;

revoke update (points_balance, points_debt)
  on table public.profiles
  from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant all privileges on table public.profiles to service_role;
