alter table public.profiles
  add column if not exists phone text;

grant usage on schema public to anon, authenticated, service_role;
grant select on table public.profiles to authenticated;
grant all privileges on table public.profiles to service_role;
