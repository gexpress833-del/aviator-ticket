grant usage on schema public to anon, authenticated, service_role;

grant select on table public.events to anon, authenticated;
grant select on table public.ticket_tiers to anon, authenticated;

grant select on table public.profiles to authenticated;
grant select on table public.tickets to authenticated;
grant select on table public.point_transactions to authenticated;
grant select on table public.audit_logs to authenticated;

grant all privileges on table public.events to service_role;
grant all privileges on table public.profiles to service_role;
grant all privileges on table public.ticket_tiers to service_role;
grant all privileges on table public.tickets to service_role;
grant all privileges on table public.point_transactions to service_role;
grant all privileges on table public.audit_logs to service_role;
