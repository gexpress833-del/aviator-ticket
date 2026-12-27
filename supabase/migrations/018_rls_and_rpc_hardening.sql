alter table public.events enable row level security;
alter table public.ticket_tiers enable row level security;
alter table public.profiles enable row level security;

drop policy if exists "Events readable by everyone"
  on public.events;
create policy "Published events readable by everyone"
on public.events
for select
to anon, authenticated
using (status = 'published');

drop policy if exists "Ticket tiers readable by everyone"
  on public.ticket_tiers;
create policy "Published ticket tiers readable by public"
on public.ticket_tiers
for select
to anon
using (
  exists (
    select 1
    from public.events event
    where event.id = ticket_tiers.event_id
      and event.status = 'published'
  )
);

create policy "Sellers read allocated ticket tiers"
on public.ticket_tiers
for select
to authenticated
using (
  exists (
    select 1
    from public.seller_allocations allocation
    where allocation.tier_id = ticket_tiers.id
      and allocation.seller_id = auth.uid()
  )
);

revoke all on table public.events, public.ticket_tiers
  from anon;
grant select on table public.events, public.ticket_tiers
  to anon;
grant usage on schema public to anon, authenticated;
grant select on table public.events, public.ticket_tiers
  to authenticated;
grant select on public.public_ticket_tier_availability
  to anon, authenticated;

revoke all on table
  public.profiles,
  public.tickets,
  public.point_transactions,
  public.audit_logs,
  public.payment_attempts,
  public.seller_allocations,
  public.ticket_refund_requests,
  public.payment_refunds,
  public.seller_allocation_inventory
  from anon;

revoke update on table public.profiles
  from public, anon, authenticated;
revoke update (display_name, phone) on table public.profiles
  from public, anon, authenticated;
grant update (display_name, phone) on table public.profiles
  to authenticated;
