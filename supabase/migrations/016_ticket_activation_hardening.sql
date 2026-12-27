alter table public.payment_attempts
  add column if not exists currency text not null default 'USD',
  add column if not exists late_success_at timestamptz,
  add column if not exists late_success_provider_reference text,
  add column if not exists late_success_payload jsonb not null default '{}'::jsonb;

update public.payment_attempts
set order_number = reference
where provider = 'mock'
  and order_number is null;

update public.payment_attempts
set provider_reference = 'MOCK-HISTORY-' || replace(id::text, '-', ''),
    confirmed_at = coalesce(confirmed_at, updated_at, created_at),
    provider_payload = provider_payload || jsonb_build_object(
      'activation_hardening_backfill', true
    )
where provider = 'mock'
  and status = 'success'
  and provider_reference is null;

do $$
begin
  if exists (
    select 1
    from public.tickets ticket
    join public.ticket_tiers tier on tier.id = ticket.tier_id
    where (
      ticket.status::text in ('valid', 'used')
      or ticket.payment_confirmed
    )
      and (
        ticket.status::text not in ('valid', 'used')
        or not ticket.payment_confirmed
        or not exists (
          select 1
          from public.payment_attempts attempt
          where attempt.ticket_id = ticket.id
            and attempt.status = 'success'
            and attempt.amount_usd = tier.price_usd
            and attempt.currency = 'USD'
            and nullif(trim(attempt.reference), '') is not null
            and coalesce(
              nullif(trim(attempt.order_number), ''),
              case
                when attempt.provider = 'mock' then attempt.reference
              end
            ) is not null
            and (
              nullif(trim(attempt.provider_reference), '') is not null
              or attempt.provider = 'mock'
            )
        )
      )
  ) then
    raise exception
      'Activation hardening stopped: valid/used tickets without a matching successful payment attempt must be reconciled first';
  end if;

  if exists (
    select 1
    from public.payment_attempts attempt
    where attempt.status = 'success'
      and not exists (
        select 1
        from public.tickets ticket
        join public.ticket_tiers tier
          on tier.id = ticket.tier_id
        where ticket.id = attempt.ticket_id
          and ticket.status::text in ('valid', 'used')
          and ticket.payment_confirmed
          and ticket.event_id = attempt.event_id
          and ticket.tier_id = attempt.tier_id
          and ticket.seller_id is not distinct from attempt.seller_id
          and ticket.channel = attempt.channel
          and tier.price_usd = attempt.amount_usd
          and attempt.currency = 'USD'
          and nullif(trim(attempt.reference), '') is not null
          and coalesce(
            nullif(trim(attempt.order_number), ''),
            case when attempt.provider = 'mock' then attempt.reference end
          ) is not null
          and (
            nullif(trim(attempt.provider_reference), '') is not null
            or attempt.provider = 'mock'
          )
      )
  ) then
    raise exception
      'Activation hardening stopped: successful payments without their matching active ticket must be reconciled first';
  end if;

  if exists (
    select 1
    from public.tickets
    group by upper(ticket_code)
    having count(*) > 1
  ) then
    raise exception
      'Activation hardening stopped: duplicate ticket codes exist across events';
  end if;

  if exists (
    select 1
    from public.payment_attempts
    where provider_reference is not null
    group by provider_reference
    having count(*) > 1
  ) then
    raise exception
      'Activation hardening stopped: duplicate provider transaction references exist';
  end if;

  if exists (
    select 1
    from public.payment_attempts
    where order_number is not null
    group by order_number
    having count(*) > 1
  ) then
    raise exception
      'Activation hardening stopped: duplicate order references exist';
  end if;

  if exists (
    select 1
    from public.payment_attempts
    where ticket_id is not null
    group by ticket_id
    having count(*) > 1
  ) then
    raise exception
      'Activation hardening stopped: a ticket has multiple payment attempts';
  end if;
end;
$$;

alter table public.payment_attempts
  drop constraint if exists payment_attempts_currency_check,
  add constraint payment_attempts_currency_check
    check (currency = 'USD');

create unique index if not exists payment_attempts_order_number_unique
  on public.payment_attempts(order_number)
  where order_number is not null;

create unique index if not exists payment_attempts_provider_reference_unique
  on public.payment_attempts(provider_reference)
  where provider_reference is not null;

create unique index if not exists payment_attempts_late_success_reference_unique
  on public.payment_attempts(late_success_provider_reference)
  where late_success_provider_reference is not null;

create unique index if not exists payment_attempts_ticket_id_unique
  on public.payment_attempts(ticket_id)
  where ticket_id is not null;

create unique index if not exists tickets_ticket_code_global_unique
  on public.tickets(upper(ticket_code));

create or replace function public.set_mock_payment_order_number()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.provider = 'mock' and new.order_number is null then
    new.order_number := new.reference;
  end if;

  return new;
end;
$$;

drop trigger if exists payment_attempts_set_mock_order_number
  on public.payment_attempts;
create trigger payment_attempts_set_mock_order_number
before insert on public.payment_attempts
for each row execute function public.set_mock_payment_order_number();

revoke all on function public.set_mock_payment_order_number()
  from public, anon, authenticated, service_role;

create or replace function public.prevent_terminal_payment_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.status <> 'pending'
    and (
      new.status is distinct from old.status
      or new.reference is distinct from old.reference
      or new.order_number is distinct from old.order_number
      or new.provider_reference is distinct from old.provider_reference
      or new.ticket_id is distinct from old.ticket_id
      or new.event_id is distinct from old.event_id
      or new.tier_id is distinct from old.tier_id
      or new.seller_id is distinct from old.seller_id
      or new.channel is distinct from old.channel
      or new.amount_usd is distinct from old.amount_usd
      or new.currency is distinct from old.currency
    ) then
    raise exception 'A terminal payment attempt cannot be changed';
  end if;

  return new;
end;
$$;

drop trigger if exists payment_attempts_prevent_terminal_mutation
  on public.payment_attempts;
create trigger payment_attempts_prevent_terminal_mutation
before update on public.payment_attempts
for each row execute function public.prevent_terminal_payment_mutation();

revoke all on function public.prevent_terminal_payment_mutation()
  from public, anon, authenticated, service_role;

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
        join public.ticket_tiers tier
          on tier.id = new.tier_id
        where attempt.ticket_id = new.id
          and attempt.status = 'success'
          and attempt.event_id = new.event_id
          and attempt.tier_id = new.tier_id
          and attempt.seller_id is not distinct from new.seller_id
          and attempt.channel = new.channel
          and attempt.amount_usd = tier.price_usd
          and attempt.currency = 'USD'
          and nullif(trim(attempt.reference), '') is not null
          and nullif(trim(attempt.order_number), '') is not null
          and nullif(trim(attempt.provider_reference), '') is not null
      ) then
      raise exception
        'Ticket activation requires a matching successful payment with transaction, order, amount and currency';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists tickets_require_payment_on_insert
  on public.tickets;
create trigger tickets_require_payment_on_insert
before insert on public.tickets
for each row execute function public.require_confirmed_payment_for_ticket_activation();

drop trigger if exists tickets_require_payment_on_activation
  on public.tickets;
create trigger tickets_require_payment_on_activation
before update of status, payment_confirmed on public.tickets
for each row execute function public.require_confirmed_payment_for_ticket_activation();

revoke all on function public.require_confirmed_payment_for_ticket_activation()
  from public, anon, authenticated, service_role;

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
      join public.ticket_tiers tier
        on tier.id = ticket.tier_id
      where ticket.id = new.ticket_id
        and ticket.status::text in ('valid', 'used')
        and ticket.payment_confirmed
        and ticket.event_id = new.event_id
        and ticket.tier_id = new.tier_id
        and ticket.seller_id is not distinct from new.seller_id
        and ticket.channel = new.channel
        and tier.price_usd = new.amount_usd
        and new.currency = 'USD'
        and nullif(trim(new.reference), '') is not null
        and nullif(trim(new.order_number), '') is not null
        and nullif(trim(new.provider_reference), '') is not null
    ) then
    raise exception
      'A successful payment must activate exactly its matching ticket';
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

create or replace function public.prevent_payment_attempt_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Payment attempts cannot be deleted';
end;
$$;

drop trigger if exists payment_attempts_prevent_delete
  on public.payment_attempts;
create trigger payment_attempts_prevent_delete
before delete on public.payment_attempts
for each row execute function public.prevent_payment_attempt_delete();

revoke all on function public.prevent_payment_attempt_delete()
  from public, anon, authenticated, service_role;

drop function public.confirm_mock_payment(text, text, boolean);

create function public.confirm_mock_payment(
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
  v_provider_reference text;
  v_late_success_reference text;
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
              'amount_usd', v_attempt.amount_usd,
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
            'amount_usd', v_attempt.amount_usd,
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
    or v_attempt.currency <> 'USD'
    or v_attempt.order_number <> v_attempt.reference then
    raise exception
      'Payment reference, order, ticket or currency does not match';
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

  if v_attempt.amount_usd <> v_tier.price_usd then
    raise exception 'Payment amount does not match ticket price';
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
          'amount_usd', v_attempt.amount_usd,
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
        'order_number', v_attempt.order_number,
        'provider_reference', v_provider_reference,
        'ticket_id', v_ticket.id,
        'amount_usd', v_attempt.amount_usd,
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
          'amount_usd', v_attempt.amount_usd,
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
        'order_number', v_attempt.order_number,
        'ticket_id', v_ticket.id,
        'amount_usd', v_attempt.amount_usd,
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

revoke all on function public.confirm_flexpay_payment(text, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.initiate_flexpay_payment(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;

revoke all on function public.sell_ticket(uuid, uuid, text, text, boolean, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.record_seller_settlement(uuid, numeric, text)
  from public, anon, authenticated, service_role;

alter table public.tickets enable row level security;
alter table public.payment_attempts enable row level security;

revoke all on table public.tickets from public, anon, authenticated;
grant select on table public.tickets to authenticated;
grant all privileges on table public.tickets to service_role;

revoke all on table public.payment_attempts from public, anon, authenticated;
grant select on table public.payment_attempts to authenticated;
grant all privileges on table public.payment_attempts to service_role;

grant usage on schema public to authenticated, service_role;
