create or replace function public.confirm_flexpay_payment(
  p_reference text,
  p_outcome text,
  p_order_number text default null,
  p_provider_reference text default null,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.payment_attempts%rowtype;
  v_ticket public.tickets%rowtype;
  v_outcome text;
begin
  v_outcome := lower(trim(p_outcome));
  if v_outcome not in ('success', 'failed', 'expired', 'cancelled') then
    raise exception 'Invalid FlexPay payment outcome';
  end if;

  select *
  into v_attempt
  from public.payment_attempts
  where reference = trim(p_reference)
    and provider = 'flexpay'
  for update;

  if not found then
    raise exception 'FlexPay payment reference not found';
  end if;

  if v_attempt.status in ('success', 'failed', 'expired', 'cancelled') then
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
    raise exception 'FlexPay ticket not found';
  end if;

  if v_outcome = 'success' then
    if nullif(trim(p_order_number), '') is null then
      raise exception 'FlexPay orderNumber is required';
    end if;

    update public.payment_attempts
    set status = 'success',
        order_number = trim(p_order_number),
        provider_reference = nullif(trim(p_provider_reference), ''),
        confirmed_at = timezone('utc', now()),
        provider_payload = p_payload,
        updated_at = timezone('utc', now())
    where id = v_attempt.id;

    update public.tickets
    set status = 'valid',
        payment_confirmed = true,
        updated_at = timezone('utc', now())
    where id = v_ticket.id;
  else
    update public.payment_attempts
    set status = v_outcome,
        order_number = nullif(trim(p_order_number), ''),
        provider_reference = nullif(trim(p_provider_reference), ''),
        confirmed_at = timezone('utc', now()),
        provider_payload = p_payload,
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
    case v_outcome
      when 'success' then 'flexpay_payment_confirmed'
      else 'flexpay_payment_terminal'
    end,
    'payment_attempt',
    v_attempt.id,
    p_payload || jsonb_build_object(
      'provider', 'flexpay',
      'reference', v_attempt.reference,
      'ticket_id', v_ticket.id,
      'order_number', nullif(trim(p_order_number), ''),
      'outcome', v_outcome
    )
  );

  return jsonb_build_object(
    'idempotent', false,
    'status', v_outcome,
    'ticket_id', v_ticket.id,
    'reference', v_attempt.reference
  );
end;
$$;

revoke all on function public.confirm_flexpay_payment(text, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.confirm_flexpay_payment(text, text, text, text, jsonb)
  to service_role;

grant usage on schema public to authenticated, service_role;
