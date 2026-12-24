create or replace function public.resolve_ticket_for_scan(
  p_input text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_verifier public.profiles%rowtype;
  v_ticket public.tickets%rowtype;
  v_tier public.ticket_tiers%rowtype;
  v_event public.events%rowtype;
  v_qr_token text;
  v_token_from_url text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_verifier
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or not v_verifier.is_active
    or (
      v_verifier.role <> 'verificateur'
      and v_verifier.role <> 'admin'
    ) then
    raise exception 'Active verifier or admin role required';
  end if;

  if nullif(trim(p_input), '') is null then
    raise exception 'Ticket input is required';
  end if;

  v_qr_token := trim(p_input);

  if v_qr_token ~* '^https?://' then
    begin
      v_token_from_url :=
        substring(v_qr_token from '[?&]token=([^&#]+)');
      if v_token_from_url is not null then
        v_qr_token := replace(v_token_from_url, '+', ' ');
      end if;
    exception
      when others then
        v_qr_token := trim(p_input);
    end;
  end if;

  select *
  into v_ticket
  from public.tickets
  where qr_token = v_qr_token
     or upper(ticket_code) = upper(v_qr_token)
  limit 1;

  if not found then
    return jsonb_build_object(
      'found', false,
      'status', 'not_found'
    );
  end if;

  select *
  into v_tier
  from public.ticket_tiers
  where id = v_ticket.tier_id;

  select *
  into v_event
  from public.events
  where id = v_ticket.event_id;

  return jsonb_build_object(
    'found', true,
    'ticket_id', v_ticket.id,
    'ticket_code', v_ticket.ticket_code,
    'qr_token', v_ticket.qr_token,
    'status', v_ticket.status,
    'payment_confirmed', v_ticket.payment_confirmed,
    'buyer_name', v_ticket.buyer_name,
    'tier_name', v_tier.name,
    'event_name', v_event.name,
    'used_at', v_ticket.used_at,
    'verified_by', v_ticket.verified_by
  );
end;
$$;

revoke all on function public.resolve_ticket_for_scan(text) from public, anon;
grant execute on function public.resolve_ticket_for_scan(text) to authenticated;
