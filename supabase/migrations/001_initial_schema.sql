create extension if not exists pgcrypto;

create type public.profile_role as enum (
  'admin',
  'vendeur',
  'verificateur'
);

create type public.ticket_status as enum (
  'pending',
  'valid',
  'used',
  'cancelled',
  'refunded'
);

create type public.point_transaction_type as enum (
  'sale_reward',
  'payout',
  'adjustment',
  'reversal'
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  starts_at timestamptz,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'cancelled', 'completed')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.profile_role not null default 'vendeur',
  points_balance numeric(12, 2) not null default 0
    check (points_balance >= 0),
  max_unsettled_cash numeric(12, 2) not null default 0
    check (max_unsettled_cash >= 0),
  is_active boolean not null default false,
  display_name text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.ticket_tiers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete restrict,
  name text not null,
  price_usd numeric(12, 2) not null check (price_usd >= 0),
  total_quota integer not null check (total_quota >= 0),
  sold_count integer not null default 0 check (sold_count >= 0),
  seller_points numeric(12, 2) not null default 0
    check (seller_points >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint ticket_tiers_sold_within_quota check (sold_count <= total_quota)
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete restrict,
  tier_id uuid not null references public.ticket_tiers(id) on delete restrict,
  seller_id uuid not null references public.profiles(id),
  ticket_code text not null,
  qr_token text not null unique,
  status public.ticket_status not null default 'pending',
  payment_confirmed boolean not null default false,
  verified_by uuid references public.profiles(id),
  used_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint tickets_ticket_code_unique_per_event unique (event_id, ticket_code),
  constraint tickets_used_fields_consistent check (
    (status = 'used' and verified_by is not null and used_at is not null)
    or (status <> 'used' and verified_by is null and used_at is null)
  )
);

create table public.point_transactions (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  ticket_id uuid references public.tickets(id) on delete set null,
  type public.point_transaction_type not null,
  points numeric(12, 2) not null,
  balance_after numeric(12, 2) not null,
  reason text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default timezone('utc', now())
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index tickets_event_id_idx on public.tickets(event_id);
create index tickets_tier_id_idx on public.tickets(tier_id);
create index tickets_seller_id_idx on public.tickets(seller_id);
create index tickets_status_idx on public.tickets(status);
create index point_transactions_seller_id_idx on public.point_transactions(seller_id);
create index point_transactions_created_at_idx on public.point_transactions(created_at desc);
create index audit_logs_actor_id_idx on public.audit_logs(actor_id);
create index audit_logs_created_at_idx on public.audit_logs(created_at desc);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role, is_active)
  values (new.id, 'vendeur', false)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active
  );
$$;

create or replace function public.has_profile_role(p_role public.profile_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = p_role
      and is_active
  );
$$;

alter table public.events enable row level security;
alter table public.profiles enable row level security;
alter table public.ticket_tiers enable row level security;
alter table public.tickets enable row level security;
alter table public.point_transactions enable row level security;
alter table public.audit_logs enable row level security;

create policy "Events readable by everyone"
on public.events for select
to anon, authenticated
using (true);

create policy "Admins manage events"
on public.events for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Profiles readable by owner"
on public.profiles for select
to authenticated
using (id = auth.uid());

create policy "Profiles readable by admins"
on public.profiles for select
to authenticated
using (public.is_admin());

create policy "Admins manage profiles"
on public.profiles for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Ticket tiers readable by everyone"
on public.ticket_tiers for select
to anon, authenticated
using (true);

create policy "Admins manage ticket tiers"
on public.ticket_tiers for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Sellers read own tickets"
on public.tickets for select
to authenticated
using (seller_id = auth.uid());

create policy "Verifiers and admins read tickets"
on public.tickets for select
to authenticated
using (
  public.is_admin()
  or public.has_profile_role('verificateur')
);

create policy "Admins manage tickets"
on public.tickets for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Sellers read own point transactions"
on public.point_transactions for select
to authenticated
using (seller_id = auth.uid());

create policy "Admins read point transactions"
on public.point_transactions for select
to authenticated
using (public.is_admin());

create policy "Admins manage point transactions"
on public.point_transactions for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Admins read audit logs"
on public.audit_logs for select
to authenticated
using (public.is_admin());

create or replace function public.sell_ticket(
  p_event_id uuid,
  p_tier_id uuid,
  p_ticket_code text,
  p_qr_token text,
  p_payment_confirmed boolean default true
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
  v_pending_cash numeric(12, 2);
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
    select coalesce(sum(tt.price_usd), 0)
    into v_pending_cash
    from public.tickets t
    join public.ticket_tiers tt on tt.id = t.tier_id
    where t.seller_id = v_seller.id
      and t.status = 'pending';

    if v_pending_cash + v_tier.price_usd > v_seller.max_unsettled_cash then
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
    payment_confirmed
  )
  values (
    p_event_id,
    p_tier_id,
    v_seller.id,
    trim(p_ticket_code),
    trim(p_qr_token),
    v_status,
    p_payment_confirmed
  )
  returning id into v_ticket_id;

  update public.ticket_tiers
  set sold_count = sold_count + 1,
      updated_at = timezone('utc', now())
  where id = p_tier_id;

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
      'Points credited for confirmed ticket sale',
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
      'status', v_status
    )
  );

  return v_ticket_id;
end;
$$;

revoke all on function public.sell_ticket(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.sell_ticket(uuid, uuid, text, text, boolean) to authenticated;

create or replace function public.verify_ticket(p_qr_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_verifier public.profiles%rowtype;
  v_ticket public.tickets%rowtype;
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

  if nullif(trim(p_qr_token), '') is null then
    raise exception 'QR token is required';
  end if;

  select *
  into v_ticket
  from public.tickets
  where qr_token = trim(p_qr_token)
  for update;

  if not found then
    raise exception 'Ticket not found';
  end if;

  if v_ticket.status <> 'valid' or not v_ticket.payment_confirmed then
    raise exception 'Ticket is not valid or has already been processed';
  end if;

  update public.tickets
  set status = 'used',
      verified_by = v_verifier.id,
      used_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  where id = v_ticket.id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_verifier.id,
    'ticket_verified',
    'ticket',
    v_ticket.id,
    jsonb_build_object(
      'previous_status', 'valid',
      'new_status', 'used',
      'points_credited_to_verifier', false
    )
  );

  return v_ticket.id;
end;
$$;

revoke all on function public.verify_ticket(text) from public, anon;
grant execute on function public.verify_ticket(text) to authenticated;
