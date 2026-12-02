-- ERS Milestone 7.6.1: live identity/schema inventory
-- MANUAL ONLY: run in the Supabase SQL Editor with an authorized read-only
-- inspection context. This file is not a migration and must not be applied.
-- Every executable statement below is SELECT-only. Do not paste customer
-- rows or secrets into a report. Trigger function source is returned with
-- SQL string literals redacted; still treat it as internal code. Data-level
-- results are aggregate counts only.
--
-- Run each section independently. If a live relation/column differs from the
-- checked-in snapshots, record that fact and skip/adapt only the affected
-- aggregate query. The catalog queries should run before the data aggregates.

-- 1. Relevant relations and columns. Raw defaults are omitted because a
-- default expression could contain an unsafe literal.
select
  c.table_schema,
  c.table_name,
  c.column_name,
  c.ordinal_position,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  (c.column_default is not null) as has_default
from information_schema.columns as c
where c.table_schema in ('public', 'auth')
  and (
    c.table_name in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events', 'errand_logs',
      'jobs', 'user_devices', 'otp_codes', 'transactions', 'payments'
    )
    or c.table_name ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by c.table_schema, c.table_name, c.ordinal_position;

-- 2. Relation owner, RLS enabled/forced, and relation kind.
select
  n.nspname as schema_name,
  c.relname as relation_name,
  pg_get_userbyid(c.relowner) as owner_name,
  c.relkind as relation_kind,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class as c
join pg_namespace as n on n.oid = c.relnamespace
where n.nspname in ('public', 'auth')
  and (
    c.relname in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events', 'errand_logs',
      'jobs', 'user_devices', 'otp_codes', 'transactions', 'payments'
    )
    or c.relname ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by n.nspname, c.relname;

-- 3. Primary, unique, foreign-key, check, and exclusion constraints.
select
  n.nspname as schema_name,
  r.relname as relation_name,
  con.conname as constraint_name,
  con.contype as constraint_type,
  con.convalidated as is_validated,
  regexp_replace(
    pg_get_constraintdef(con.oid, true),
    $regex$'([^']|'')*'$regex$,
    $replacement$'[REDACTED SQL LITERAL]'$replacement$,
    'g'
  ) as redacted_definition
from pg_constraint as con
join pg_class as r on r.oid = con.conrelid
join pg_namespace as n on n.oid = r.relnamespace
where n.nspname in ('public', 'auth')
  and (
    r.relname in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events', 'errand_logs',
      'jobs', 'user_devices', 'otp_codes', 'transactions', 'payments'
    )
    or r.relname ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by n.nspname, r.relname, con.conname;

-- 4. Index definitions for relevant relations, including public.users.
select
  schemaname,
  tablename,
  indexname,
  regexp_replace(
    indexdef,
    $regex$'([^']|'')*'$regex$,
    $replacement$'[REDACTED SQL LITERAL]'$replacement$,
    'g'
  ) as redacted_index_definition
from pg_indexes
where schemaname = 'public'
  and (
    tablename in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events'
    )
    or tablename ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by schemaname, tablename, indexname;

-- 5. Every policy on relevant public tables, including policy mode, commands,
-- target roles, and redacted USING/WITH CHECK expressions.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  case
    when qual is null then null
    else regexp_replace(
      qual,
      $regex$'([^']|'')*'$regex$,
      $replacement$'[REDACTED SQL LITERAL]'$replacement$,
      'g'
    )
  end as redacted_using_expression,
  case
    when with_check is null then null
    else regexp_replace(
      with_check,
      $regex$'([^']|'')*'$regex$,
      $replacement$'[REDACTED SQL LITERAL]'$replacement$,
      'g'
    )
  end as redacted_with_check_expression
from pg_policies
where schemaname = 'public'
  and (
    tablename in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events'
    )
    or tablename ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by tablename, policyname;

-- 6. Direct table-level grants for relevant public tables.
select
  grantee,
  table_schema,
  table_name,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and (
    table_name in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events'
    )
    or table_name ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by table_name, grantee, privilege_type;

-- 7. Column-level grants. These are important where broad table grants have
-- been partially revoked or particular role fields are writable.
select
  grantee,
  table_schema,
  table_name,
  column_name,
  privilege_type,
  is_grantable
from information_schema.column_privileges
where table_schema = 'public'
  and (
    table_name in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events'
    )
    or table_name ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by table_name, grantee, column_name, privilege_type;

-- 7a. Raw table ACL entries, including explicit PUBLIC grants (grantee OID 0).
-- If relacl is NULL, acldefault reports the relation's implicit default ACL.
select
  n.nspname as table_schema,
  c.relname as table_name,
  case
    when acl.grantee = 0 then 'PUBLIC'
    else pg_get_userbyid(acl.grantee)
  end as grantee,
  acl.privilege_type,
  acl.is_grantable
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(
  coalesce(c.relacl, acldefault('r', c.relowner))
) as acl
where n.nspname = 'public'
  and (
    c.relname in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events', 'errand_logs',
      'jobs', 'user_devices', 'otp_codes', 'transactions', 'payments'
    )
    or c.relname ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by n.nspname, c.relname, grantee, acl.privilege_type;

-- 7b. Raw column ACL entries, including explicit PUBLIC grants. Column ACLs
-- with no explicit entries are absent here; table-level privileges are shown
-- above and effective checks below account for both sources.
select
  n.nspname as table_schema,
  c.relname as table_name,
  a.attname as column_name,
  case
    when acl.grantee = 0 then 'PUBLIC'
    else pg_get_userbyid(acl.grantee)
  end as grantee,
  acl.privilege_type,
  acl.is_grantable
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(a.attacl, '{}'::aclitem[])) as acl
where n.nspname = 'public'
  and a.attnum > 0
  and not a.attisdropped
  and (
    c.relname in (
      'profiles', 'runners', 'kyc_profiles', 'audit_logs',
      'errands', 'users', 'wallets', 'errand_events', 'errand_logs',
      'jobs', 'user_devices', 'otp_codes', 'transactions', 'payments'
    )
    or c.relname ilike any (array[
      '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
      '%audit%', '%approval%', '%application%', '%profile%'
    ])
  )
order by n.nspname, c.relname, a.attnum, grantee, acl.privilege_type;

-- 7c. Effective table privileges for Supabase roles. This reflects inherited
-- role memberships as well as direct ACL grants; explicit PUBLIC grants are
-- reported separately above.
select
  c.relname as table_name,
  has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
  has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select,
  has_table_privilege('service_role', c.oid, 'SELECT') as service_role_select,
  has_table_privilege('anon', c.oid, 'INSERT') as anon_insert,
  has_table_privilege('authenticated', c.oid, 'INSERT') as authenticated_insert,
  has_table_privilege('anon', c.oid, 'UPDATE') as anon_update,
  has_table_privilege('authenticated', c.oid, 'UPDATE') as authenticated_update,
  has_table_privilege('anon', c.oid, 'DELETE') as anon_delete,
  has_table_privilege('authenticated', c.oid, 'DELETE') as authenticated_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('profiles', 'users', 'runners', 'kyc_profiles')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by c.relname;

-- 7d. Effective column privileges for identity-sensitive profile fields.
-- Missing optional columns are naturally omitted by this catalog query.
select
  c.relname as table_name,
  a.attname as column_name,
  has_column_privilege('anon', c.oid, a.attnum, 'SELECT') as anon_select,
  has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT') as authenticated_select,
  has_column_privilege('service_role', c.oid, a.attnum, 'SELECT') as service_role_select,
  has_column_privilege('anon', c.oid, a.attnum, 'INSERT') as anon_insert,
  has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT') as authenticated_insert,
  has_column_privilege('anon', c.oid, a.attnum, 'UPDATE') as anon_update,
  has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE') as authenticated_update
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'profiles'
  and a.attname in (
    'id', 'email', 'full_name', 'role', 'verified', 'created_at'
  )
  and a.attnum > 0
  and not a.attisdropped
order by a.attnum;

-- 8. Trigger definitions on auth.users and relevant public relations,
-- including related triggers that call the same functions. SQL string
-- literals and comments are redacted from trigger/function source; still treat
-- the returned source as internal code.
with relevant_triggers as (
  select tg.oid as trigger_oid, tg.tgrelid as relation_oid, tg.tgfoid as function_oid
  from pg_trigger tg
  join pg_class t on t.oid = tg.tgrelid
  join pg_namespace tn on tn.oid = t.relnamespace
  where not tg.tgisinternal
    and (
      (tn.nspname = 'auth' and t.relname = 'users')
      or (
        tn.nspname = 'public'
        and (
          t.relname in (
            'profiles', 'runners', 'kyc_profiles', 'audit_logs',
            'errands', 'users', 'wallets', 'errand_events', 'errand_logs',
            'jobs', 'user_devices', 'otp_codes', 'transactions', 'payments'
          )
          or t.relname ilike any (array[
            '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
            '%audit%', '%approval%', '%application%', '%profile%'
          ])
        )
      )
    )
),
auth_trigger_functions as (
  select distinct rt.function_oid
  from relevant_triggers rt
  join pg_class t on t.oid = rt.relation_oid
  join pg_namespace tn on tn.oid = t.relnamespace
  where tn.nspname = 'auth'
    and t.relname = 'users'
),
all_related_triggers as (
  select rt.trigger_oid
  from relevant_triggers rt
  where rt.function_oid in (select function_oid from auth_trigger_functions)
  union
  select tg.oid
  from pg_trigger tg
  where not tg.tgisinternal
    and tg.tgfoid in (select function_oid from auth_trigger_functions)
)
select
  tn.nspname as table_schema,
  t.relname as table_name,
  tg.tgname as trigger_name,
  regexp_replace(
    pg_get_triggerdef(tg.oid, true),
    $regex$'([^']|'')*'$regex$,
    $replacement$'[REDACTED SQL LITERAL]'$replacement$,
    'g'
  ) as redacted_trigger_definition,
  pn.nspname as function_schema,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as function_arguments,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  length(p.prosrc) as function_source_length,
  md5(p.prosrc) as function_source_md5,
  regexp_replace(
    regexp_replace(
      regexp_replace(
        p.prosrc,
        $regex$(\$[A-Za-z_0-9]*\$).*?\1$regex$,
        $replacement$'[REDACTED DOLLAR-QUOTED LITERAL]'$replacement$,
        'gs'
      ),
      $regex$'([^']|'')*'$regex$,
      $replacement$'[REDACTED SQL LITERAL]'$replacement$,
      'g'
    ),
    $regex$--[^\r\n]*|/\*.*?\*/$regex$,
    '[REDACTED COMMENT]',
    'gs'
  ) as redacted_function_source
from all_related_triggers rt
join pg_trigger as tg on tg.oid = rt.trigger_oid
join pg_class as t on t.oid = tg.tgrelid
join pg_namespace as tn on tn.oid = t.relnamespace
join pg_proc as p on p.oid = tg.tgfoid
join pg_namespace as pn on pn.oid = p.pronamespace
order by tn.nspname, t.relname, tg.tgname;

-- 9. Identity-related function inventory. Source is not returned. Catalog
-- source matching is best-effort: PL/pgSQL and dynamic SQL dependencies are
-- not always tracked by PostgreSQL, so this is not a complete dependency graph.
select
  n.nspname as function_schema,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as identity_arguments,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  p.prokind as function_kind,
  (
    lower(coalesce(p.prosrc, '')) like '%profiles%'
    or lower(coalesce(p.prosrc, '')) like '%public.users%'
    or lower(coalesce(p.prosrc, '')) like '%auth.users%'
    or lower(coalesce(p.prosrc, '')) like '%raw_user_meta_data%'
    or lower(coalesce(p.prosrc, '')) like '%full_name%'
    or exists (
      select 1
      from pg_depend d
      where d.classid = 'pg_proc'::regclass
        and d.objid = p.oid
        and d.refclassid = 'pg_class'::regclass
        and d.refobjid in (
          to_regclass('public.profiles'),
          to_regclass('public.users'),
          to_regclass('auth.users')
        )
    )
  ) as source_mentions_identity,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute
from pg_proc as p
join pg_namespace as n on n.oid = p.pronamespace
where n.nspname in ('public', 'auth')
  and (
    lower(coalesce(p.prosrc, '')) like '%profiles%'
    or lower(coalesce(p.prosrc, '')) like '%public.users%'
    or lower(coalesce(p.prosrc, '')) like '%auth.users%'
    or lower(coalesce(p.prosrc, '')) like '%raw_user_meta_data%'
    or lower(coalesce(p.prosrc, '')) like '%full_name%'
    or exists (
      select 1
      from pg_depend d
      where d.classid = 'pg_proc'::regclass
        and d.objid = p.oid
        and d.refclassid = 'pg_class'::regclass
        and d.refobjid in (
          to_regclass('public.profiles'),
          to_regclass('public.users'),
          to_regclass('auth.users')
        )
    )
    or p.proname ilike any (array[
      '%user%', '%profile%', '%role%', '%runner%', '%kyc%',
      '%admin%', '%audit%', '%approval%', '%application%'
    ])
  )
order by n.nspname, p.proname, pg_get_function_identity_arguments(p.oid);

-- 10. Foreign keys from other tables into public.users. This is catalog-only
-- and safely returns no rows if public.users does not exist.
select
  source_ns.nspname as source_schema,
  source.relname as source_table,
  con.conname as constraint_name,
  pg_get_constraintdef(con.oid, true) as definition,
  con.convalidated as is_validated
from pg_constraint con
join pg_class source on source.oid = con.conrelid
join pg_namespace source_ns on source_ns.oid = source.relnamespace
where con.contype = 'f'
  and con.confrelid = to_regclass('public.users')
order by source_ns.nspname, source.relname, con.conname;

-- 11. Views/materialized views directly or transitively referencing profiles,
-- public.users or auth.users. Names only; no view rows or definitions.
with recursive direct_view_references as (
  select
    view_class.oid as view_oid,
    referenced.oid as identity_relation_oid,
    dep.refobjsubid as identity_attnum,
    array[view_class.oid] as path
  from pg_rewrite rw
  join pg_class view_class on view_class.oid = rw.ev_class
  join pg_namespace view_ns on view_ns.oid = view_class.relnamespace
  join pg_depend dep
    on dep.classid = 'pg_rewrite'::regclass
   and dep.objid = rw.oid
   and dep.refclassid = 'pg_class'::regclass
  join pg_class referenced on referenced.oid = dep.refobjid
  join pg_namespace referenced_ns on referenced_ns.oid = referenced.relnamespace
  where view_class.relkind in ('v', 'm')
    and view_ns.nspname in ('public', 'auth')
    and (
      (referenced_ns.nspname = 'public' and referenced.relname in ('profiles', 'users'))
      or (referenced_ns.nspname = 'auth' and referenced.relname = 'users')
    )
),
view_dependencies as (
  select view_oid, identity_relation_oid, identity_attnum, path
  from direct_view_references
  union all
  select
    dependent_view.oid,
    parent.identity_relation_oid,
    parent.identity_attnum,
    parent.path || dependent_view.oid
  from view_dependencies parent
  join pg_depend dep
    on dep.refclassid = 'pg_class'::regclass
   and dep.refobjid = parent.view_oid
   and dep.classid = 'pg_rewrite'::regclass
  join pg_rewrite rw on rw.oid = dep.objid
  join pg_class dependent_view on dependent_view.oid = rw.ev_class
  join pg_namespace dependent_ns on dependent_ns.oid = dependent_view.relnamespace
  where dependent_view.relkind in ('v', 'm')
    and dependent_ns.nspname in ('public', 'auth')
    and not dependent_view.oid = any(parent.path)
)
select distinct
  view_ns.nspname as view_schema,
  view_class.relname as view_name,
  view_class.relkind as view_kind,
  identity_ns.nspname as referenced_schema,
  identity_relation.relname as referenced_relation,
  case
    when d.identity_attnum = 0 then '(relation-level dependency)'
    else identity_column.attname
  end as referenced_column
from view_dependencies d
join pg_class view_class on view_class.oid = d.view_oid
join pg_namespace view_ns on view_ns.oid = view_class.relnamespace
join pg_class identity_relation on identity_relation.oid = d.identity_relation_oid
join pg_namespace identity_ns on identity_ns.oid = identity_relation.relnamespace
left join pg_attribute identity_column
  on identity_column.attrelid = d.identity_relation_oid
 and identity_column.attnum = d.identity_attnum
 and not identity_column.attisdropped
order by view_ns.nspname, view_class.relname, identity_ns.nspname,
         identity_relation.relname, referenced_column;

-- 12. Migration history. The optional relation and expected columns are
-- checked before the fixed SELECT is run. Output is migration metadata only.
select case
  when to_regclass('supabase_migrations.schema_migrations') is null
    then 'SKIPPED: migration history relation absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'version'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'name'
  )
    then 'SKIPPED: expected migration history columns absent'
  else query_to_xml(
    'select version::text, name::text from supabase_migrations.schema_migrations order by version',
    false, false, ''
  )::text
end as migration_history;

-- 13. Guarded aggregate identity diagnostics. query_to_xml executes only the
-- fixed SELECT in an available branch. These results contain counts and
-- categorical values only, never profile/Auth rows.
select case
  when to_regclass('auth.users') is null
    then 'SKIPPED: auth.users absent'
  else query_to_xml(
    'select count(*) as auth_user_count from auth.users',
    false, false, ''
  )::text
end as auth_user_count;

select case
  when to_regclass('public.profiles') is null
    then 'SKIPPED: public.profiles absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'role'
  )
    then 'SKIPPED: public.profiles.role absent'
  else query_to_xml(
    'select role, count(*) as profile_count from public.profiles group by role order by role nulls first',
    false, false, ''
  )::text
end as profile_role_counts;

select case
  when to_regclass('public.users') is null
    then 'SKIPPED: public.users absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users'
      and column_name = 'role'
  )
    then 'SKIPPED: public.users.role absent'
  else query_to_xml(
    'select role, count(*) as public_user_count from public.users group by role order by role nulls first',
    false, false, ''
  )::text
end as public_user_role_counts;

select case
  when to_regclass('public.profiles') is null
    or to_regclass('auth.users') is null
    then 'SKIPPED: profiles or auth.users absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'auth' and table_name = 'users'
      and column_name = 'id'
  )
    then 'SKIPPED: required profile/Auth ID column absent'
  else query_to_xml(
    'select count(*) as profile_count, count(*) filter (where au.id is not null) as profiles_with_auth_identity, count(*) filter (where au.id is null) as profiles_without_auth_identity from public.profiles p left join auth.users au on au.id = p.id',
    false, false, ''
  )::text
end as profile_auth_relationship_counts;

select case
  when to_regclass('public.profiles') is null
    or to_regclass('auth.users') is null
    then 'SKIPPED: profiles or auth.users absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'auth' and table_name = 'users'
      and column_name = 'email_confirmed_at'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'id'
  )
    then 'SKIPPED: required Auth/profile columns absent'
  else query_to_xml(
    'select count(*) as auth_user_count, count(*) filter (where au.email_confirmed_at is not null) as email_confirmed_count, count(*) filter (where au.email_confirmed_at is null) as not_email_confirmed_count, count(*) filter (where p.id is not null) as users_with_profile_count, count(*) filter (where p.id is null) as users_without_profile_count from auth.users au left join public.profiles p on p.id = au.id',
    false, false, ''
  )::text
end as auth_profile_counts;

select case
  when to_regclass('public.runners') is null
    then 'SKIPPED: public.runners absent'
  else query_to_xml(
    'select count(*) as runner_record_count from public.runners',
    false, false, ''
  )::text
end as runner_record_count;

select case
  when to_regclass('public.runners') is null
    or to_regclass('public.profiles') is null
    then 'SKIPPED: runners or profiles absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'runners'
      and column_name = 'id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'role'
  )
    then 'SKIPPED: required runner/profile columns absent'
  else query_to_xml(
    'select count(*) as runner_records, count(*) filter (where p.role = ''runner'') as matching_profiles_with_runner_role, count(*) filter (where p.id is not null and p.role is distinct from ''runner'') as matching_profiles_without_runner_role, count(*) filter (where p.id is null) as runner_records_without_profile from public.runners r left join public.profiles p on p.id = r.id',
    false, false, ''
  )::text
end as runner_profile_counts;

select case
  when to_regclass('public.runners') is null
    or to_regclass('public.users') is null
    then 'SKIPPED: runners or public.users absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'runners'
      and column_name = 'id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'runners'
      and column_name = 'is_available'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users'
      and column_name = 'id'
  )
    then 'SKIPPED: required runner/user columns absent'
  else query_to_xml(
    'select count(*) as runner_count, count(*) filter (where r.is_available is true) as marked_available_count, count(*) filter (where r.is_available is false) as marked_unavailable_count, count(*) filter (where u.id is not null) as runner_ids_matching_public_users, count(*) filter (where u.id is null) as runner_ids_without_public_user from public.runners r left join public.users u on u.id = r.id',
    false, false, ''
  )::text
end as runner_user_counts;

select case
  when to_regclass('public.kyc_profiles') is null
    then 'SKIPPED: public.kyc_profiles absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'kyc_profiles'
      and column_name = 'status'
  )
    then 'SKIPPED: public.kyc_profiles.status absent'
  else query_to_xml(
    'select status, count(*) as kyc_record_count from public.kyc_profiles group by status order by status nulls first',
    false, false, ''
  )::text
end as kyc_status_counts;

select case
  when to_regclass('public.kyc_profiles') is null
    or to_regclass('public.profiles') is null
    or to_regclass('public.users') is null
    then 'SKIPPED: KYC, profiles, or public.users relation absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'kyc_profiles'
      and column_name = 'user_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users'
      and column_name = 'id'
  )
    then 'SKIPPED: required KYC/identity columns absent'
  else query_to_xml(
    'select count(*) as kyc_record_count, count(*) filter (where p.id is not null) as kyc_ids_matching_profiles, count(*) filter (where p.id is null) as kyc_ids_without_profiles, count(*) filter (where u.id is not null) as kyc_ids_matching_public_users, count(*) filter (where u.id is null) as kyc_ids_without_public_users from public.kyc_profiles k left join public.profiles p on p.id = k.user_id left join public.users u on u.id = k.user_id',
    false, false, ''
  )::text
end as kyc_identity_counts;

select case
  when to_regclass('public.profiles') is null
    then 'SKIPPED: public.profiles absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'role'
  )
    then 'SKIPPED: public.profiles.role absent'
  else query_to_xml(
    'select count(*) as profile_count, count(*) filter (where role = ''admin'') as profile_admin_role_count, count(*) filter (where role = ''runner'') as profile_runner_role_count, count(*) filter (where role = ''client'') as profile_client_role_count, count(*) filter (where role is null) as profile_null_role_count, count(*) filter (where role is not null and role not in (''client'', ''runner'', ''admin'')) as profile_unexpected_role_count from public.profiles',
    false, false, ''
  )::text
end as profile_role_quality_counts;

select case
  when to_regclass('public.users') is null
    then 'SKIPPED: public.users absent'
  when not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users'
      and column_name = 'role'
  )
    then 'SKIPPED: public.users.role absent'
  else query_to_xml(
    'select count(*) as public_user_count, count(*) filter (where role = ''admin'') as public_user_admin_role_count, count(*) filter (where role = ''runner'') as public_user_runner_role_count, count(*) filter (where role = ''client'') as public_user_client_role_count, count(*) filter (where role is null) as public_user_null_role_count, count(*) filter (where role is not null and role not in (''client'', ''runner'', ''admin'')) as public_user_unexpected_role_count from public.users',
    false, false, ''
  )::text
end as public_user_role_quality_counts;

-- 14. Presence of named identity-related tables (not row contents).
select
  table_schema,
  table_name
from information_schema.tables
where table_schema in ('public', 'auth', 'supabase_migrations')
  and table_type = 'BASE TABLE'
  and table_name ilike any (array[
    '%identity%', '%role%', '%runner%', '%kyc%', '%admin%',
    '%audit%', '%approval%', '%application%', '%profile%',
    '%schema_migrations%'
  ])
order by table_schema, table_name;
