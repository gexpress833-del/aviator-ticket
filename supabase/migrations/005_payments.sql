alter table public.tickets
  add column if not exists seller_id uuid;

alter table public.tickets
  alter column seller_id drop not null;

alter table public.tickets
  add column if not exists buyer_name text,
  add column if not exists buyer_phone text;

create table if not exists public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  provider text not null default 'mock',
  event_id uuid not null references public.events(id),
  tier_id uuid not null references public.ticket_tiers(id),
  ticket_id uuid references public.tickets(id),
  buyer_name text,
  buyer_phone text,
  amount_usd numeric(12, 2) not null check (amount_usd >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'success', 'failed', 'cancelled')),
  provider_payload jsonb not null default '{}'::jsonb,
  confirmed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists payment_attempts_status_idx
  on public.payment_attempts(status);
create index if not exists payment_attempts_ticket_id_idx
  on public.payment_attempts(ticket_id);
create index if not exists payment_attempts_created_at_idx
  on public.payment_attempts(created_at desc);

alter table public.payment_attempts enable row level security;

drop policy if exists "Payment attempts server only" on public.payment_attempts;
create policy "Payment attempts server only"
on public.payment_attempts for select
to authenticated
using (public.is_admin());

grant usage on schema public to anon, authenticated, service_role;
grant select on table public.payment_attempts to authenticated;
grant all privileges on table public.payment_attempts to service_role;

create or replace function public.initiate_mock_payment(
  p_event_id uuid,
  p_tier_id uuid,
  p_buyer_name text,
  p_buyer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier public.ticket_tiers%rowtype;
  v_event public.events%rowtype;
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
    raise exception 'Event is not available';
  end if;

  if v_tier.sold_count >= v_tier.total_quota then
    raise exception 'Ticket quota exhausted';
  end if;

  v_reference := 'MOCK-' || replace(gen_random_uuid()::text, '-', '');
  v_ticket_code := 'AVI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  v_qr_token := replace(gen_random_uuid()::text, '-', '');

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
    null,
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
    'amount_usd', v_tier.price_usd
  );
end;
$$;

revoke all on function public.initiate_mock_payment(uuid, uuid, text, text) from public, anon;
grant execute on function public.initiate_mock_payment(uuid, uuid, text, text) to service_role;

create or replace function public.confirm_mock_payment(
  p_reference text,
  p_outcome text,
  p_webhook boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.payment_attempts%rowtype;
  v_ticket public.tickets%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_previous_status text;
begin
  if p_outcome not in ('success', 'failed', 'cancelled') then
    raise exception 'Invalid payment outcome';
  end if;

  select *
  into v_attempt
  from public.payment_attempts
  where reference = trim(p_reference)
  for update;

  if not found then
    raise exception 'Payment reference not found';
  end if;

  v_previous_status := v_attempt.status;

  if v_previous_status = 'success' then
    return jsonb_build_object(
      'idempotent', true,
      'status', 'success',
      'ticket_id', v_attempt.ticket_id,
      'reference', v_attempt.reference
    );
  end if;

  if v_previous_status in ('failed', 'cancelled') then
    return jsonb_build_object(
      'idempotent', true,
      'status', v_previous_status,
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

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_attempt.tier_id
  for update;

  if not found then
    raise exception 'Ticket tier not found';
  end if;

  if p_outcome = 'success' then
    if v_attempt.status = 'pending'
      and v_ticket.status = 'pending' then
      update public.payment_attempts
      set status = 'success',
          confirmed_at = timezone('utc', now()),
          provider_payload = provider_payload || jsonb_build_object(
            'outcome', 'success',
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
          'reference', v_attempt.reference,
          'ticket_id', v_ticket.id,
          'webhook', p_webhook
        )
      );
    end if;

    return jsonb_build_object(
      'idempotent', v_attempt.status <> 'pending',
      'status', 'success',
      'ticket_id', v_ticket.id,
      'reference', v_attempt.reference
    );
  end if;

  if v_attempt.status = 'pending'
    and v_ticket.status = 'pending' then
    update public.payment_attempts
    set status = p_outcome,
        confirmed_at = timezone('utc', now()),
        provider_payload = provider_payload || jsonb_build_object(
          'outcome', p_outcome,
          'webhook', p_webhook
        ),
        updated_at = timezone('utc', now())
    where id = v_attempt.id;

    update public.tickets
    set status = 'cancelled',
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
      'payment_failed',
      'payment_attempt',
      v_attempt.id,
      jsonb_build_object(
        'provider', 'mock',
        'reference', v_attempt.reference,
        'ticket_id', v_ticket.id,
        'outcome', p_outcome,
        'webhook', p_webhook
      )
    );
  end if;

  return jsonb_build_object(
    'idempotent', v_attempt.status <> 'pending',
    'status', p_outcome,
    'ticket_id', v_ticket.id,
    'reference', v_attempt.reference
  );
end;
$$;

revoke all on function public.confirm_mock_payment(text, text, boolean) from public, anon;
grant execute on function public.confirm_mock_payment(text, text, boolean) to service_role;
