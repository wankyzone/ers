-- ERS production remaining security inventory
-- MANUAL ONLY: run each section independently in the Supabase SQL Editor.
-- This file is not a migration. Every executable statement is SELECT-only
-- or PostgreSQL catalog inspection. No customer financial records are read.

-- 1. RLS enabled/forced status for the financial tables.
-- A missing relation is returned explicitly rather than being confused with
-- a relation whose RLS flags are false.
select
  requested.table_schema,
  requested.table_name,
  (c.oid is not null) as relation_exists,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from (
  values
    ('public'::text, 'wallets'::text),
    ('public'::text, 'transactions'::text),
    ('public'::text, 'errands'::text)
) as requested(table_schema, table_name)
left join pg_namespace as n
  on n.nspname = requested.table_schema
left join pg_class as c
  on c.relnamespace = n.oid
 and c.relname = requested.table_name
 and c.relkind in ('r', 'p')
order by requested.table_name;

-- 2. All RLS policies on wallets, transactions, and errands.
-- Policy expressions are returned as defined in the catalog.
select
  schemaname as schema_name,
  tablename as table_name,
  policyname as policy_name,
  permissive,
  roles,
  cmd as command,
  qual as using_expression,
  with_check as with_check_expression
from pg_policies
where schemaname = 'public'
  and tablename in ('wallets', 'transactions', 'errands')
order by tablename, policyname;

-- 3a. Explicit table-level ACL entries (direct grants), including PUBLIC.
-- Rows are omitted when there is no explicit ACL entry; effective privileges
-- are reported separately below.
select
  n.nspname as table_schema,
  c.relname as table_name,
  case
    when acl.grantee = 0 then 'PUBLIC'
    else pg_get_userbyid(acl.grantee)
  end as grantee,
  pg_get_userbyid(acl.grantor) as grantor,
  acl.privilege_type,
  acl.is_grantable
from pg_class as c
join pg_namespace as n on n.oid = c.relnamespace
cross join lateral unnest(coalesce(c.relacl, '{}'::aclitem[])) as direct_acl(acl_entry)
cross join lateral aclexplode(array[direct_acl.acl_entry]) as acl
where n.nspname = 'public'
  and c.relname in ('wallets', 'transactions', 'errands')
  and acl.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
order by c.relname, grantee, acl.privilege_type;

-- 3b. Explicit column-level ACL entries (direct grants), including PUBLIC.
select
  n.nspname as table_schema,
  c.relname as table_name,
  a.attname as column_name,
  case
    when acl.grantee = 0 then 'PUBLIC'
    else pg_get_userbyid(acl.grantee)
  end as grantee,
  pg_get_userbyid(acl.grantor) as grantor,
  acl.privilege_type,
  acl.is_grantable
from pg_attribute as a
join pg_class as c on c.oid = a.attrelid
join pg_namespace as n on n.oid = c.relnamespace
cross join lateral unnest(coalesce(a.attacl, '{}'::aclitem[])) as direct_acl(acl_entry)
cross join lateral aclexplode(array[direct_acl.acl_entry]) as acl
where n.nspname = 'public'
  and c.relname in ('wallets', 'transactions', 'errands')
  and a.attnum > 0
  and not a.attisdropped
  and acl.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
order by c.relname, a.attnum, grantee, acl.privilege_type;

-- 3c. Effective table privileges for Supabase roles.
-- These booleans include privileges obtained through role membership and
-- table-level ACLs; column-level effective grants are listed separately.
select
  c.relname as table_name,
  has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
  has_table_privilege('anon', c.oid, 'INSERT') as anon_insert,
  has_table_privilege('anon', c.oid, 'UPDATE') as anon_update,
  has_table_privilege('anon', c.oid, 'DELETE') as anon_delete,
  has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select,
  has_table_privilege('authenticated', c.oid, 'INSERT') as authenticated_insert,
  has_table_privilege('authenticated', c.oid, 'UPDATE') as authenticated_update,
  has_table_privilege('authenticated', c.oid, 'DELETE') as authenticated_delete,
  has_table_privilege('service_role', c.oid, 'SELECT') as service_role_select,
  has_table_privilege('service_role', c.oid, 'INSERT') as service_role_insert,
  has_table_privilege('service_role', c.oid, 'UPDATE') as service_role_update,
  has_table_privilege('service_role', c.oid, 'DELETE') as service_role_delete
from pg_class as c
join pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('wallets', 'transactions', 'errands')
  and c.relkind in ('r', 'p')
order by c.relname;

-- 3d. Effective column privileges for Supabase roles.
-- These checks include privileges inherited through role membership and
-- table-level or column-level ACLs.
select
  c.relname as table_name,
  a.attname as column_name,
  has_column_privilege('anon', c.oid, a.attnum, 'SELECT') as anon_select,
  has_column_privilege('anon', c.oid, a.attnum, 'INSERT') as anon_insert,
  has_column_privilege('anon', c.oid, a.attnum, 'UPDATE') as anon_update,
  has_column_privilege('anon', c.oid, a.attnum, 'DELETE') as anon_delete,
  has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT') as authenticated_select,
  has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT') as authenticated_insert,
  has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE') as authenticated_update,
  has_column_privilege('authenticated', c.oid, a.attnum, 'DELETE') as authenticated_delete,
  has_column_privilege('service_role', c.oid, a.attnum, 'SELECT') as service_role_select,
  has_column_privilege('service_role', c.oid, a.attnum, 'INSERT') as service_role_insert,
  has_column_privilege('service_role', c.oid, a.attnum, 'UPDATE') as service_role_update,
  has_column_privilege('service_role', c.oid, a.attnum, 'DELETE') as service_role_delete
from pg_attribute as a
join pg_class as c on c.oid = a.attrelid
join pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('wallets', 'transactions', 'errands')
  and c.relkind in ('r', 'p')
  and a.attnum > 0
  and not a.attisdropped
order by c.relname, a.attnum;

-- 4. Supabase migration history. This uses the same guarded approach as
-- section 12 of ERS_MILESTONE_7_6_1_SUPABASE_READ_ONLY_INVENTORY.sql.
-- Missing history entries alone do not prove a migration was not applied.
select case
  when to_regclass('supabase_migrations.schema_migrations') is null
    then 'SKIPPED: migration history relation absent'
  when not exists (
    select 1
    from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'version'
  ) or not exists (
    select 1
    from information_schema.columns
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
