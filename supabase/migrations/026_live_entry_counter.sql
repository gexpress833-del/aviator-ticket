-- Public catalogue exposes only a boolean; never publish exact ticket counts.
revoke select (total_quota, sold_count) on table public.ticket_tiers
  from public, anon, authenticated;

drop view if exists public.public_ticket_tier_availability;

create view public.public_ticket_tier_availability
with (security_barrier = true)
as
select
  tier.id,
  tier.event_id,
  tier.name,
  tier.price_usd,
  tier.price_cdf,
  (
    greatest(
      tier.total_quota
        - seller_stock.allocated_quantity
        - public_sales.reserved_quantity,
      0
    ) > 0
  ) as is_available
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
  from public, anon, authenticated, service_role;
grant select on table public.public_ticket_tier_availability
  to anon, authenticated, service_role;

create index if not exists tickets_event_status_idx
  on public.tickets (event_id, status);

create or replace function public.get_event_entry_count(p_event_id uuid)
returns table (
  event_id uuid,
  checked_in_count bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = auth.uid();

  if not found
    or not v_profile.is_active
    or v_profile.role not in ('verificateur', 'admin') then
    raise exception 'Active verifier or admin role required';
  end if;

  return query
  select
    p_event_id,
    count(*)::bigint
  from public.tickets ticket
  where ticket.event_id = p_event_id
    and ticket.status::text = 'used'
    and ticket.used_at is not null;
end;
$$;

revoke all on function public.get_event_entry_count(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_event_entry_count(uuid)
  to authenticated;

notify pgrst, 'reload schema';
