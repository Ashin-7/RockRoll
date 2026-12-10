\set ON_ERROR_STOP on

begin;
set transaction read only;
set local statement_timeout = '15s';
set local lock_timeout = '5s';

-- 只返回安全判断与数量，不输出角色名、连接信息或对象明细。
with role_flags as (
  select
    exists (
      select 1
      from pg_roles privileged_role
      where (privileged_role.rolsuper or privileged_role.rolbypassrls)
        and pg_has_role(current_user, privileged_role.oid, 'member')
    ) as has_privileged_role,
    exists (
      select 1
      from pg_class relation
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname in ('public', 'auth', 'storage')
        and relation.relkind in ('r', 'p', 'v', 'm', 'f')
        and pg_has_role(current_user, relation.relowner, 'member')
    ) as owns_target_relation
), table_grants as (
  select
    count(*) filter (where not has_table_privilege(relation.oid, 'SELECT'))::bigint as unreadable_table_count,
    count(*) filter (where
      has_table_privilege(relation.oid, 'INSERT')
      or has_table_privilege(relation.oid, 'UPDATE')
      or has_table_privilege(relation.oid, 'DELETE')
      or has_table_privilege(relation.oid, 'TRUNCATE')
      or has_table_privilege(relation.oid, 'REFERENCES')
      or has_table_privilege(relation.oid, 'TRIGGER')
    )::bigint as writable_table_count
  from pg_class relation
  join pg_namespace namespace on namespace.oid = relation.relnamespace
  where namespace.nspname in ('public', 'auth', 'storage')
    and relation.relkind in ('r', 'p', 'v', 'm', 'f')
), sequence_grants as (
  select count(*)::bigint as writable_sequence_count
  from pg_class sequence
  join pg_namespace namespace on namespace.oid = sequence.relnamespace
  where namespace.nspname in ('public', 'auth', 'storage')
    and sequence.relkind = 'S'
    and (
      has_sequence_privilege(sequence.oid, 'USAGE')
      or has_sequence_privilege(sequence.oid, 'UPDATE')
    )
), schema_grants as (
  select count(*)::bigint as creatable_schema_count
  from pg_namespace namespace
  where namespace.nspname in ('public', 'auth', 'storage')
    and has_schema_privilege(namespace.oid, 'CREATE')
), database_grants as (
  select has_database_privilege(current_database(), 'CREATE') as can_create_in_database
)
select
  current_setting('transaction_read_only')::boolean as transaction_read_only,
  not role_flags.has_privileged_role as no_superuser_or_bypassrls,
  not role_flags.owns_target_relation as owns_no_target_relation,
  table_grants.unreadable_table_count,
  table_grants.writable_table_count,
  sequence_grants.writable_sequence_count,
  schema_grants.creatable_schema_count,
  database_grants.can_create_in_database,
  (
    current_setting('transaction_read_only')::boolean
    and not role_flags.has_privileged_role
    and not role_flags.owns_target_relation
    and table_grants.unreadable_table_count = 0
    and table_grants.writable_table_count = 0
    and sequence_grants.writable_sequence_count = 0
    and schema_grants.creatable_schema_count = 0
    and not database_grants.can_create_in_database
  ) as preflight_passed
from role_flags
cross join table_grants
cross join sequence_grants
cross join schema_grants
cross join database_grants;

rollback;
