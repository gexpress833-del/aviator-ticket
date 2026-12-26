grant update (display_name, phone) on table public.profiles to authenticated;

create policy "Users update own profile details"
on public.profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());
