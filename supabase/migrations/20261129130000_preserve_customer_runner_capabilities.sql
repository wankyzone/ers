begin;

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
     set verified = true,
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

create or replace function public.accept_errand_atomic(
  p_runner_id uuid,
  p_errand_id uuid
)
returns public.errands
language plpgsql
security definer
set search_path to ''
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

  if v_profile.id is null then
    raise exception 'Runner profile not found';
  end if;

  if v_profile.role is null
     or v_profile.role not in ('client', 'runner') then
    raise exception 'Only approved runner accounts can accept errands';
  end if;

  if coalesce(v_profile.verified, false) is not true then
    raise exception 'Runner is not verified';
  end if;

  if not exists (
    select 1
      from public.kyc_profiles k
     where k.user_id = p_runner_id
       and k.status = 'approved'
  ) then
    raise exception 'Runner KYC application is not approved';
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
revoke all on function public.accept_errand_atomic(uuid, uuid) from public;
revoke execute on function public.accept_errand_atomic(uuid, uuid) from anon, authenticated;
grant execute on function public.accept_errand_atomic(uuid, uuid) to service_role;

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

alter table public.runners enable row level security;
drop policy if exists runner_read_self on public.runners;
create policy runner_read_self
  on public.runners
  for select
  to authenticated
  using (
    id = (select auth.uid())
    and public.current_user_has_approved_runner_capability()
  );

alter table public.errands enable row level security;
drop policy if exists "Open errands visibility" on public.errands;
drop policy if exists read_available_errands on public.errands;
drop policy if exists "Clients can insert errands" on public.errands;
drop policy if exists "Runners can update errands" on public.errands;

create policy errands_select_customer_or_approved_runner
  on public.errands
  for select
  to authenticated
  using (
    client_id = (select auth.uid())
    or (
      assigned_runner_id = (select auth.uid())
      and public.current_user_has_approved_runner_capability()
    )
    or (
      status = 'created'
      and assigned_runner_id is null
      and public.current_user_has_approved_runner_capability()
      and exists (
        select 1
          from public.runners r
         where r.id = (select auth.uid())
           and r.is_available is true
      )
    )
  );

commit;
