drop function if exists public.sell_ticket(uuid, uuid, text, text, boolean);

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
