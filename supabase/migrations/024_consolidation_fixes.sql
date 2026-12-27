create or replace function public.verify_ticket(p_input text default null)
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

  if not found
    or not v_verifier.is_active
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
  where ticket_id = v_ticket.id
  for share;

  if not found
    or v_attempt.status <> 'success'
    or v_attempt.event_id <> v_ticket.event_id
    or v_attempt.tier_id <> v_ticket.tier_id
    or v_attempt.seller_id is distinct from v_ticket.seller_id
    or v_attempt.channel <> v_ticket.channel
    or v_attempt.currency is distinct from v_ticket.currency
    or v_attempt.base_price is distinct from v_ticket.base_price
    or v_attempt.seller_markup is distinct from v_ticket.seller_markup
    or v_attempt.total_price is distinct from v_ticket.total_price
    or v_attempt.seller_commission_amount
      is distinct from v_ticket.seller_commission_amount
    or v_attempt.platform_share_amount
      is distinct from v_ticket.platform_share_amount
    or v_attempt.commission_rule_snapshot
      is distinct from v_ticket.commission_rule_snapshot
    or v_attempt.amount_usd is distinct from v_ticket.total_price
    or v_attempt.currency not in ('USD', 'CDF')
    or v_ticket.total_price
      <> v_ticket.base_price + v_ticket.seller_markup
    or v_ticket.seller_commission_amount
      + v_ticket.platform_share_amount
      <> v_ticket.seller_markup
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
