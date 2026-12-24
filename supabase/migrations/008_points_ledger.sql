alter table public.point_transactions
  add column if not exists reference text,
  add column if not exists reversal_of uuid references public.point_transactions(id);

create unique index if not exists point_transactions_sale_reward_unique
  on public.point_transactions(ticket_id)
  where type = 'sale_reward';

create unique index if not exists point_transactions_reversal_unique
  on public.point_transactions(reversal_of)
  where reversal_of is not null;

grant usage on schema public to anon, authenticated, service_role;
grant select on table public.point_transactions to authenticated;
grant all privileges on table public.point_transactions to service_role;

create or replace function public.credit_confirmed_sale_points(
  p_ticket_id uuid
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket public.tickets%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_seller public.profiles%rowtype;
  v_existing uuid;
  v_new_balance numeric(12, 2);
begin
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
  into v_tier
  from public.ticket_tiers
  where id = v_ticket.tier_id
  for update;

  if v_tier.seller_points <= 0 then
    return 0;
  end if;

  select *
  into v_seller
  from public.profiles
  where id = v_ticket.seller_id
  for update;

  if not found or v_seller.role <> 'vendeur' then
    raise exception 'Seller not found';
  end if;

  v_new_balance := v_seller.points_balance + v_tier.seller_points;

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
    'Points credited for confirmed ticket sale',
    v_ticket.ticket_code,
    v_seller.id
  );

  return v_tier.seller_points;
end;
$$;

revoke all on function public.credit_confirmed_sale_points(uuid) from public, anon;
grant execute on function public.credit_confirmed_sale_points(uuid) to authenticated, service_role;

create or replace function public.reverse_ticket_points(
  p_ticket_id uuid,
  p_reason text
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket public.tickets%rowtype;
  v_reward public.point_transactions%rowtype;
  v_seller public.profiles%rowtype;
  v_reversal numeric(12, 2);
  v_new_balance numeric(12, 2);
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
  limit 1;

  if v_existing is not null then
    return 0;
  end if;

  select *
  into v_seller
  from public.profiles
  where id = v_ticket.seller_id
  for update;

  v_reversal := v_reward.points;
  v_new_balance := greatest(v_seller.points_balance - v_reversal, 0);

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
    trim(p_reason),
    v_ticket.ticket_code,
    v_reward.id,
    auth.uid()
  );

  return v_reversal;
end;
$$;

revoke all on function public.reverse_ticket_points(uuid, text) from public, anon;
grant execute on function public.reverse_ticket_points(uuid, text) to authenticated, service_role;

create or replace function public.pay_seller_points(
  p_seller_id uuid,
  p_amount numeric,
  p_reason text
)
returns numeric
language plpgsql
security definer
set search_path = public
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

  if not found or not v_admin.is_active
    or v_admin.role <> 'admin' then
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
    reason,
    created_by
  )
  values (
    v_seller.id,
    null,
    'payout',
    -p_amount,
    v_new_balance,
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

revoke all on function public.pay_seller_points(uuid, numeric, text) from public, anon;
grant execute on function public.pay_seller_points(uuid, numeric, text) to authenticated;

create or replace function public.adjust_seller_points(
  p_seller_id uuid,
  p_amount numeric,
  p_reason text
)
returns numeric
language plpgsql
security definer
set search_path = public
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

  if not found or not v_admin.is_active
    or v_admin.role <> 'admin' then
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

  v_new_balance := v_seller.points_balance + p_amount;
  if v_new_balance < 0 then
    raise exception 'Adjustment would create a negative points balance';
  end if;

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
    reason,
    created_by
  )
  values (
    v_seller.id,
    null,
    'adjustment',
    p_amount,
    v_new_balance,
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
    'seller_points_adjustment',
    'seller',
    v_seller.id,
    jsonb_build_object(
      'amount', p_amount,
      'reason', trim(p_reason),
      'balance_after', v_new_balance
    )
  );

  return p_amount;
end;
$$;

revoke all on function public.adjust_seller_points(uuid, numeric, text) from public, anon;
grant execute on function public.adjust_seller_points(uuid, numeric, text) to authenticated;

create or replace function public.handle_ticket_point_reversal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status is distinct from new.status
    and new.status in ('cancelled', 'refunded') then
    perform public.reverse_ticket_points(
      new.id,
      'Automatic reversal after ticket ' || new.status
    );
  end if;

  return new;
end;
$$;

drop trigger if exists reverse_ticket_points_on_cancellation on public.tickets;
create trigger reverse_ticket_points_on_cancellation
after update of status on public.tickets
for each row execute function public.handle_ticket_point_reversal();
