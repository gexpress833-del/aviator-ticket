alter table public.seller_withdrawal_methods
  add column if not exists min_amount numeric(18, 2) not null default 0
    check (min_amount >= 0),
  add column if not exists max_amount numeric(18, 2)
    check (max_amount is null or max_amount >= 0),
  add column if not exists requires_reference boolean not null default true;

alter table public.seller_withdrawal_methods
  drop constraint if exists seller_withdrawal_methods_amount_bounds_check,
  add constraint seller_withdrawal_methods_amount_bounds_check
    check (max_amount is null or max_amount >= min_amount);

create index if not exists seller_withdrawal_requests_status_currency_created_idx
  on public.seller_withdrawal_requests(status, currency, created_at desc);
create index if not exists seller_withdrawal_requests_seller_status_idx
  on public.seller_withdrawal_requests(seller_id, status);

create or replace function public.admin_upsert_withdrawal_method(
  p_method_id uuid,
  p_currency text,
  p_label text,
  p_provider_code text,
  p_instructions text,
  p_is_active boolean,
  p_min_amount numeric,
  p_max_amount numeric,
  p_requires_reference boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_method_id uuid;
  v_min numeric(18, 2);
  v_max numeric(18, 2);
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_admin from public.profiles where id = auth.uid() for share;
  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;
  if p_currency not in ('USD', 'CDF') then raise exception 'Invalid currency'; end if;
  if nullif(trim(p_label), '') is null or length(trim(p_label)) > 120 then
    raise exception 'Valid label required';
  end if;
  if nullif(trim(p_provider_code), '') is null or length(trim(p_provider_code)) > 120 then
    raise exception 'Valid provider code required';
  end if;
  if p_min_amount is null or p_min_amount < 0 or p_min_amount <> round(p_min_amount, 2) then
    raise exception 'Minimum amount must be positive or zero and exact to two decimals';
  end if;
  if p_max_amount is not null
    and (p_max_amount < 0 or p_max_amount <> round(p_max_amount, 2)) then
    raise exception 'Maximum amount must be exact to two decimals';
  end if;
  if p_max_amount is not null and p_max_amount < p_min_amount then
    raise exception 'Maximum amount cannot be below minimum amount';
  end if;

  v_min := p_min_amount::numeric(18, 2);
  v_max := p_max_amount::numeric(18, 2);

  if p_method_id is null then
    insert into public.seller_withdrawal_methods (
      currency, label, provider_code, instructions, is_active,
      min_amount, max_amount, requires_reference
    )
    values (
      p_currency, trim(p_label), trim(p_provider_code),
      nullif(trim(coalesce(p_instructions, '')), ''),
      coalesce(p_is_active, true), v_min, v_max,
      coalesce(p_requires_reference, true)
    )
    returning id into v_method_id;
  else
    update public.seller_withdrawal_methods
    set currency = p_currency,
        label = trim(p_label),
        provider_code = trim(p_provider_code),
        instructions = nullif(trim(coalesce(p_instructions, '')), ''),
        is_active = coalesce(p_is_active, true),
        min_amount = v_min,
        max_amount = v_max,
        requires_reference = coalesce(p_requires_reference, true),
        updated_at = timezone('utc', now())
    where id = p_method_id
    returning id into v_method_id;
    if v_method_id is null then raise exception 'Withdrawal method not found'; end if;
  end if;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (
    v_admin.id, 'withdrawal_method_upserted', 'withdrawal_method', v_method_id,
    jsonb_build_object(
      'currency', p_currency,
      'provider_code', trim(p_provider_code),
      'is_active', coalesce(p_is_active, true),
      'min_amount', v_min,
      'max_amount', v_max,
      'requires_reference', coalesce(p_requires_reference, true)
    )
  );

  return v_method_id;
end;
$$;

revoke all on function public.admin_upsert_withdrawal_method(
  uuid, text, text, text, text, boolean, numeric, numeric, boolean
) from public, anon, authenticated, service_role;
grant execute on function public.admin_upsert_withdrawal_method(
  uuid, text, text, text, text, boolean, numeric, numeric, boolean
) to authenticated;

create or replace function public.submit_seller_withdrawal(
  p_currency text,
  p_payout_method_id uuid,
  p_amount numeric,
  p_recipient_details jsonb,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller public.profiles%rowtype;
  v_wallet public.seller_wallets%rowtype;
  v_method public.seller_withdrawal_methods%rowtype;
  v_request public.seller_withdrawal_requests%rowtype;
  v_amount numeric(18, 2);
  v_key text;
  v_request_id uuid;
  v_reserve_entry_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_seller from public.profiles where id = auth.uid() for share;
  if not found or not v_seller.is_active or v_seller.role <> 'vendeur' then
    raise exception 'Active seller role required';
  end if;
  if p_currency not in ('USD', 'CDF') then raise exception 'Invalid currency'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2)
    or p_amount > 9999999999999999.99 then
    raise exception 'Amount must be positive and exact to two decimals';
  end if;
  if p_recipient_details is null or jsonb_typeof(p_recipient_details) <> 'object'
    or p_recipient_details = '{}'::jsonb then
    raise exception 'Recipient details are required';
  end if;
  v_key := nullif(trim(p_idempotency_key), '');
  if v_key is null or length(v_key) > 200 then raise exception 'Idempotency key required'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  select * into v_request
  from public.seller_withdrawal_requests
  where idempotency_key = v_key
  for update;
  if found then
    if v_request.seller_id <> v_seller.id
      or v_request.currency <> p_currency
      or v_request.payout_method_id <> p_payout_method_id
      or v_request.amount <> p_amount
      or v_request.recipient_details <> p_recipient_details then
      raise exception 'Idempotency key was used for another withdrawal';
    end if;
    return v_request.id;
  end if;

  select * into v_method
  from public.seller_withdrawal_methods
  where id = p_payout_method_id
  for update;
  if not found or not v_method.is_active or v_method.currency <> p_currency then
    raise exception 'Active payout method not found for this currency';
  end if;
  v_amount := p_amount::numeric(18, 2);
  if v_amount < v_method.min_amount then
    raise exception 'Amount is below the method minimum';
  end if;
  if v_method.max_amount is not null and v_amount > v_method.max_amount then
    raise exception 'Amount exceeds the method maximum';
  end if;

  if nullif(trim(p_recipient_details->>'recipient_name'), '') is null
    or nullif(trim(p_recipient_details->>'recipient_account'), '') is null then
    raise exception 'Recipient name and account are required';
  end if;

  select * into v_wallet
  from public.seller_wallets
  where seller_id = v_seller.id and currency = p_currency
  for update;
  if not found then raise exception 'Seller wallet is not initialized'; end if;
  if v_wallet.available_balance < v_amount then
    raise exception 'Available balance is insufficient';
  end if;

  update public.seller_wallets
  set available_balance = available_balance - v_amount,
      reserved_balance = reserved_balance + v_amount,
      updated_at = timezone('utc', now())
  where id = v_wallet.id;

  insert into public.seller_withdrawal_requests (
    seller_id, wallet_id, currency, payout_method_id, amount,
    recipient_details, status, idempotency_key
  )
  values (
    v_seller.id, v_wallet.id, p_currency, p_payout_method_id, v_amount,
    p_recipient_details, 'pending', v_key
  )
  returning id into v_request_id;

  insert into public.wallet_ledger_entries (
    wallet_id, seller_id, currency, entry_type, amount, direction,
    idempotency_key, reference_type, reference_id, is_simulated, metadata
  )
  values (
    v_wallet.id, v_seller.id, p_currency, 'withdrawal_reserve', v_amount, 'debit',
    'withdrawal-reserve:' || v_request_id::text,
    'withdrawal_request', v_request_id, false,
    jsonb_build_object('idempotency_key', v_key, 'payout_method_id', p_payout_method_id)
  )
  returning id into v_reserve_entry_id;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (
    v_seller.id, 'seller_withdrawal_requested', 'withdrawal_request', v_request_id,
    jsonb_build_object(
      'currency', p_currency, 'amount', v_amount,
      'wallet_id', v_wallet.id, 'ledger_entry_id', v_reserve_entry_id
    )
  );

  return v_request_id;
end;
$$;

revoke all on function public.submit_seller_withdrawal(text, uuid, numeric, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_seller_withdrawal(text, uuid, numeric, jsonb, text)
  to authenticated;

create or replace function public.admin_process_seller_withdrawal(
  p_request_id uuid,
  p_action text,
  p_reason text default null,
  p_external_reference text default null,
  p_proof_note text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_request public.seller_withdrawal_requests%rowtype;
  v_wallet public.seller_wallets%rowtype;
  v_method public.seller_withdrawal_methods%rowtype;
  v_reserve_entry public.wallet_ledger_entries%rowtype;
  v_entry_id uuid;
  v_action text;
  v_release boolean := false;
  v_new_status text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_admin from public.profiles where id = auth.uid() for share;
  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;
  v_action := lower(trim(p_action));

  select * into v_request
  from public.seller_withdrawal_requests
  where id = p_request_id
  for update;
  if not found then raise exception 'Withdrawal request not found'; end if;

  select * into v_method
  from public.seller_withdrawal_methods
  where id = v_request.payout_method_id;

  select * into v_wallet
  from public.seller_wallets
  where id = v_request.wallet_id
    and seller_id = v_request.seller_id
    and currency = v_request.currency
  for update;
  if not found then raise exception 'Withdrawal wallet not found'; end if;

  if v_request.status = 'pending' and v_action in ('approve', 'reject', 'cancel') then
    v_new_status := case v_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'cancelled' end;
    v_release := v_action in ('reject', 'cancel');
  elsif v_request.status = 'approved' and v_action in ('process', 'cancel') then
    v_new_status := case v_action when 'process' then 'processing' else 'cancelled' end;
    v_release := v_action = 'cancel';
  elsif v_request.status = 'processing' and v_action in ('paid', 'failed') then
    v_new_status := v_action;
    v_release := v_action = 'failed';
  else
    raise exception 'Invalid withdrawal transition';
  end if;

  if v_action = 'reject' and nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'Rejection reason required';
  end if;
  if v_action = 'failed' and nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'Failure reason required';
  end if;
  if v_action = 'paid'
    and (
      nullif(trim(coalesce(p_external_reference, '')), '') is null
        and v_method.requires_reference
      or nullif(trim(coalesce(p_proof_note, '')), '') is null
    ) then
    raise exception 'Proof note required; external reference required by payout method';
  end if;

  if v_release then
    if v_wallet.reserved_balance < v_request.amount then raise exception 'Reserved balance is insufficient'; end if;
    update public.seller_wallets
    set reserved_balance = reserved_balance - v_request.amount,
        available_balance = available_balance + v_request.amount,
        updated_at = timezone('utc', now())
    where id = v_wallet.id;

    select * into v_reserve_entry
    from public.wallet_ledger_entries
    where reference_type = 'withdrawal_request'
      and reference_id = v_request.id
      and entry_type = 'withdrawal_reserve'
    for update;
    if not found then raise exception 'Withdrawal reserve entry not found'; end if;

    insert into public.wallet_ledger_entries (
      wallet_id, seller_id, currency, entry_type, amount, direction,
      idempotency_key, reference_type, reference_id, related_entry_id,
      is_simulated, metadata
    )
    values (
      v_wallet.id, v_request.seller_id, v_request.currency, 'withdrawal_release',
      v_request.amount, 'credit', 'withdrawal-release:' || v_request.id::text,
      'withdrawal_request', v_request.id, v_reserve_entry.id, false,
      jsonb_build_object('action', v_action, 'reason', nullif(trim(coalesce(p_reason, '')), ''))
    )
    returning id into v_entry_id;
  elsif v_action = 'paid' then
    if v_wallet.reserved_balance < v_request.amount then raise exception 'Reserved balance is insufficient'; end if;
    update public.seller_wallets
    set reserved_balance = reserved_balance - v_request.amount,
        withdrawn_total = withdrawn_total + v_request.amount,
        updated_at = timezone('utc', now())
    where id = v_wallet.id;

    select * into v_reserve_entry
    from public.wallet_ledger_entries
    where reference_type = 'withdrawal_request'
      and reference_id = v_request.id
      and entry_type = 'withdrawal_reserve'
    for update;
    if not found then raise exception 'Withdrawal reserve entry not found'; end if;

    insert into public.wallet_ledger_entries (
      wallet_id, seller_id, currency, entry_type, amount, direction,
      idempotency_key, reference_type, reference_id, related_entry_id,
      is_simulated, metadata
    )
    values (
      v_wallet.id, v_request.seller_id, v_request.currency, 'withdrawal_debit',
      v_request.amount, 'debit', 'withdrawal-debit:' || v_request.id::text,
      'withdrawal_request', v_request.id, v_reserve_entry.id, false,
      jsonb_build_object('external_reference', nullif(trim(coalesce(p_external_reference, '')), ''), 'proof_note', trim(p_proof_note))
    )
    returning id into v_entry_id;
  end if;

  update public.seller_withdrawal_requests
  set status = v_new_status,
      rejection_reason = case when v_action = 'reject' then trim(p_reason) else rejection_reason end,
      external_reference = case when v_action = 'paid' then nullif(trim(coalesce(p_external_reference, '')), '') else external_reference end,
      proof_note = case when v_action = 'paid' then trim(p_proof_note) else proof_note end,
      reviewed_by = v_admin.id,
      reviewed_at = timezone('utc', now()),
      paid_at = case when v_action = 'paid' then timezone('utc', now()) else paid_at end,
      updated_at = timezone('utc', now())
  where id = v_request.id;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (
    v_admin.id, 'seller_withdrawal_' || v_action, 'withdrawal_request', v_request.id,
    jsonb_build_object('previous_status', v_request.status, 'new_status', v_new_status,
      'currency', v_request.currency, 'amount', v_request.amount, 'ledger_entry_id', v_entry_id)
  );
  return v_new_status;
end;
$$;

revoke all on function public.admin_process_seller_withdrawal(uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_process_seller_withdrawal(uuid, text, text, text, text)
  to authenticated;

create or replace function public.admin_approve_withdrawal_requests(
  p_request_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
  v_request public.seller_withdrawal_requests%rowtype;
  v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_admin from public.profiles where id = auth.uid() for share;
  if not found or not v_admin.is_active or v_admin.role <> 'admin' then
    raise exception 'Active admin role required';
  end if;
  if p_request_ids is null or cardinality(p_request_ids) = 0 then
    return 0;
  end if;

  for v_request in
    select *
    from public.seller_withdrawal_requests
    where id = any(p_request_ids)
      and status = 'pending'
    for update
  loop
    update public.seller_withdrawal_requests
    set status = 'approved',
        reviewed_by = v_admin.id,
        reviewed_at = timezone('utc', now()),
        updated_at = timezone('utc', now())
    where id = v_request.id;

    insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
    values (
      v_admin.id, 'seller_withdrawal_batch_approved', 'withdrawal_request', v_request.id,
      jsonb_build_object('previous_status', 'pending', 'new_status', 'approved')
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.admin_approve_withdrawal_requests(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.admin_approve_withdrawal_requests(uuid[])
  to authenticated;

grant usage on schema public to authenticated, service_role;
