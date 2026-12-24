alter table public.events
  add column if not exists description text;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_events_updated_at on public.events;
create trigger set_events_updated_at
before update on public.events
for each row execute function public.set_updated_at();

drop trigger if exists set_ticket_tiers_updated_at on public.ticket_tiers;
create trigger set_ticket_tiers_updated_at
before update on public.ticket_tiers
for each row execute function public.set_updated_at();
