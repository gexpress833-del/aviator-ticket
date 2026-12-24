create or replace function public.admin_cancel_or_refund_ticket(
  p_ticket_id uuid,
  p_action text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.profiles%rowtype;
  v_ticket public.tickets%rowtype;
  v_tier public.ticket_tiers%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_action not in ('cancelled', 'refunded') then
    raise exception 'Invalid ticket action';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'A reason is required';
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

  select *
  into v_ticket
  from public.tickets
  where id = p_ticket_id
  for update;

  if not found then
    raise exception 'Ticket not found';
  end if;

  if v_ticket.status in ('cancelled', 'refunded', 'used') then
    raise exception 'Ticket cannot be changed from its current status';
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_ticket.tier_id
  for update;

  update public.tickets
  set status = p_action,
      payment_confirmed = false,
      verified_by = null,
      used_at = null,
      updated_at = timezone('utc', now())
  where id = v_ticket.id;

  update public.ticket_tiers
  set sold_count = greatest(sold_count - 1, 0),
      updated_at = timezone('utc', now())
  where id = v_tier.id;

  if v_ticket.seller_id is not null then
    perform public.reverse_ticket_points(
      v_ticket.id,
      trim(p_reason)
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
    v_admin.id,
    case
      when p_action = 'refunded' then 'ticket_refunded'
      else 'ticket_cancelled'
    end,
    'ticket',
    v_ticket.id,
    jsonb_build_object(
      'reason', trim(p_reason),
      'previous_status', v_ticket.status,
      'new_status', p_action
    )
  );

  return v_ticket.id;
end;
$$;

revoke all on function public.admin_cancel_or_refund_ticket(uuid, text, text) from public, anon;
grant execute on function public.admin_cancel_or_refund_ticket(uuid, text, text) to authenticated;
