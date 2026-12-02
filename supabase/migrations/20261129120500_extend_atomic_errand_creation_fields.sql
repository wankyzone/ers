begin;

alter table public.errands
  add column if not exists pickup_location text,
  add column if not exists delivery_location text,
  add column if not exists additional_instructions text;

drop function if exists public.create_errand_atomic(
  uuid,
  text,
  text,
  numeric,
  text
);

create function public.create_errand_atomic(
  p_client_id uuid,
  p_title text,
  p_description text,
  p_pickup_location text,
  p_delivery_location text,
  p_additional_instructions text,
  p_price numeric,
  p_idempotency_key text
)
returns public.errands
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet public.wallets%rowtype;
  v_errand public.errands%rowtype;
  v_existing_transaction public.transactions%rowtype;
  v_existing_errand public.errands%rowtype;
  v_payout_amount numeric;
begin
  if p_client_id is null then
    raise exception 'Client ID is required';
  end if;

  if p_title is null or pg_catalog.btrim(p_title) = '' then
    raise exception 'Title is required';
  end if;

  if p_description is null or pg_catalog.btrim(p_description) = '' then
    raise exception 'Description is required';
  end if;

  if p_pickup_location is null or pg_catalog.btrim(p_pickup_location) = '' then
    raise exception 'Pickup location is required';
  end if;

  if p_delivery_location is null or pg_catalog.btrim(p_delivery_location) = '' then
    raise exception 'Delivery location is required';
  end if;

  if p_price is null
     or p_price <= 0
     or p_price <> pg_catalog.trunc(p_price) then
    raise exception 'Invalid price';
  end if;

  if p_idempotency_key is null or pg_catalog.btrim(p_idempotency_key) = '' then
    raise exception 'Idempotency key is required';
  end if;

  insert into public.wallets (
    user_id,
    balance,
    escrow_balance
  )
  values (
    p_client_id,
    0,
    0
  )
  on conflict (user_id) do nothing;

  select *
    into v_wallet
  from public.wallets
  where user_id = p_client_id
  for update;

  if v_wallet.id is null then
    raise exception 'Wallet not found';
  end if;

  select *
    into v_existing_transaction
  from public.transactions
  where user_id = p_client_id
    and idempotency_key = p_idempotency_key
  limit 1;

  if v_existing_transaction.id is not null then
    select *
      into v_existing_errand
    from public.errands
    where id = v_existing_transaction.errand_id
      and client_id = p_client_id;

    if v_existing_errand.id is null then
      raise exception 'Idempotency record exists without matching errand';
    end if;

    if v_existing_errand.title is distinct from p_title
       or v_existing_errand.description is distinct from p_description
       or v_existing_errand.pickup_location is distinct from p_pickup_location
       or v_existing_errand.delivery_location is distinct from p_delivery_location
       or v_existing_errand.additional_instructions is distinct from p_additional_instructions
       or v_existing_errand.price is distinct from p_price then
      raise exception 'Idempotency key already used with different request data';
    end if;

    return v_existing_errand;
  end if;

  if coalesce(v_wallet.balance, 0) < p_price
     or coalesce(v_wallet.available_balance, 0) < p_price then
    raise exception 'Insufficient balance';
  end if;

  v_payout_amount := pg_catalog.floor(p_price * 0.8);

  update public.wallets
  set
    balance = coalesce(balance, 0) - p_price,
    available_balance = coalesce(available_balance, 0) - p_price,
    escrow_balance = coalesce(escrow_balance, 0) + p_price
  where id = v_wallet.id;

  insert into public.errands (
    title,
    description,
    pickup_location,
    delivery_location,
    additional_instructions,
    client_id,
    price,
    payout_amount,
    status,
    escrow_status,
    escrow_locked_at
  )
  values (
    p_title,
    p_description,
    p_pickup_location,
    p_delivery_location,
    p_additional_instructions,
    p_client_id,
    p_price,
    v_payout_amount,
    'created',
    'locked',
    pg_catalog.now()
  )
  returning *
  into v_errand;

  insert into public.transactions (
    user_id,
    errand_id,
    amount,
    type,
    status,
    idempotency_key
  )
  values (
    p_client_id,
    v_errand.id,
    p_price,
    'escrow_lock',
    'completed',
    p_idempotency_key
  );

  return v_errand;
end;
$$;

revoke all on function public.create_errand_atomic(
  uuid,
  text,
  text,
  text,
  text,
  text,
  numeric,
  text
) from public;

revoke execute on function public.create_errand_atomic(
  uuid,
  text,
  text,
  text,
  text,
  text,
  numeric,
  text
) from anon, authenticated;

grant execute on function public.create_errand_atomic(
  uuid,
  text,
  text,
  text,
  text,
  text,
  numeric,
  text
) to service_role;

commit;
