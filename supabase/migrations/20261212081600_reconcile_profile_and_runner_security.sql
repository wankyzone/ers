begin;

-- Reconcile profile registration and self-service permissions with the
-- customer/runner capability model. This migration intentionally does not
-- replace existing KYC approval or escrow workflows.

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

drop policy if exists "Allow insert own profile" on public.profiles;
drop policy if exists "Allow users to insert own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "allow_insert_for_authenticator" on public.profiles;
drop policy if exists "allow_insert_from_trigger" on public.profiles;
drop policy if exists "allow_profile_insert" on public.profiles;
drop policy if exists "profiles_insert_authenticated" on public.profiles;
drop policy if exists "Allow select own profile" on public.profiles;
drop policy if exists "Profiles: read own" on public.profiles;
drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Profiles: update own" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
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

-- Remove table-level and legacy column-level privileges before granting only
-- the fields required by the website's self-service profile operations.
revoke all privileges on table public.profiles from public, anon, authenticated;
revoke all privileges (id, email, role, date_of_birth, nin,
  proof_of_residence_url, address, account_number, account_name,
  emergency_contact, verified, created_at, full_name)
  on table public.profiles from anon, authenticated;

grant select on table public.profiles to authenticated;
grant insert (id, full_name, role) on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;

create or replace function public.current_user_has_approved_runner_capability()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
      join public.runners r on r.id = p.id
      join public.kyc_profiles k on k.user_id = p.id
     where p.id = (select auth.uid())
       and p.role in ('client', 'runner')
       and p.verified is true
       and k.status = 'approved'
  );
$$;

alter function public.current_user_has_approved_runner_capability() owner to postgres;
revoke all on function public.current_user_has_approved_runner_capability() from public, anon;
grant execute on function public.current_user_has_approved_runner_capability() to authenticated;

create or replace function public.accept_errand_atomic(
  p_runner_id uuid,
  p_errand_id uuid
)
returns public.errands
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_runner public.runners%rowtype;
  v_errand public.errands%rowtype;
  v_active_errand public.errands%rowtype;
begin
  if p_runner_id is null then
    raise exception 'Runner ID is required';
  end if;

  if p_errand_id is null then
    raise exception 'Errand ID is required';
  end if;

  select *
    into v_profile
    from public.profiles
   where id = p_runner_id
   for update;

  if v_profile.id is null
     or v_profile.role not in ('client', 'runner')
     or coalesce(v_profile.verified, false) is not true
     or not exists (
       select 1
         from public.kyc_profiles k
        where k.user_id = p_runner_id
          and k.status = 'approved'
     ) then
    raise exception 'Only approved runner accounts can accept errands';
  end if;

  select *
    into v_runner
    from public.runners
   where id = p_runner_id
   for update;

  if v_runner.id is null then
    raise exception 'Runner record not found';
  end if;

  if v_runner.is_available is not true then
    raise exception 'Runner is unavailable';
  end if;

  select *
    into v_active_errand
    from public.errands
   where assigned_runner_id = p_runner_id
     and status = 'accepted'
   limit 1
   for update;

  if v_active_errand.id is not null then
    raise exception 'Runner already has an active errand';
  end if;

  select *
    into v_errand
    from public.errands
   where id = p_errand_id
   for update;

  if v_errand.id is null then
    raise exception 'Errand not found';
  end if;

  if v_errand.status is distinct from 'created'
     or v_errand.assigned_runner_id is not null then
    raise exception 'Errand is no longer available';
  end if;

  update public.errands
     set status = 'accepted',
         assigned_runner_id = p_runner_id,
         assigned_at = pg_catalog.now()
   where id = p_errand_id
     and status = 'created'
     and assigned_runner_id is null
   returning * into v_errand;

  if v_errand.id is null then
    raise exception 'Errand acceptance failed';
  end if;

  return v_errand;
end;
$$;

alter function public.accept_errand_atomic(uuid, uuid) owner to postgres;
revoke all on function public.accept_errand_atomic(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_errand_atomic(uuid, uuid) to service_role;

commit;
