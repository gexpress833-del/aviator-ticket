create table public.seller_wallets (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete restrict,
  currency text not null check (currency in ('USD', 'CDF')),
  available_balance numeric(18, 2) not null default 0
    check (available_balance >= 0),
  pending_balance numeric(18, 2) not null default 0
    check (pending_balance >= 0),
  reserved_balance numeric(18, 2) not null default 0
    check (reserved_balance >= 0),
  withdrawn_total numeric(18, 2) not null default 0
    check (withdrawn_total >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint seller_wallets_seller_currency_unique unique (seller_id, currency),
  constraint seller_wallets_id_seller_currency_unique
    unique (id, seller_id, currency)
);

create table public.wallet_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null,
  seller_id uuid not null,
  currency text not null check (currency in ('USD', 'CDF')),
  entry_type text not null check (
    entry_type in (
      'commission_credit',
      'commission_reversal',
      'withdrawal_reserve',
      'withdrawal_release',
      'withdrawal_debit',
      'adjustment'
    )
  ),
  amount numeric(18, 2) not null check (amount > 0),
  direction text not null check (direction in ('credit', 'debit')),
  idempotency_key text not null unique
    check (length(trim(idempotency_key)) between 1 and 200),
  reference_type text,
  reference_id uuid,
  related_entry_id uuid
    references public.wallet_ledger_entries(id) on delete restrict,
  is_simulated boolean not null default false,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default timezone('utc', now()),
  constraint wallet_ledger_entries_wallet_owner_currency_fk
    foreign key (wallet_id, seller_id, currency)
    references public.seller_wallets(id, seller_id, currency)
    on delete restrict,
  constraint wallet_ledger_entries_type_direction_check check (
    (entry_type = 'commission_credit' and direction = 'credit')
    or (entry_type = 'commission_reversal' and direction = 'debit')
    or (entry_type = 'withdrawal_reserve' and direction = 'debit')
    or (entry_type = 'withdrawal_release' and direction = 'credit')
    or (entry_type = 'withdrawal_debit' and direction = 'debit')
    or entry_type = 'adjustment'
  ),
  constraint wallet_ledger_entries_related_not_self_check
    check (related_entry_id is distinct from id)
);

comment on column public.wallet_ledger_entries.is_simulated is
  'Simulated movements are recorded for traceability and never change real wallet balances.';

create index wallet_ledger_entries_seller_history_idx
  on public.wallet_ledger_entries(seller_id, currency, created_at desc, id desc);
create index wallet_ledger_entries_wallet_history_idx
  on public.wallet_ledger_entries(wallet_id, created_at desc, id desc);
create index wallet_ledger_entries_related_entry_idx
  on public.wallet_ledger_entries(related_entry_id)
  where related_entry_id is not null;

alter table public.seller_wallets enable row level security;
alter table public.wallet_ledger_entries enable row level security;

drop policy if exists "Sellers and admins read seller wallets"
  on public.seller_wallets;
create policy "Sellers and admins read seller wallets"
on public.seller_wallets
for select
to authenticated
using (
  (
    seller_id = auth.uid()
    and public.has_profile_role('vendeur')
  )
  or public.is_admin()
);

drop policy if exists "Sellers and admins read wallet ledger"
  on public.wallet_ledger_entries;
create policy "Sellers and admins read wallet ledger"
on public.wallet_ledger_entries
for select
to authenticated
using (
  (
    seller_id = auth.uid()
    and public.has_profile_role('vendeur')
  )
  or public.is_admin()
);

revoke all on table public.seller_wallets
  from public, anon, authenticated, service_role;
grant select on table public.seller_wallets
  to authenticated, service_role;

revoke all on table public.wallet_ledger_entries
  from public, anon, authenticated, service_role;
grant select on table public.wallet_ledger_entries
  to authenticated, service_role;

create or replace function public.prevent_wallet_ledger_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  raise exception 'Wallet ledger entries are immutable';
end;
$$;

revoke all on function public.prevent_wallet_ledger_mutation()
  from public, anon, authenticated, service_role;

create trigger wallet_ledger_entries_immutable
before update or delete on public.wallet_ledger_entries
for each row execute function public.prevent_wallet_ledger_mutation();

create or replace function public.initialize_seller_wallets_for_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.role = 'vendeur' then
    insert into public.seller_wallets (seller_id, currency)
    values (new.id, 'USD'), (new.id, 'CDF')
    on conflict (seller_id, currency) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function public.initialize_seller_wallets_for_profile()
  from public, anon, authenticated, service_role;

create trigger profiles_initialize_seller_wallets
after insert or update of role on public.profiles
for each row execute function public.initialize_seller_wallets_for_profile();

insert into public.seller_wallets (seller_id, currency)
select profile.id, currency.code
from public.profiles profile
cross join (values ('USD'), ('CDF')) as currency(code)
where profile.role = 'vendeur'
on conflict (seller_id, currency) do nothing;

create or replace function public.admin_initialize_seller_wallets(
  p_seller_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_seller public.profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for share;

  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  if p_seller_id is null then
    raise exception 'Seller is required';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = p_seller_id
  for share;

  if not found or v_seller.role <> 'vendeur' then
    raise exception 'Seller profile not found';
  end if;

  insert into public.seller_wallets (seller_id, currency)
  values (v_seller.id, 'USD'), (v_seller.id, 'CDF')
  on conflict (seller_id, currency) do nothing;

  return 2;
end;
$$;

revoke all on function public.admin_initialize_seller_wallets(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_initialize_seller_wallets(uuid)
  to authenticated;

create or replace function public.admin_post_seller_wallet_entry(
  p_seller_id uuid,
  p_currency text,
  p_entry_type text,
  p_amount numeric,
  p_direction text,
  p_idempotency_key text,
  p_reference_type text default null,
  p_reference_id uuid default null,
  p_related_entry_id uuid default null,
  p_is_simulated boolean default false,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_seller public.profiles%rowtype;
  v_wallet public.seller_wallets%rowtype;
  v_existing public.wallet_ledger_entries%rowtype;
  v_related public.wallet_ledger_entries%rowtype;
  v_entry_id uuid;
  v_reversed_amount numeric(18, 2);
  v_pending_debit numeric(18, 2);
  v_available_debit numeric(18, 2);
  v_amount numeric(18, 2);
  v_idempotency_key text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_admin
  from public.profiles
  where id = auth.uid()
  for share;

  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;

  if p_seller_id is null then
    raise exception 'Seller is required';
  end if;
  if p_currency is null or p_currency not in ('USD', 'CDF') then
    raise exception 'Currency must be USD or CDF';
  end if;
  if p_entry_type is null or p_entry_type not in (
    'commission_credit',
    'commission_reversal',
    'adjustment'
  ) then
    raise exception 'Entry type is not supported by this phase';
  end if;
  if p_direction is null or p_direction not in ('credit', 'debit') then
    raise exception 'Direction must be credit or debit';
  end if;
  if p_entry_type = 'commission_credit' and p_direction <> 'credit' then
    raise exception 'Commission credits must have credit direction';
  end if;
  if p_entry_type = 'commission_reversal' and p_direction <> 'debit' then
    raise exception 'Commission reversals must have debit direction';
  end if;
  if p_amount is null
    or p_amount <= 0
    or p_amount <> round(p_amount, 2)
    or p_amount > 9999999999999999.99 then
    raise exception 'Amount must be positive and exact to two decimals';
  end if;
  if p_is_simulated is null then
    raise exception 'Simulation status is required';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Metadata must be a JSON object';
  end if;
  v_idempotency_key := nullif(trim(p_idempotency_key), '');
  if v_idempotency_key is null or length(v_idempotency_key) > 200 then
    raise exception 'A valid idempotency key is required';
  end if;

  select *
  into v_seller
  from public.profiles
  where id = p_seller_id
  for share;

  if not found or v_seller.role <> 'vendeur' then
    raise exception 'Seller profile not found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_idempotency_key, 0));

  select *
  into v_existing
  from public.wallet_ledger_entries
  where idempotency_key = v_idempotency_key
  for update;

  if found then
    if v_existing.seller_id <> p_seller_id
      or v_existing.currency <> p_currency
      or v_existing.entry_type <> p_entry_type
      or v_existing.amount <> p_amount
      or v_existing.direction <> p_direction
      or v_existing.reference_type is distinct from nullif(trim(p_reference_type), '')
      or v_existing.reference_id is distinct from p_reference_id
      or v_existing.related_entry_id is distinct from p_related_entry_id
      or v_existing.is_simulated <> p_is_simulated then
      raise exception 'Idempotency key was already used for another wallet movement';
    end if;

    return v_existing.id;
  end if;

  select *
  into v_wallet
  from public.seller_wallets
  where seller_id = p_seller_id
    and currency = p_currency
  for update;

  if not found then
    raise exception 'Seller wallet is not initialized';
  end if;

  v_amount := p_amount::numeric(18, 2);

  if p_entry_type = 'commission_credit' then
    if not p_is_simulated then
      update public.seller_wallets
      set pending_balance = pending_balance + v_amount,
          updated_at = timezone('utc', now())
      where id = v_wallet.id;
    end if;
  elsif p_entry_type = 'commission_reversal' then
    if p_related_entry_id is null then
      raise exception 'Commission reversal must reference its original credit';
    end if;

    select *
    into v_related
    from public.wallet_ledger_entries
    where id = p_related_entry_id
      and wallet_id = v_wallet.id
      and seller_id = p_seller_id
      and currency = p_currency
    for update;

    if not found
      or v_related.entry_type <> 'commission_credit'
      or v_related.direction <> 'credit'
      or v_related.wallet_id <> v_wallet.id
      or v_related.seller_id <> p_seller_id
      or v_related.currency <> p_currency
      or v_related.is_simulated <> p_is_simulated then
      raise exception 'Reversal must match an original commission credit';
    end if;

    select coalesce(sum(amount), 0)
    into v_reversed_amount
    from public.wallet_ledger_entries
    where related_entry_id = v_related.id
      and entry_type = 'commission_reversal';

    if v_reversed_amount + v_amount > v_related.amount then
      raise exception 'Commission reversals cannot exceed the original credit';
    end if;
    if not p_is_simulated then
      if v_wallet.pending_balance + v_wallet.available_balance < v_amount then
        raise exception 'Wallet balance is insufficient for this reversal';
      end if;

      v_pending_debit := least(v_wallet.pending_balance, v_amount);
      v_available_debit := v_amount - v_pending_debit;

      update public.seller_wallets
      set pending_balance = pending_balance - v_pending_debit,
          available_balance = available_balance - v_available_debit,
          updated_at = timezone('utc', now())
      where id = v_wallet.id;
    end if;
  else
    if p_related_entry_id is not null then
      raise exception 'Adjustments cannot reference another ledger entry';
    end if;

    if p_is_simulated then
      null;
    elsif p_direction = 'credit' then
      update public.seller_wallets
      set available_balance = available_balance + v_amount,
          updated_at = timezone('utc', now())
      where id = v_wallet.id;
    else
      if v_wallet.available_balance < v_amount then
        raise exception 'Available balance is insufficient for this adjustment';
      end if;

      update public.seller_wallets
      set available_balance = available_balance - v_amount,
          updated_at = timezone('utc', now())
      where id = v_wallet.id;
    end if;
  end if;

  insert into public.wallet_ledger_entries (
    wallet_id,
    seller_id,
    currency,
    entry_type,
    amount,
    direction,
    idempotency_key,
    reference_type,
    reference_id,
    related_entry_id,
    is_simulated,
    metadata
  )
  values (
    v_wallet.id,
    p_seller_id,
    p_currency,
    p_entry_type,
    v_amount,
    p_direction,
    v_idempotency_key,
    nullif(trim(p_reference_type), ''),
    p_reference_id,
    p_related_entry_id,
    p_is_simulated,
    p_metadata
  )
  returning id into v_entry_id;

  insert into public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_admin.id,
    'seller_wallet_entry_posted',
    'wallet_ledger_entry',
    v_entry_id,
    jsonb_build_object(
      'seller_id', p_seller_id,
      'wallet_id', v_wallet.id,
      'currency', p_currency,
      'entry_type', p_entry_type,
      'amount', v_amount,
      'direction', p_direction,
      'idempotency_key', v_idempotency_key,
      'is_simulated', p_is_simulated
    )
  );

  return v_entry_id;
end;
$$;

revoke all on function public.admin_post_seller_wallet_entry(
  uuid, text, text, numeric, text, text, text, uuid, uuid, boolean, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.admin_post_seller_wallet_entry(
  uuid, text, text, numeric, text, text, text, uuid, uuid, boolean, jsonb
) to authenticated;

create or replace function public.get_seller_wallets(
  p_seller_id uuid default null
)
returns setof public.seller_wallets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_seller_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = auth.uid()
  for share;

  if not found or not v_profile.is_active
    or v_profile.role not in ('vendeur', 'admin') then
    raise exception 'Active seller or admin role required';
  end if;

  if v_profile.role = 'vendeur' then
    if p_seller_id is not null and p_seller_id <> v_profile.id then
      raise exception 'Sellers can only read their own wallets';
    end if;
    v_seller_id := v_profile.id;
  else
    v_seller_id := p_seller_id;
  end if;

  return query
  select wallet.*
  from public.seller_wallets wallet
  where v_seller_id is null or wallet.seller_id = v_seller_id
  order by wallet.seller_id, wallet.currency;
end;
$$;

revoke all on function public.get_seller_wallets(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_seller_wallets(uuid)
  to authenticated;

create or replace function public.get_wallet_ledger_entries(
  p_seller_id uuid default null,
  p_currency text default null,
  p_limit integer default 100
)
returns setof public.wallet_ledger_entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_seller_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = auth.uid()
  for share;

  if not found or not v_profile.is_active
    or v_profile.role not in ('vendeur', 'admin') then
    raise exception 'Active seller or admin role required';
  end if;

  if p_currency is not null and p_currency not in ('USD', 'CDF') then
    raise exception 'Currency must be USD or CDF';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Limit must be between 1 and 500';
  end if;

  if v_profile.role = 'vendeur' then
    if p_seller_id is not null and p_seller_id <> v_profile.id then
      raise exception 'Sellers can only read their own wallet history';
    end if;
    v_seller_id := v_profile.id;
  else
    v_seller_id := p_seller_id;
  end if;

  return query
  select entry.*
  from public.wallet_ledger_entries entry
  where (v_seller_id is null or entry.seller_id = v_seller_id)
    and (p_currency is null or entry.currency = p_currency)
  order by entry.created_at desc, entry.id desc
  limit p_limit;
end;
$$;

revoke all on function public.get_wallet_ledger_entries(uuid, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.get_wallet_ledger_entries(uuid, text, integer)
  to authenticated;

grant usage on schema public to authenticated, service_role;
