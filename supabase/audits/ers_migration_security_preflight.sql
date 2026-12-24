-- ERS migration/security preflight.
-- MANUAL ONLY: run statements individually using an authorized read-only role.
-- This file is an audit script, not a migration. It contains SELECT statements
-- only. Do not run it using a service-role connection if that is the only
-- available connection.
--
-- Personal data is not selected for output. Runner, KYC-duplicate, and email
-- checks return aggregate counts only. Raw column defaults, table rows,
-- document paths, and function source are intentionally omitted.
--
-- Catalog visibility depends on the inspecting role. Run the catalog-access
-- checks first. Statements marked "MAY BE UNAVAILABLE" can fail or return
-- incomplete results when catalog, relation, or data privileges are limited.
-- Skip an unavailable statement rather than switching to a more privileged
-- role. Run independent statements separately.

-- 1. Applied migration history: check relation and expected columns first.
-- The schema_migrations relation or its metadata may not be visible.
select
  to_regclass('supabase_migrations.schema_migrations') as history_relation,
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'version'
  ) as has_version_column,
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'name'
  ) as has_name_column;

-- 1a. MAY BE UNAVAILABLE: run only if check 1 confirms the relation and both
-- columns are visible. Returns migration metadata, not application data.
select version, name
from supabase_migrations.schema_migrations
order by version;

-- 2. Required columns from the recovered schema and reviewed migrations.
-- Reports presence, type, nullability, and whether a default exists; it never
-- returns default expressions, which could contain unsafe literals.
-- information_schema only reports columns visible to the current role, so a
-- missing row can mean either absent schema or restricted metadata visibility.
select
  expected.table_schema,
  expected.table_name,
  expected.column_name,
  actual.column_name is not null as column_present,
  actual.data_type,
  actual.udt_name,
  actual.is_nullable,
  (actual.column_default is not null) as has_default
from (
  values
    ('public', 'profiles', 'id'),
    ('public', 'profiles', 'email'),
    ('public', 'profiles', 'full_name'),
    ('public', 'profiles', 'role'),
    ('public', 'profiles', 'verified'),
    ('public', 'kyc_profiles', 'id'),
    ('public', 'kyc_profiles', 'user_id'),
    ('public', 'kyc_profiles', 'full_name'),
    ('public', 'kyc_profiles', 'phone'),
    ('public', 'kyc_profiles', 'bvn'),
    ('public', 'kyc_profiles', 'bank_code'),
    ('public', 'kyc_profiles', 'account_number'),
    ('public', 'kyc_profiles', 'account_name'),
    ('public', 'kyc_profiles', 'status'),
    ('public', 'kyc_profiles', 'rejection_reason'),
    ('public', 'kyc_profiles', 'rejected_at'),
    ('public', 'users', 'id'),
    ('public', 'users', 'email'),
    ('public', 'users', 'full_name'),
    ('public', 'users', 'role'),
    ('public', 'users', 'kyc_verified'),
    ('public', 'runners', 'id'),
    ('public', 'runners', 'name'),
    ('public', 'runners', 'email'),
    ('public', 'runners', 'total_earnings'),
    ('public', 'runners', 'is_available'),
    ('public', 'errands', 'id'),
    ('public', 'errands', 'title'),
    ('public', 'errands', 'description'),
    ('public', 'errands', 'pickup_location'),
    ('public', 'errands', 'delivery_location'),
    ('public', 'errands', 'additional_instructions'),
    ('public', 'errands', 'client_id'),
    ('public', 'errands', 'price'),
    ('public', 'errands', 'payout_amount'),
    ('public', 'errands', 'status'),
    ('public', 'errands', 'assigned_runner_id'),
    ('public', 'errands', 'assigned_at'),
    ('public', 'errands', 'escrow_status'),
    ('public', 'errands', 'escrow_locked_at'),
    ('public', 'wallets', 'id'),
    ('public', 'wallets', 'user_id'),
    ('public', 'wallets', 'balance'),
    ('public', 'wallets', 'available_balance'),
    ('public', 'wallets', 'escrow_balance'),
    ('public', 'transactions', 'id'),
    ('public', 'transactions', 'user_id'),
    ('public', 'transactions', 'errand_id'),
    ('public', 'transactions', 'amount'),
    ('public', 'transactions', 'type'),
    ('public', 'transactions', 'status'),
    ('public', 'transactions', 'idempotency_key'),
    ('auth', 'users', 'id'),
    ('auth', 'users', 'email')
) as expected(table_schema, table_name, column_name)
left join information_schema.columns as actual
  on actual.table_schema = expected.table_schema
 and actual.table_name = expected.table_name
 and actual.column_name = expected.column_name
order by expected.table_schema, expected.table_name, expected.column_name;

-- 2.1. All actual columns on the seven reviewed public tables, including
-- optional fields. Names and metadata only; no row values or default
-- expressions are returned. MAY BE INCOMPLETE if metadata visibility is
-- restricted.
select
  table_schema,
  table_name,
  column_name,
  ordinal_position,
  data_type,
  udt_name,
  is_nullable,
  (column_default is not null) as has_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
    'wallets', 'transactions'
  )
order by table_name, ordinal_position;

-- 2a. Relation owner and row-security state for the seven public tables.
-- Owner identity is reduced to booleans; role/account names are not returned.
-- MAY BE UNAVAILABLE or incomplete if catalog visibility is restricted.
select
  expected.table_name,
  (owner_role.oid is not null and owner_role.rolsuper) as owner_is_superuser,
  (
    c.relowner = (
      select owner_lookup.oid
      from pg_roles as owner_lookup
      where owner_lookup.rolname = current_user
    )
  ) as owner_is_current_user,
  c.relkind as relation_kind,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from (
  values
    ('profiles'),
    ('kyc_profiles'),
    ('users'),
    ('runners'),
    ('errands'),
    ('wallets'),
    ('transactions')
) as expected(table_name)
left join pg_namespace as n
  on n.nspname = 'public'
left join pg_class as c
  on c.relnamespace = n.oid
 and c.relname = expected.table_name
left join pg_roles as owner_role
  on owner_role.oid = c.relowner
order by expected.table_name;

-- 2b. Required constraint names recorded in the recovered schema.
-- A false present flag means the named constraint was not found; names are
-- checked for drift and definitions are listed separately in check 2c.
-- MAY BE UNAVAILABLE if PostgreSQL catalog visibility is restricted.
select
  expected.table_name,
  expected.constraint_name,
  exists (
    select 1
    from pg_constraint as con
    join pg_class as rel on rel.oid = con.conrelid
    join pg_namespace as n on n.oid = rel.relnamespace
    where n.nspname = 'public'
      and rel.relname = expected.table_name
      and con.conname = expected.constraint_name
  ) as constraint_present
from (
  values
    ('profiles', 'profiles_pkey'),
    ('profiles', 'profiles_email_key'),
    ('profiles', 'profiles_role_check'),
    ('kyc_profiles', 'kyc_profiles_pkey'),
    ('users', 'users_pkey'),
    ('users', 'users_email_key'),
    ('runners', 'runners_pkey'),
    ('runners', 'runners_id_fkey'),
    ('errands', 'errands_pkey'),
    ('wallets', 'wallets_pkey'),
    ('wallets', 'wallets_user_id_key'),
    ('transactions', 'transactions_pkey'),
    ('transactions', 'transactions_errand_id_fkey')
) as expected(table_name, constraint_name)
order by expected.table_name, expected.constraint_name;

-- 2c. Actual constraints on the reviewed tables, including any unexpected
-- constraints. String literals in definitions are redacted.
-- MAY BE UNAVAILABLE if PostgreSQL catalog visibility is restricted.
select
  n.nspname as table_schema,
  rel.relname as table_name,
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
join pg_class as rel on rel.oid = con.conrelid
join pg_namespace as n on n.oid = rel.relnamespace
where n.nspname = 'public'
  and rel.relname in (
    'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
    'wallets', 'transactions'
  )
order by rel.relname, con.conname;

-- 2d. Required index names recorded in the recovered schema and earlier
-- migrations. The idempotency index is the partial unique index used by
-- create_errand_atomic.
-- MAY BE UNAVAILABLE if PostgreSQL catalog visibility is restricted.
select
  expected.table_name,
  expected.index_name,
  ix.indexrelid is not null as index_present,
  ix.indisunique as is_unique,
  ix.indisvalid as is_valid,
  ix.indisready as is_ready
from (
  values
    ('profiles', 'profiles_email_unique'),
    ('errands', 'errands_client_idx'),
    ('errands', 'errands_runner_idx'),
    ('errands', 'errands_status_idx'),
    ('transactions', 'transactions_user_id_idempotency_key_key')
) as expected(table_name, index_name)
left join pg_namespace as n
  on n.nspname = 'public'
left join pg_class as rel
  on rel.relnamespace = n.oid
 and rel.relname = expected.table_name
left join pg_class as idx
  on idx.relnamespace = n.oid
 and idx.relname = expected.index_name
left join pg_index as ix
  on ix.indexrelid = idx.oid
 and ix.indrelid = rel.oid
order by expected.table_name, expected.index_name;

-- 2e. Actual index definitions on the reviewed tables. String literals in
-- predicates/definitions are redacted; validity and uniqueness are included.
-- MAY BE UNAVAILABLE if PostgreSQL catalog visibility is restricted.
select
  table_ns.nspname as table_schema,
  tbl.relname as table_name,
  idx.relname as index_name,
  ix.indisunique as is_unique,
  ix.indisprimary as is_primary,
  ix.indisvalid as is_valid,
  ix.indisready as is_ready,
  regexp_replace(
    pg_get_indexdef(idx.oid),
    $regex$'([^']|'')*'$regex$,
    $replacement$'[REDACTED SQL LITERAL]'$replacement$,
    'g'
  ) as redacted_index_definition
from pg_index as ix
join pg_class as idx on idx.oid = ix.indexrelid
join pg_class as tbl on tbl.oid = ix.indrelid
join pg_namespace as table_ns on table_ns.oid = tbl.relnamespace
where table_ns.nspname = 'public'
  and tbl.relname in (
    'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
    'wallets', 'transactions'
  )
order by tbl.relname, idx.relname;

-- 3. Every policy on the five RLS-sensitive tables, not only policies named
-- in the proposed migrations. Target roles are classified without returning
-- custom role names. Static SQL string literals are redacted.
-- MAY BE UNAVAILABLE or incomplete if catalog visibility is restricted.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  cardinality(roles) as target_role_count,
  'public'::name = any (roles) as targets_public,
  'anon'::name = any (roles) as targets_anon,
  'authenticated'::name = any (roles) as targets_authenticated,
  'service_role'::name = any (roles) as targets_service_role,
  exists (
    select 1
    from unnest(roles) as target_role(role_name)
    where target_role.role_name not in (
      'public', 'anon', 'authenticated', 'service_role'
    )
  ) as has_other_role_targets,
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
  and tablename in ('profiles', 'kyc_profiles', 'users', 'runners', 'errands')
order by tablename, policyname;

-- 4. Effective table privileges for anon, authenticated, service_role, and
-- each table owner. has_table_privilege includes inherited and PUBLIC grants.
-- Role names are fixed labels; custom owner identifiers are not returned.
-- MAY BE UNAVAILABLE if the roles or catalog metadata are not visible.
select
  n.nspname as table_schema,
  rel.relname as table_name,
  (owner_role.oid is not null and owner_role.rolsuper) as owner_is_superuser,
  (
    rel.relowner = (
      select owner_lookup.oid
      from pg_roles as owner_lookup
      where owner_lookup.rolname = current_user
    )
  ) as owner_is_current_user,
  has_table_privilege('anon', rel.oid, 'SELECT') as anon_can_select,
  has_table_privilege('anon', rel.oid, 'INSERT') as anon_can_insert,
  has_table_privilege('anon', rel.oid, 'UPDATE') as anon_can_update,
  has_table_privilege('anon', rel.oid, 'DELETE') as anon_can_delete,
  has_table_privilege('anon', rel.oid, 'TRUNCATE') as anon_can_truncate,
  has_table_privilege('anon', rel.oid, 'REFERENCES') as anon_can_reference,
  has_table_privilege('anon', rel.oid, 'TRIGGER') as anon_can_create_trigger,
  has_table_privilege('authenticated', rel.oid, 'SELECT') as authenticated_can_select,
  has_table_privilege('authenticated', rel.oid, 'INSERT') as authenticated_can_insert,
  has_table_privilege('authenticated', rel.oid, 'UPDATE') as authenticated_can_update,
  has_table_privilege('authenticated', rel.oid, 'DELETE') as authenticated_can_delete,
  has_table_privilege('authenticated', rel.oid, 'TRUNCATE') as authenticated_can_truncate,
  has_table_privilege('authenticated', rel.oid, 'REFERENCES') as authenticated_can_reference,
  has_table_privilege('authenticated', rel.oid, 'TRIGGER') as authenticated_can_create_trigger,
  has_table_privilege('service_role', rel.oid, 'SELECT') as service_role_can_select,
  has_table_privilege('service_role', rel.oid, 'INSERT') as service_role_can_insert,
  has_table_privilege('service_role', rel.oid, 'UPDATE') as service_role_can_update,
  has_table_privilege('service_role', rel.oid, 'DELETE') as service_role_can_delete,
  has_table_privilege('service_role', rel.oid, 'TRUNCATE') as service_role_can_truncate,
  has_table_privilege('service_role', rel.oid, 'REFERENCES') as service_role_can_reference,
  has_table_privilege('service_role', rel.oid, 'TRIGGER') as service_role_can_create_trigger,
  has_table_privilege(rel.relowner, rel.oid, 'SELECT') as owner_can_select,
  has_table_privilege(rel.relowner, rel.oid, 'INSERT') as owner_can_insert,
  has_table_privilege(rel.relowner, rel.oid, 'UPDATE') as owner_can_update,
  has_table_privilege(rel.relowner, rel.oid, 'DELETE') as owner_can_delete,
  has_table_privilege(rel.relowner, rel.oid, 'TRUNCATE') as owner_can_truncate,
  has_table_privilege(rel.relowner, rel.oid, 'REFERENCES') as owner_can_reference,
  has_table_privilege(rel.relowner, rel.oid, 'TRIGGER') as owner_can_create_trigger
from pg_class as rel
join pg_namespace as n on n.oid = rel.relnamespace
left join pg_roles as owner_role on owner_role.oid = rel.relowner
where n.nspname = 'public'
  and rel.relname in (
    'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
    'wallets', 'transactions'
  )
  and rel.relkind in ('r', 'p', 'v', 'm', 'f')
order by rel.relname;

-- 4a. Effective per-column SELECT/INSERT/UPDATE/REFERENCES privileges for
-- anon, authenticated, service_role, and the table owner. These checks include
-- table-level, inherited, and PUBLIC privileges as well as column ACLs. Role
-- names are fixed labels; custom owner identifiers are not returned.
-- MAY BE UNAVAILABLE if the roles or catalog metadata are not visible.
select
  n.nspname as table_schema,
  rel.relname as table_name,
  att.attname as column_name,
  (owner_role.oid is not null and owner_role.rolsuper) as owner_is_superuser,
  (
    rel.relowner = (
      select owner_lookup.oid
      from pg_roles as owner_lookup
      where owner_lookup.rolname = current_user
    )
  ) as owner_is_current_user,
  has_column_privilege('anon', rel.oid, att.attnum, 'SELECT') as anon_can_select,
  has_column_privilege('anon', rel.oid, att.attnum, 'INSERT') as anon_can_insert,
  has_column_privilege('anon', rel.oid, att.attnum, 'UPDATE') as anon_can_update,
  has_column_privilege('anon', rel.oid, att.attnum, 'REFERENCES') as anon_can_reference,
  has_column_privilege('authenticated', rel.oid, att.attnum, 'SELECT') as authenticated_can_select,
  has_column_privilege('authenticated', rel.oid, att.attnum, 'INSERT') as authenticated_can_insert,
  has_column_privilege('authenticated', rel.oid, att.attnum, 'UPDATE') as authenticated_can_update,
  has_column_privilege('authenticated', rel.oid, att.attnum, 'REFERENCES') as authenticated_can_reference,
  has_column_privilege('service_role', rel.oid, att.attnum, 'SELECT') as service_role_can_select,
  has_column_privilege('service_role', rel.oid, att.attnum, 'INSERT') as service_role_can_insert,
  has_column_privilege('service_role', rel.oid, att.attnum, 'UPDATE') as service_role_can_update,
  has_column_privilege('service_role', rel.oid, att.attnum, 'REFERENCES') as service_role_can_reference,
  has_column_privilege(rel.relowner, rel.oid, att.attnum, 'SELECT') as owner_can_select,
  has_column_privilege(rel.relowner, rel.oid, att.attnum, 'INSERT') as owner_can_insert,
  has_column_privilege(rel.relowner, rel.oid, att.attnum, 'UPDATE') as owner_can_update,
  has_column_privilege(rel.relowner, rel.oid, att.attnum, 'REFERENCES') as owner_can_reference
from pg_attribute as att
join pg_class as rel on rel.oid = att.attrelid
join pg_namespace as n on n.oid = rel.relnamespace
left join pg_roles as owner_role on owner_role.oid = rel.relowner
where n.nspname = 'public'
  and rel.relname in (
    'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
    'wallets', 'transactions'
  )
  and att.attnum > 0
  and not att.attisdropped
  and rel.relkind in ('r', 'p', 'v', 'm', 'f')
order by rel.relname, att.attnum;

-- 4b. Explicit per-column ACL entries, including PUBLIC grants. This
-- distinguishes column-specific ACLs from effective privileges in check 4a.
-- Grantees are classified, and raw role/account names are never returned.
-- MAY BE UNAVAILABLE if PostgreSQL catalog visibility is restricted.
select
  classified.table_schema,
  classified.table_name,
  classified.column_name,
  classified.grantee_classification,
  classified.privilege_type,
  count(*) as acl_entry_count,
  bool_or(classified.is_grantable) as any_grantable
from (
  select
    n.nspname as table_schema,
    rel.relname as table_name,
    att.attname as column_name,
    case
      when acl.grantee = 0 then 'PUBLIC'
      when acl.grantee = rel.relowner then 'TABLE_OWNER'
      when acl.grantee = (select oid from pg_roles where rolname = 'anon') then 'ANON'
      when acl.grantee = (select oid from pg_roles where rolname = 'authenticated') then 'AUTHENTICATED'
      when acl.grantee = (select oid from pg_roles where rolname = 'service_role') then 'SERVICE_ROLE'
      else 'OTHER_ROLE'
    end as grantee_classification,
    acl.privilege_type,
    acl.is_grantable
  from pg_attribute as att
  join pg_class as rel on rel.oid = att.attrelid
  join pg_namespace as n on n.oid = rel.relnamespace
  cross join lateral aclexplode(coalesce(att.attacl, '{}'::aclitem[])) as acl
  where n.nspname = 'public'
    and rel.relname in (
      'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
      'wallets', 'transactions'
    )
    and att.attnum > 0
    and not att.attisdropped
) as classified
group by
  classified.table_schema,
  classified.table_name,
  classified.column_name,
  classified.grantee_classification,
  classified.privilege_type
order by
  classified.table_name,
  classified.column_name,
  classified.grantee_classification,
  classified.privilege_type;

-- 5. Runner/KYC coverage. Aggregate counts only; no runner IDs or names.
-- Results may be filtered by RLS and then are not a complete project-wide
-- count. MAY BE UNAVAILABLE if SELECT on these relations is not authorized.
select
  count(*) as runner_record_count,
  count(*) filter (where p.id is null) as runner_records_without_profile,
  count(*) filter (where p.id is not null and p.verified is true)
    as runner_records_with_verified_profile,
  count(*) filter (
    where exists (
      select 1
      from public.kyc_profiles as k
      where k.user_id = r.id
        and k.status = 'approved'
    )
  ) as runner_records_with_approved_kyc,
  count(*) filter (
    where p.id is not null
      and p.verified is true
      and p.role in ('client', 'runner')
      and exists (
        select 1
        from public.kyc_profiles as k
        where k.user_id = r.id
          and k.status = 'approved'
      )
  ) as runner_records_meeting_profile_and_kyc_checks
from public.runners as r
left join public.profiles as p on p.id = r.id;

-- 6. Duplicate KYC applications by user. Returns grouped totals only; it does
-- not return user IDs, names, BVNs, account data, or document paths. Results
-- may be filtered by RLS and then are not a complete project-wide count.
-- MAY BE UNAVAILABLE if SELECT on public.kyc_profiles is not authorized.
select
  count(*) filter (where per_user.application_count > 1)
    as users_with_multiple_kyc_applications,
  coalesce(
    sum(per_user.application_count - 1)
      filter (where per_user.application_count > 1),
    0
  ) as duplicate_application_rows,
  count(*) filter (
    where per_user.application_count > 1
      and per_user.approved_count > 0
  ) as duplicate_groups_with_an_approved_application,
  (
    select count(*)
    from public.kyc_profiles as k
    where k.user_id is null
  ) as applications_without_user_id
from (
  select
    k.user_id,
    count(*) as application_count,
    count(*) filter (where k.status = 'approved') as approved_count
  from public.kyc_profiles as k
  where k.user_id is not null
  group by k.user_id
) as per_user;

-- 7. Potential email conflicts relevant to approval provisioning. The query
-- normalizes addresses for comparison but returns aggregate counts only; no
-- email values are selected in the result. Public-table rows may be filtered
-- by RLS. MAY BE UNAVAILABLE because auth.users may not be readable to the
-- authorized read-only role.
select
  count(*) filter (where grouped.profile_rows > 1)
    as duplicate_profile_email_groups,
  count(*) filter (where grouped.public_user_rows > 1)
    as duplicate_public_user_email_groups,
  count(*) filter (where grouped.auth_user_rows > 1)
    as duplicate_auth_email_groups,
  count(*) filter (
    where grouped.profile_rows > 0 and grouped.public_user_rows > 0
  ) as profile_public_user_email_conflict_groups,
  count(*) filter (
    where grouped.auth_user_rows > 0 and grouped.public_user_rows > 0
  ) as auth_public_user_email_conflict_groups,
  count(*) filter (
    where grouped.auth_user_rows > 0 and grouped.profile_rows > 0
  ) as auth_profile_email_conflict_groups,
  count(*) filter (
    where (
      case when grouped.profile_rows > 0 then 1 else 0 end
      + case when grouped.public_user_rows > 0 then 1 else 0 end
      + case when grouped.auth_user_rows > 0 then 1 else 0 end
    ) > 1
  ) as email_groups_present_in_multiple_identity_tables
from (
  select
    email_rows.normalized_email,
    count(*) filter (where email_rows.source_table = 'profiles') as profile_rows,
    count(*) filter (where email_rows.source_table = 'public.users') as public_user_rows,
    count(*) filter (where email_rows.source_table = 'auth.users') as auth_user_rows
  from (
    select 'profiles'::text as source_table, lower(btrim(p.email)) as normalized_email
    from public.profiles as p
    where p.email is not null and btrim(p.email) <> ''
    union all
    select 'public.users'::text, lower(btrim(u.email))
    from public.users as u
    where u.email is not null and btrim(u.email) <> ''
    union all
    select 'auth.users'::text, lower(btrim(au.email))
    from auth.users as au
    where au.email is not null and btrim(au.email) <> ''
  ) as email_rows
  group by email_rows.normalized_email
) as grouped;

-- 8. All current public function overloads for the requested RPCs, with
-- identity signatures, owner classifications, SECURITY DEFINER state,
-- search_path settings, and effective EXECUTE privileges. Raw owner names and
-- function source are not returned.
-- MAY BE UNAVAILABLE or incomplete if catalog/role visibility is restricted.
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as identity_arguments,
  pg_get_function_result(p.oid) as result_type,
  (owner_role.oid is not null and owner_role.rolsuper) as owner_is_superuser,
  (
    p.proowner = (
      select owner_lookup.oid
      from pg_roles as owner_lookup
      where owner_lookup.rolname = current_user
    )
  ) as owner_is_current_user,
  p.prosecdef as security_definer,
  (
    select array_agg(settings.setting)
    from unnest(p.proconfig) as settings(setting)
    where settings.setting like 'search_path=%'
  ) as search_path_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
  has_function_privilege(p.proowner, p.oid, 'EXECUTE')
    as owner_can_execute
from pg_proc as p
join pg_namespace as n on n.oid = p.pronamespace
left join pg_roles as owner_role on owner_role.oid = p.proowner
where n.nspname = 'public'
  and p.proname in (
    'create_errand_atomic',
    'accept_errand_atomic',
    'submit_runner_kyc_atomic',
    'approve_runner_kyc_atomic',
    'reject_runner_kyc_atomic',
    'current_user_has_approved_runner_capability'
  )
order by p.proname, pg_get_function_identity_arguments(p.oid);

-- 8a. Expected signatures from the reviewed migrations. A false found flag
-- means the exact expected function signature is absent; the query above
-- reports any other overloads by name.
-- MAY BE UNAVAILABLE if PostgreSQL catalog visibility is restricted.
select
  expected.function_name,
  expected.expected_signature,
  to_regprocedure(expected.expected_signature) is not null as exact_signature_found
from (
  values
    (
      'create_errand_atomic',
      'public.create_errand_atomic(uuid,text,text,text,text,text,numeric,text)'
    ),
    ('accept_errand_atomic', 'public.accept_errand_atomic(uuid,uuid)'),
    (
      'submit_runner_kyc_atomic',
      'public.submit_runner_kyc_atomic(uuid,text,text,text,text,text,text)'
    ),
    ('approve_runner_kyc_atomic', 'public.approve_runner_kyc_atomic(uuid)'),
    ('reject_runner_kyc_atomic', 'public.reject_runner_kyc_atomic(uuid,text)'),
    (
      'current_user_has_approved_runner_capability',
      'public.current_user_has_approved_runner_capability()'
    )
) as expected(function_name, expected_signature)
order by expected.function_name;
