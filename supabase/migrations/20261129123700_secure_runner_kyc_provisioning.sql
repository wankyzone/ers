begin;

alter table public.profiles
  add column if not exists full_name text;

alter table public.profiles
  alter column role set default 'client';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    pg_catalog.left(
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      100
    ),
    'client'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop policy if exists "Allow insert own profile" on public.profiles;
drop policy if exists "Allow select own profile" on public.profiles;
drop policy if exists "Allow users to insert own profile" on public.profiles;
drop policy if exists "Profiles: read own" on public.profiles;
drop policy if exists "Profiles: update own" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "allow_insert_for_authenticator" on public.profiles;
drop policy if exists "allow_insert_from_trigger" on public.profiles;
drop policy if exists "allow_profile_insert" on public.profiles;
drop policy if exists "profiles_insert_authenticated" on public.profiles;
drop policy if exists customer_profiles_select_own on public.profiles;
drop policy if exists customer_profiles_insert_own on public.profiles;
drop policy if exists customer_profiles_update_own on public.profiles;

alter table public.profiles enable row level security;

create policy customer_profiles_select_own
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

create policy customer_profiles_insert_own
  on public.profiles
  for insert
  to authenticated
  with check (
    id = (select auth.uid())
    and role = 'client'
  );

create policy customer_profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant insert (id, full_name, role) on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;

alter table public.kyc_profiles enable row level security;
revoke all on table public.kyc_profiles from public, anon, authenticated;

create or replace function public.submit_runner_kyc_atomic(
  p_user_id uuid,
  p_full_name text,
  p_phone text,
  p_bvn text,
  p_bank_code text,
  p_account_number text,
  p_account_name text
)
returns public.kyc_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_kyc public.kyc_profiles%rowtype;
  v_kyc_count bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  select *
    into v_profile
    from public.profiles
   where id = p_user_id
   for update;

  if not found
     or v_profile.role is null
     or v_profile.role not in ('client', 'runner') then
    raise exception 'This account cannot apply as a runner';
  end if;
  if v_profile.verified is true then
    raise exception 'This account is already verified';
  end if;

  perform 1
    from public.kyc_profiles
   where user_id = p_user_id
   for update;

  select pg_catalog.count(*)
    into v_kyc_count
    from public.kyc_profiles
   where user_id = p_user_id;

  if v_kyc_count > 1 then
    raise exception 'Multiple KYC records exist for this applicant';
  end if;

  if v_kyc_count = 1 then
    select *
      into v_kyc
      from public.kyc_profiles
     where user_id = p_user_id;

    if v_kyc.status = 'approved' then
      raise exception 'Approved KYC applications cannot be changed';
    end if;
    if v_kyc.status = 'rejected' then
      raise exception 'Rejected KYC applications require support review';
    end if;

    update public.kyc_profiles
       set full_name = p_full_name,
           phone = p_phone,
           bvn = p_bvn,
           bank_code = p_bank_code,
           account_number = p_account_number,
           account_name = p_account_name,
           status = 'pending'
     where id = v_kyc.id
     returning * into v_kyc;
  else
    insert into public.kyc_profiles (
      user_id,
      full_name,
      phone,
      bvn,
      bank_code,
      account_number,
      account_name,
      status
    )
    values (
      p_user_id,
      p_full_name,
      p_phone,
      p_bvn,
      p_bank_code,
      p_account_number,
      p_account_name,
      'pending'
    )
    returning * into v_kyc;
  end if;

  return v_kyc;
end;
$$;

alter function public.submit_runner_kyc_atomic(uuid, text, text, text, text, text, text) owner to postgres;
revoke all on function public.submit_runner_kyc_atomic(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_runner_kyc_atomic(uuid, text, text, text, text, text, text) to service_role;

create or replace function public.approve_runner_kyc_atomic(p_kyc_id uuid)
returns public.kyc_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kyc public.kyc_profiles%rowtype;
  v_profile public.profiles%rowtype;
  v_kyc_user_id uuid;
  v_email text;
begin
  select user_id
    into v_kyc_user_id
    from public.kyc_profiles
   where id = p_kyc_id;

  if not found then
    raise exception 'KYC application not found';
  end if;

  select *
    into v_profile
    from public.profiles
   where id = v_kyc_user_id
   for update;

  if not found
     or v_profile.role is null
     or v_profile.role not in ('client', 'runner') then
    raise exception 'Runner applicant profile not found or ineligible';
  end if;
  if v_profile.verified is true then
    raise exception 'Runner profile is already verified';
  end if;

  select *
    into v_kyc
    from public.kyc_profiles
   where id = p_kyc_id
   for update;

  if not found or v_kyc.user_id is distinct from v_kyc_user_id then
    raise exception 'KYC application is no longer available';
  end if;
  if v_kyc.status is distinct from 'pending' then
    raise exception 'Cannot approve a % KYC application', v_kyc.status;
  end if;

  select email
    into v_email
    from auth.users
   where id = v_kyc.user_id;

  if v_email is null then
    raise exception 'Runner applicant authentication record has no email';
  end if;

  insert into public.users (id, email, full_name, role, kyc_verified)
  values (v_kyc.user_id, v_email, v_kyc.full_name, 'runner', true)
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(nullif(excluded.full_name, ''), public.users.full_name),
        role = 'runner',
        kyc_verified = true;

  insert into public.runners (id, name, email, total_earnings, is_available)
  values (v_kyc.user_id, v_kyc.full_name, v_email, 0, false)
  on conflict (id) do update
    set name = coalesce(nullif(excluded.name, ''), public.runners.name),
        email = excluded.email,
        total_earnings = coalesce(public.runners.total_earnings, 0),
        is_available = false;

  update public.profiles
     set role = 'runner',
         verified = true,
         email = coalesce(nullif(public.profiles.email, ''), v_email),
         full_name = coalesce(
           nullif(public.profiles.full_name, ''),
           v_kyc.full_name
         )
   where id = v_kyc.user_id;

  update public.kyc_profiles
     set status = 'approved'
   where id = p_kyc_id
   returning * into v_kyc;

  return v_kyc;
end;
$$;

alter function public.approve_runner_kyc_atomic(uuid) owner to postgres;
revoke all on function public.approve_runner_kyc_atomic(uuid) from public, anon, authenticated;
grant execute on function public.approve_runner_kyc_atomic(uuid) to service_role;

create or replace function public.reject_runner_kyc_atomic(
  p_kyc_id uuid,
  p_reason text
)
returns public.kyc_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kyc public.kyc_profiles%rowtype;
  v_profile public.profiles%rowtype;
  v_kyc_user_id uuid;
begin
  if nullif(pg_catalog.btrim(p_reason), '') is null then
    raise exception 'Rejection reason is required';
  end if;

  select user_id
    into v_kyc_user_id
    from public.kyc_profiles
   where id = p_kyc_id;

  if not found then
    raise exception 'KYC application not found';
  end if;

  select *
    into v_profile
    from public.profiles
   where id = v_kyc_user_id
   for update;

  if not found
     or v_profile.role is null
     or v_profile.role not in ('client', 'runner') then
    raise exception 'Runner applicant profile not found or ineligible';
  end if;

  select *
    into v_kyc
    from public.kyc_profiles
   where id = p_kyc_id
   for update;

  if not found or v_kyc.user_id is distinct from v_kyc_user_id then
    raise exception 'KYC application is no longer available';
  end if;
  if v_kyc.status is distinct from 'pending' then
    raise exception 'Cannot reject a % KYC application', v_kyc.status;
  end if;

  update public.kyc_profiles
     set status = 'rejected',
         rejection_reason = pg_catalog.btrim(p_reason),
         rejected_at = pg_catalog.now()
   where id = p_kyc_id
   returning * into v_kyc;

  update public.profiles
     set verified = false
   where id = v_kyc.user_id;

  update public.users
     set kyc_verified = false
   where id = v_kyc.user_id;

  update public.runners
     set is_available = false
   where id = v_kyc.user_id;

  return v_kyc;
end;
$$;

alter function public.reject_runner_kyc_atomic(uuid, text) owner to postgres;
revoke all on function public.reject_runner_kyc_atomic(uuid, text) from public, anon, authenticated;
grant execute on function public.reject_runner_kyc_atomic(uuid, text) to service_role;

commit;
