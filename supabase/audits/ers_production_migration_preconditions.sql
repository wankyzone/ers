-- ERS production migration preconditions: read-only audit.
-- Run in the Supabase SQL Editor using an authorized read-only connection.
-- This is not a migration. Every executable statement is SELECT-only.
-- Do not run with a service-role connection if that is the only available
-- connection. Run statements individually; skip checks that are inaccessible
-- rather than switching to a more privileged role.
--
-- Results expose catalog metadata and aggregate counts only. No account rows,
-- emails, names, document paths, BVNs, banking details, or Auth secrets are
-- returned. Function bodies and policy expressions are inspected only to
-- produce booleans or redacted expressions; source text is never returned.
-- Data counts can be incomplete when RLS filters rows for the audit role.

-- CATALOG-ONLY CHECKS
-- Sections 1-11 query migration metadata and PostgreSQL catalogs/privilege
-- functions. They do not read application-table rows. Some may still be
-- unavailable if catalog or migration-history privileges are restricted.

-- 1. MIGRATION HISTORY AVAILABILITY
-- Confirms whether the standard Supabase migration-history relation and the
-- expected metadata columns are visible. A false result can mean absent
-- metadata or insufficient catalog privileges.
select
  to_regclass('supabase_migrations.schema_migrations') is not null
    as history_relation_visible,
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'version'
  ) as version_column_visible,
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'name'
  ) as name_column_visible;

-- 1a. MAY BE UNAVAILABLE: run only if check 1 confirms the relation and both
-- columns. Returns migration metadata only, not application data.
select version, name
from supabase_migrations.schema_migrations
order by version;

-- 2. REQUIRED SCHEMA COLUMNS
-- Lists precondition columns used by migrations 1-4 and their functions.
-- information_schema visibility is privilege-filtered: missing rows are not
-- conclusive proof that a column is absent.
select
  expected.table_schema,
  expected.table_name,
  expected.column_name,
  actual.column_name is not null as visible,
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
    ('auth', 'users', 'email'),
    ('auth', 'users', 'raw_user_meta_data')
) as expected(table_schema, table_name, column_name)
left join information_schema.columns as actual
  on actual.table_schema = expected.table_schema
 and actual.table_name = expected.table_name
 and actual.column_name = expected.column_name
order by expected.table_schema, expected.table_name, expected.column_name;

-- 3. RELATION OWNERSHIP CLASSIFICATION AND RLS
-- Confirms relation presence, RLS state, and whether the owner is the current
-- role or a superuser without returning any owner/account names.
-- Catalog metadata may be unavailable to a restricted role.
select
  expected.table_name,
  rel.oid is not null as relation_visible,
  (owner_role.oid is not null and owner_role.rolsuper) as owner_is_superuser,
  rel.relowner = current_role_oid.oid as owner_is_current_role,
  rel.relkind as relation_kind,
  rel.relrowsecurity as rls_enabled,
  rel.relforcerowsecurity as rls_forced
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
left join pg_namespace as ns on ns.nspname = 'public'
left join pg_class as rel
  on rel.relnamespace = ns.oid
 and rel.relname = expected.table_name
left join pg_roles as owner_role on owner_role.oid = rel.relowner
left join pg_roles as current_role_oid on current_role_oid.rolname = current_user
order by expected.table_name;

-- 3a. PROFILE ROLE DEFAULT
-- Checks whether public.profiles.role has a default that denotes client
-- without returning the default expression itself. A false result can mean a
-- different default, no default, or metadata not visible to this role.
select
  att.attnum is not null as role_column_visible,
  ad.oid is not null as role_has_default,
  coalesce(
    pg_get_expr(ad.adbin, ad.adrelid) ~* 'client',
    false
  ) as role_default_mentions_client
from pg_namespace as ns
left join pg_class as rel
  on rel.relnamespace = ns.oid
 and rel.relname = 'profiles'
left join pg_attribute as att
  on att.attrelid = rel.oid
 and att.attname = 'role'
 and att.attnum > 0
 and not att.attisdropped
left join pg_attrdef as ad
  on ad.adrelid = rel.oid
 and ad.adnum = att.attnum
where ns.nspname = 'public';

-- 4. CONSTRAINTS AND INDEXES
-- Lists actual constraints and indexes on the reviewed tables. Constraint
-- and index definitions are metadata; SQL string literals are redacted.
-- Catalog visibility may be incomplete for a restricted role.
select
  'constraint'::text as object_kind,
  ns.nspname as schema_name,
  rel.relname as table_name,
  con.conname as object_name,
  con.contype::text as object_type,
  con.convalidated as is_valid,
  regexp_replace(
    pg_get_constraintdef(con.oid, true),
    $regex$'([^']|'')*'$regex$,
    $replacement$'[REDACTED SQL LITERAL]'$replacement$,
    'g'
  ) as redacted_definition
from pg_constraint as con
join pg_class as rel on rel.oid = con.conrelid
join pg_namespace as ns on ns.oid = rel.relnamespace
where ns.nspname = 'public'
  and rel.relname in (
    'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
    'wallets', 'transactions'
  )
union all
select
  'index'::text,
  ns.nspname,
  tbl.relname,
  idx.relname,
  case
    when ix.indisprimary then 'primary'
    when ix.indisunique then 'unique'
    else 'index'
  end,
  ix.indisvalid and ix.indisready,
  regexp_replace(
    pg_get_indexdef(idx.oid),
    $regex$'([^']|'')*'$regex$,
    $replacement$'[REDACTED SQL LITERAL]'$replacement$,
    'g'
  )
from pg_index as ix
join pg_class as idx on idx.oid = ix.indexrelid
join pg_class as tbl on tbl.oid = ix.indrelid
join pg_namespace as ns on ns.oid = tbl.relnamespace
where ns.nspname = 'public'
  and tbl.relname in (
    'profiles', 'kyc_profiles', 'users', 'runners', 'errands',
    'wallets', 'transactions'
  )
order by table_name, object_kind, object_name;

-- 5. ALL POLICIES AND MIGRATION POLICY-NAME CONFLICTS
-- Includes policies not explicitly dropped by the migrations. Target roles
-- are classified; custom role names are not returned. Existing rows named
-- errands_select_customer_or_approved_runner are a create-policy conflict
-- for migration 4 and must be reviewed before applying.
-- pg_policies may be unavailable/incomplete under restricted catalog access.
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
  end as redacted_using,
  case
    when with_check is null then null
    else regexp_replace(
      with_check,
      $regex$'([^']|'')*'$regex$,
      $replacement$'[REDACTED SQL LITERAL]'$replacement$,
      'g'
    )
  end as redacted_with_check,
  policyname in (
    'customer_profiles_select_own',
    'customer_profiles_insert_own',
    'customer_profiles_update_own',
    'runner_read_self',
    'errands_select_customer_or_approved_runner'
  ) as name_created_by_migrations_3_or_4
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles', 'kyc_profiles', 'users', 'runners', 'errands')
order by tablename, policyname;

-- 5a. MIGRATION POLICY-CREATION CONFLICTS
-- Shows whether each policy migration 3 or 4 creates already exists. The first
-- four are explicitly dropped before recreation; an existing errands policy
-- is a direct CREATE POLICY conflict because migration 4 does not drop it.
-- MAY BE UNAVAILABLE with restricted policy-catalog visibility.
select
  expected.migration_version,
  expected.table_name,
  expected.policy_name,
  p.policyname is not null as already_exists,
  expected.dropped_before_create
from (
  values
    ('20261129123700', 'profiles', 'customer_profiles_select_own', true),
    ('20261129123700', 'profiles', 'customer_profiles_insert_own', true),
    ('20261129123700', 'profiles', 'customer_profiles_update_own', true),
    ('20261129130000', 'runners', 'runner_read_self', true),
    (
      '20261129130000',
      'errands',
      'errands_select_customer_or_approved_runner',
      false
    )
) as expected(migration_version, table_name, policy_name, dropped_before_create)
left join pg_policies as p
  on p.schemaname = 'public'
 and p.tablename = expected.table_name
 and p.policyname = expected.policy_name
order by expected.migration_version, expected.table_name, expected.policy_name;

-- 6. EFFECTIVE TABLE PRIVILEGES ON IDENTITY, RUNNER, AND ERRAND TABLES
-- Privileges include inherited and PUBLIC grants. The owner is tested by OID;
-- only fixed Supabase role labels and boolean owner classifications appear.
-- MAY BE UNAVAILABLE if a named built-in role or catalog privilege check is
-- not accessible to the audit session.
select
  rel.relname as table_name,
  (owner_role.oid is not null and owner_role.rolsuper) as owner_is_superuser,
  rel.relowner = current_role_oid.oid as owner_is_current_role,
  has_table_privilege('anon', rel.oid, 'SELECT') as anon_select,
  has_table_privilege('anon', rel.oid, 'INSERT') as anon_insert,
  has_table_privilege('anon', rel.oid, 'UPDATE') as anon_update,
  has_table_privilege('anon', rel.oid, 'DELETE') as anon_delete,
  has_table_privilege('anon', rel.oid, 'TRUNCATE') as anon_truncate,
  has_table_privilege('authenticated', rel.oid, 'SELECT') as authenticated_select,
  has_table_privilege('authenticated', rel.oid, 'INSERT') as authenticated_insert,
  has_table_privilege('authenticated', rel.oid, 'UPDATE') as authenticated_update,
  has_table_privilege('authenticated', rel.oid, 'DELETE') as authenticated_delete,
  has_table_privilege('authenticated', rel.oid, 'TRUNCATE') as authenticated_truncate,
  has_table_privilege('service_role', rel.oid, 'SELECT') as service_role_select,
  has_table_privilege('service_role', rel.oid, 'INSERT') as service_role_insert,
  has_table_privilege('service_role', rel.oid, 'UPDATE') as service_role_update,
  has_table_privilege('service_role', rel.oid, 'DELETE') as service_role_delete,
  has_table_privilege('service_role', rel.oid, 'TRUNCATE') as service_role_truncate,
  has_table_privilege(rel.relowner, rel.oid, 'SELECT') as owner_select,
  has_table_privilege(rel.relowner, rel.oid, 'INSERT') as owner_insert,
  has_table_privilege(rel.relowner, rel.oid, 'UPDATE') as owner_update,
  has_table_privilege(rel.relowner, rel.oid, 'DELETE') as owner_delete,
  has_table_privilege(rel.relowner, rel.oid, 'TRUNCATE') as owner_truncate
from pg_class as rel
join pg_namespace as ns on ns.oid = rel.relnamespace
left join pg_roles as owner_role on owner_role.oid = rel.relowner
left join pg_roles as current_role_oid on current_role_oid.rolname = current_user
where ns.nspname = 'public'
  and rel.relname in ('profiles', 'kyc_profiles', 'runners', 'errands')
  and rel.relkind in ('r', 'p')
order by rel.relname;

-- 6a. EFFECTIVE SCHEMA PRIVILEGES
-- Checks USAGE/CREATE on public and auth schemas without relying on an
-- information_schema role-schema-grants view. Role names are fixed labels.
-- MAY BE UNAVAILABLE if the schema or built-in roles are not visible.
select
  ns.nspname as schema_name,
  has_schema_privilege('anon', ns.oid, 'USAGE') as anon_usage,
  has_schema_privilege('anon', ns.oid, 'CREATE') as anon_create,
  has_schema_privilege('authenticated', ns.oid, 'USAGE') as authenticated_usage,
  has_schema_privilege('authenticated', ns.oid, 'CREATE') as authenticated_create,
  has_schema_privilege('service_role', ns.oid, 'USAGE') as service_role_usage,
  has_schema_privilege('service_role', ns.oid, 'CREATE') as service_role_create,
  has_schema_privilege(ns.nspowner, ns.oid, 'USAGE') as owner_usage,
  has_schema_privilege(ns.nspowner, ns.oid, 'CREATE') as owner_create
from pg_namespace as ns
where ns.nspname in ('public', 'auth')
order by ns.nspname;

-- 7. EFFECTIVE COLUMN PRIVILEGES ON SENSITIVE PROFILE/KYC FIELDS
-- Returns booleans only for fixed roles and the table owner. No personal data
-- or custom role names are returned. Column metadata may be privilege-filtered.
select
  expected.table_name,
  expected.column_name,
  att.attnum is not null as column_visible,
  has_column_privilege('anon', rel.oid, att.attnum, 'SELECT') as anon_select,
  has_column_privilege('anon', rel.oid, att.attnum, 'INSERT') as anon_insert,
  has_column_privilege('anon', rel.oid, att.attnum, 'UPDATE') as anon_update,
  has_column_privilege('authenticated', rel.oid, att.attnum, 'SELECT')
    as authenticated_select,
  has_column_privilege('authenticated', rel.oid, att.attnum, 'INSERT')
    as authenticated_insert,
  has_column_privilege('authenticated', rel.oid, att.attnum, 'UPDATE')
    as authenticated_update,
  has_column_privilege('service_role', rel.oid, att.attnum, 'SELECT')
    as service_role_select,
  has_column_privilege('service_role', rel.oid, att.attnum, 'INSERT')
    as service_role_insert,
  has_column_privilege('service_role', rel.oid, att.attnum, 'UPDATE')
    as service_role_update,
  has_column_privilege(rel.relowner, rel.oid, att.attnum, 'SELECT')
    as owner_select,
  has_column_privilege(rel.relowner, rel.oid, att.attnum, 'INSERT')
    as owner_insert,
  has_column_privilege(rel.relowner, rel.oid, att.attnum, 'UPDATE')
    as owner_update
from (
  values
    ('profiles', 'id'),
    ('profiles', 'email'),
    ('profiles', 'full_name'),
    ('profiles', 'role'),
    ('profiles', 'verified'),
    ('kyc_profiles', 'user_id'),
    ('kyc_profiles', 'full_name'),
    ('kyc_profiles', 'phone'),
    ('kyc_profiles', 'bvn'),
    ('kyc_profiles', 'bank_code'),
    ('kyc_profiles', 'account_number'),
    ('kyc_profiles', 'account_name'),
    ('kyc_profiles', 'status'),
    ('kyc_profiles', 'rejection_reason')
) as expected(table_name, column_name)
left join pg_namespace as ns on ns.nspname = 'public'
left join pg_class as rel
  on rel.relnamespace = ns.oid
 and rel.relname = expected.table_name
left join pg_attribute as att
  on att.attrelid = rel.oid
 and att.attname = expected.column_name
 and att.attnum > 0
 and not att.attisdropped
order by expected.table_name, expected.column_name;

-- 8. EXPLICIT COLUMN ACL SUMMARY
-- Counts explicit ACL entries by fixed classification, including OTHER_ROLE,
-- without returning any grantee identifier. Effective privileges are checked
-- in section 7. Catalog access may be restricted.
select
  classified.table_name,
  classified.column_name,
  classified.grantee_class,
  classified.privilege_type,
  count(*) as acl_entries,
  bool_or(classified.is_grantable) as has_grantable_entry
from (
  select
    rel.relname as table_name,
    att.attname as column_name,
    case
      when acl.grantee = 0 then 'PUBLIC'
      when acl.grantee = rel.relowner then 'TABLE_OWNER'
      when acl.grantee = (select oid from pg_roles where rolname = 'anon')
        then 'ANON'
      when acl.grantee = (select oid from pg_roles where rolname = 'authenticated')
        then 'AUTHENTICATED'
      when acl.grantee = (select oid from pg_roles where rolname = 'service_role')
        then 'SERVICE_ROLE'
      else 'OTHER_ROLE'
    end as grantee_class,
    acl.privilege_type,
    acl.is_grantable
  from pg_attribute as att
  join pg_class as rel on rel.oid = att.attrelid
  join pg_namespace as ns on ns.oid = rel.relnamespace
  cross join lateral aclexplode(coalesce(att.attacl, '{}'::aclitem[])) as acl
  where ns.nspname = 'public'
    and rel.relname in ('profiles', 'kyc_profiles')
    and att.attnum > 0
    and not att.attisdropped
) as classified
group by
  classified.table_name,
  classified.column_name,
  classified.grantee_class,
  classified.privilege_type
order by
  classified.table_name,
  classified.column_name,
  classified.grantee_class,
  classified.privilege_type;

-- 9. FUNCTION DEFINITIONS, OWNERSHIP CLASSIFICATION, AND EXECUTE PRIVILEGES
-- Enumerates every current overload of the named functions; does not return
-- function source or raw owner names. has_function_privilege includes inherited
-- and PUBLIC EXECUTE grants. MAY BE UNAVAILABLE under restricted catalog access.
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as identity_arguments,
  pg_get_function_result(p.oid) as result_type,
  (owner_role.oid is not null and owner_role.rolsuper) as owner_is_superuser,
  p.proowner = current_role_oid.oid as owner_is_current_role,
  p.prosecdef as security_definer,
  (
    select array_agg(setting_item.setting)
    from unnest(p.proconfig) as setting_item(setting)
    where setting_item.setting like 'search_path=%'
  ) as search_path_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE')
    as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
  has_function_privilege(p.proowner, p.oid, 'EXECUTE') as owner_execute
from pg_proc as p
join pg_namespace as ns on ns.oid = p.pronamespace
left join pg_roles as owner_role on owner_role.oid = p.proowner
left join pg_roles as current_role_oid on current_role_oid.rolname = current_user
where ns.nspname = 'public'
  and p.proname in (
    'create_errand_atomic',
    'accept_errand_atomic',
    'submit_runner_kyc_atomic',
    'approve_runner_kyc_atomic',
    'reject_runner_kyc_atomic',
    'current_user_has_approved_runner_capability',
    'handle_new_user'
  )
order by p.proname, pg_get_function_identity_arguments(p.oid);

-- 9a. EXPECTED FUNCTION SIGNATURES
-- A false flag means the exact signature is absent; check 9 shows any other
-- overloads. This catches the old errand-creation signature and manual installs.
select
  expected.function_name,
  expected.signature,
  to_regprocedure(expected.signature) is not null as exact_signature_exists
from (
  values
    (
      'create_errand_atomic',
      'public.create_errand_atomic(uuid,text,text,text,text,text,numeric,text)'
    ),
    (
      'create_errand_atomic_old',
      'public.create_errand_atomic(uuid,text,text,numeric,text)'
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
    ),
    ('handle_new_user', 'public.handle_new_user()')
) as expected(function_name, signature)
order by expected.function_name;

-- 9b. DEPENDENCIES ON THE OLD CREATE-ERRAND SIGNATURE
-- Counts recorded catalog dependencies without returning dependent object
-- names. Zero means no tracked dependencies; PL/pgSQL/text references may not
-- be represented in pg_depend.
select
  count(*) as tracked_dependency_count
from pg_depend as dep
where dep.refclassid = 'pg_proc'::regclass
  and dep.refobjid = to_regprocedure(
    'public.create_errand_atomic(uuid,text,text,numeric,text)'
  )::oid;

-- 10. AUTH USER TRIGGERS
-- Lists non-internal triggers on auth.users and their function metadata.
-- No Auth rows or function source are returned. MAY BE UNAVAILABLE if the
-- audit role lacks catalog visibility for auth schema objects.
select
  tg.tgname as trigger_name,
  tg.tgenabled as trigger_enabled_state,
  p.proname as trigger_function_name,
  pg_get_function_identity_arguments(p.oid) as function_arguments,
  p.prosecdef as function_security_definer,
  (owner_role.oid is not null and owner_role.rolsuper) as function_owner_is_superuser,
  p.proowner = current_role_oid.oid as function_owner_is_current_role,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute
from pg_trigger as tg
join pg_class as rel on rel.oid = tg.tgrelid
join pg_namespace as rel_ns on rel_ns.oid = rel.relnamespace
join pg_proc as p on p.oid = tg.tgfoid
left join pg_roles as owner_role on owner_role.oid = p.proowner
left join pg_roles as current_role_oid on current_role_oid.rolname = current_user
where rel_ns.nspname = 'auth'
  and rel.relname = 'users'
  and not tg.tgisinternal
order by tg.tgname;

-- 10a. HANDLE_NEW_USER LOGIC MARKERS
-- Reports only boolean source markers, never function source. These markers
-- help detect whether the active function references Auth metadata, profile
-- full_name, and a forced client role. A true marker is not a full semantic
-- proof; inspect the checked-in definition during review.
select
  p.proname as function_name,
  strpos(lower(p.prosrc), 'raw_user_meta_data') > 0 as references_auth_metadata,
  strpos(lower(p.prosrc), 'full_name') > 0 as references_full_name,
  strpos(lower(p.prosrc), '''client''') > 0 as contains_client_role_literal,
  p.prosrc ~* 'insert[[:space:]]+into[[:space:]]+public\.profiles'
    as inserts_profile
from pg_proc as p
join pg_namespace as ns on ns.oid = p.pronamespace
where ns.nspname = 'public'
  and p.proname = 'handle_new_user';

-- 11. DATABASE CUSTOMER/RUNNER CAPABILITY LOGIC MARKERS
-- Booleans summarize relevant source markers in approval, acceptance, and
-- capability-helper functions. Source is not returned. They are review cues,
-- not a substitute for checking the complete function definition in source.
select
  p.proname as function_name,
  strpos(lower(p.prosrc), 'update public.profiles') > 0
    as updates_profiles,
  p.prosrc ~* 'update[[:space:]]+public\.profiles.{0,300}set[[:space:]]+role[[:space:]]*=[[:space:]]*''runner'''
    as assigns_runner_role_to_profile,
  strpos(lower(p.prosrc), 'insert into public.runners') > 0
    as provisions_runner_row,
  strpos(lower(p.prosrc), 'verified') > 0 as checks_or_sets_verified,
  strpos(lower(p.prosrc), 'kyc_profiles') > 0 as references_kyc,
  strpos(lower(p.prosrc), 'approved') > 0 as references_approval_state,
  strpos(lower(p.prosrc), 'is_available') > 0 as references_availability,
  strpos(lower(p.prosrc), 'assigned_runner_id') > 0 as references_assignment,
  strpos(lower(p.prosrc), 'auth.uid()') > 0 as references_auth_uid,
  strpos(lower(p.prosrc), '''client''') > 0 as contains_client_role_literal,
  strpos(lower(p.prosrc), '''runner''') > 0 as contains_runner_role_literal
from pg_proc as p
join pg_namespace as ns on ns.oid = p.pronamespace
where ns.nspname = 'public'
  and p.proname in (
    'approve_runner_kyc_atomic',
    'accept_errand_atomic',
    'current_user_has_approved_runner_capability'
  )
order by p.proname, pg_get_function_identity_arguments(p.oid);

-- APPLICATION-DATA CHECKS
-- Sections 12-14 directly read application tables and cannot run as
-- ers_audit_reader, which intentionally has no application-data SELECT access.
-- Do not expand that role's privileges to run these checks.

-- 12. RUNNER/PROFILE/KYC COVERAGE
-- Aggregate counts only. "blocked_by_profile_or_kyc_gate" estimates existing
-- runner rows that fail migration 4's profile verification/role/approved-KYC
-- conditions; it does not evaluate availability, active errands, or live
-- transaction concurrency. RLS can make these counts incomplete.
-- APPLICATION-DATA CHECK: cannot run as ers_audit_reader because that role has
-- no application-data SELECT access. Do not expand its privileges for this
-- check; use a separately approved privacy-preserving process if needed.
select
  (select count(*) from public.runners) as runner_rows,
  (
    select count(*)
    from public.runners as r
    left join public.profiles as p on p.id = r.id
    where p.id is null
  ) as runner_rows_without_profile,
  (
    select count(*)
    from public.runners as r
    join public.profiles as p on p.id = r.id
    where p.verified is true
  ) as runner_rows_with_verified_profile,
  (
    select count(*)
    from public.runners as r
    where exists (
      select 1
      from public.kyc_profiles as k
      where k.user_id = r.id
        and k.status = 'approved'
    )
  ) as runner_rows_with_approved_kyc,
  (
    select count(*)
    from public.runners as r
    left join public.profiles as p on p.id = r.id
    where p.id is null
       or p.role is null
       or p.role not in ('client', 'runner')
       or p.verified is distinct from true
       or not exists (
         select 1
         from public.kyc_profiles as k
         where k.user_id = r.id
           and k.status = 'approved'
       )
  ) as blocked_by_profile_or_kyc_gate,
  (
    select count(*)
    from public.runners as r
    where r.is_available is not true
  ) as unavailable_runner_rows,
  (
    select count(*)
    from public.profiles as p
    where p.role = 'runner'
      and not exists (select 1 from public.runners as r where r.id = p.id)
  ) as runner_role_profiles_without_runner_row,
  (
    select count(*)
    from public.users as u
    where u.role = 'runner'
      and not exists (select 1 from public.runners as r where r.id = u.id)
  ) as legacy_runner_users_without_runner_row;

-- 13. DUPLICATE KYC APPLICATIONS
-- Aggregate counts only; no user IDs, names, financial data, or document
-- paths are returned. RLS can make counts incomplete.
-- APPLICATION-DATA CHECK: cannot run as ers_audit_reader because that role has
-- no application-data SELECT access. Do not expand its privileges for this
-- check; use a separately approved privacy-preserving process if needed.
select
  count(*) filter (where grouped.application_count > 1)
    as users_with_multiple_applications,
  coalesce(
    sum(grouped.application_count - 1)
      filter (where grouped.application_count > 1),
    0
  ) as excess_application_rows,
  count(*) filter (
    where grouped.application_count > 1 and grouped.approved_count > 0
  ) as duplicate_groups_with_approved_application,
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
) as grouped;

-- 14. EMAIL COLLISION COUNTS FOR APPROVAL PROVISIONING
-- APPLICATION-DATA CHECK: cannot run as ers_audit_reader because that role has
-- no application-data SELECT access. Do not expand its privileges for this
-- check; use a separately approved privacy-preserving process if needed.
-- Duplicate groups are within-table repeats. Cross-table email matches are
-- reported separately and are not automatically treated as identity conflicts:
-- counts identify groups containing at least one same-ID pair or at least one
-- different-ID pair. These classifications are not mutually exclusive: a
-- normalized email group can contain both pair types. Different-ID pairs merit
-- review. No emails or IDs are returned.
-- MAY BE UNAVAILABLE if auth.users or any public relation is inaccessible;
-- RLS-filtered input makes all reported counts incomplete.
with email_rows as (
  select
    'profiles'::text as source_name,
    p.id as account_id,
    lower(btrim(p.email)) as normalized_email
  from public.profiles as p
  where p.email is not null and btrim(p.email) <> ''
  union all
  select
    'public.users'::text,
    u.id,
    lower(btrim(u.email))
  from public.users as u
  where u.email is not null and btrim(u.email) <> ''
  union all
  select
    'auth.users'::text,
    au.id,
    lower(btrim(au.email))
  from auth.users as au
  where au.email is not null and btrim(au.email) <> ''
),
email_groups as (
  select
    normalized_email,
    count(*) filter (where source_name = 'profiles') as profile_rows,
    count(*) filter (where source_name = 'public.users') as public_user_rows,
    count(*) filter (where source_name = 'auth.users') as auth_user_rows,
    count(distinct account_id) filter (where source_name = 'profiles')
      as profile_identity_count,
    count(distinct account_id) filter (where source_name = 'public.users')
      as public_user_identity_count,
    count(distinct account_id) filter (where source_name = 'auth.users')
      as auth_user_identity_count
  from email_rows
  group by normalized_email
)
select
  count(*) filter (where profile_rows > 1)
    as duplicate_profile_email_groups,
  count(*) filter (where public_user_rows > 1)
    as duplicate_public_user_email_groups,
  count(*) filter (where auth_user_rows > 1)
    as duplicate_auth_email_groups,
  count(*) filter (where profile_identity_count > 1)
    as profile_email_groups_with_multiple_identities,
  count(*) filter (where public_user_identity_count > 1)
    as public_user_email_groups_with_multiple_identities,
  count(*) filter (where auth_user_identity_count > 1)
    as auth_email_groups_with_multiple_identities,
  count(*) filter (
    where profile_rows > 0 and public_user_rows > 0
  ) as profile_public_user_email_match_groups,
  count(*) filter (
    where auth_user_rows > 0 and public_user_rows > 0
  ) as auth_public_user_email_match_groups,
  count(*) filter (
    where auth_user_rows > 0 and profile_rows > 0
  ) as auth_profile_email_match_groups,
  count(*) filter (
    where profile_rows > 0
      and public_user_rows > 0
      and exists (
        select 1
        from email_rows as p
        join email_rows as u
          on u.normalized_email = p.normalized_email
        where p.normalized_email = email_groups.normalized_email
          and p.source_name = 'profiles'
          and u.source_name = 'public.users'
          and p.account_id = u.account_id
      )
  ) as profile_public_user_groups_with_at_least_one_same_id_pair,
  count(*) filter (
    where profile_rows > 0
      and public_user_rows > 0
      and exists (
        select 1
        from email_rows as p
        join email_rows as u
          on u.normalized_email = p.normalized_email
        where p.normalized_email = email_groups.normalized_email
          and p.source_name = 'profiles'
          and u.source_name = 'public.users'
          and p.account_id is distinct from u.account_id
      )
  ) as profile_public_user_groups_with_at_least_one_different_id_pair,
  count(*) filter (
    where auth_user_rows > 0
      and public_user_rows > 0
      and exists (
        select 1
        from email_rows as a
        join email_rows as u
          on u.normalized_email = a.normalized_email
        where a.normalized_email = email_groups.normalized_email
          and a.source_name = 'auth.users'
          and u.source_name = 'public.users'
          and a.account_id = u.account_id
      )
  ) as auth_public_user_groups_with_at_least_one_same_id_pair,
  count(*) filter (
    where auth_user_rows > 0
      and public_user_rows > 0
      and exists (
        select 1
        from email_rows as a
        join email_rows as u
          on u.normalized_email = a.normalized_email
        where a.normalized_email = email_groups.normalized_email
          and a.source_name = 'auth.users'
          and u.source_name = 'public.users'
          and a.account_id is distinct from u.account_id
      )
  ) as auth_public_user_groups_with_at_least_one_different_id_pair,
  count(*) filter (
    where auth_user_rows > 0
      and profile_rows > 0
      and exists (
        select 1
        from email_rows as a
        join email_rows as p
          on p.normalized_email = a.normalized_email
        where a.normalized_email = email_groups.normalized_email
          and a.source_name = 'auth.users'
          and p.source_name = 'profiles'
          and a.account_id = p.account_id
      )
  ) as auth_profile_groups_with_at_least_one_same_id_pair,
  count(*) filter (
    where auth_user_rows > 0
      and profile_rows > 0
      and exists (
        select 1
        from email_rows as a
        join email_rows as p
          on p.normalized_email = a.normalized_email
        where a.normalized_email = email_groups.normalized_email
          and a.source_name = 'auth.users'
          and p.source_name = 'profiles'
          and a.account_id is distinct from p.account_id
      )
  ) as auth_profile_groups_with_at_least_one_different_id_pair
from email_groups;
