\set ON_ERROR_STOP on

begin;
set transaction read only;
set local statement_timeout = '60s';
set local lock_timeout = '5s';

-- 所有输出仅包含结构与聚合统计；禁止在本脚本中加入邮箱、对象名、URL 或 payload 正文。
select current_setting('server_version') as server_version;

select extname as extension_name, extversion as extension_version
from pg_extension
order by extname;

select schema_name
from information_schema.schemata
where schema_name not in ('information_schema', 'pg_catalog')
  and schema_name not like 'pg_toast%'
  and schema_name not like 'pg_temp_%'
order by schema_name;

select table_schema, table_name, table_type
from information_schema.tables
where table_schema in ('public', 'auth', 'storage')
order by table_schema, table_name;

select table_schema, table_name, ordinal_position, column_name, data_type,
       udt_schema, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema in ('public', 'auth', 'storage')
order by table_schema, table_name, ordinal_position;

select n.nspname as table_schema, c.relname as table_name,
       con.conname as constraint_name, con.contype as constraint_type,
       pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'auth', 'storage')
order by n.nspname, c.relname, con.conname;

select schemaname as table_schema, tablename as table_name,
       indexname as index_name, indexdef as definition
from pg_indexes
where schemaname in ('public', 'auth', 'storage')
order by schemaname, tablename, indexname;

select sequence_schema, sequence_name, data_type, start_value,
       minimum_value, maximum_value, increment
from information_schema.sequences
where sequence_schema in ('public', 'auth', 'storage')
order by sequence_schema, sequence_name;

select routine_schema, routine_name, routine_type, data_type
from information_schema.routines
where routine_schema in ('public', 'auth', 'storage')
order by routine_schema, routine_name;

select event_object_schema, event_object_table, trigger_name,
       event_manipulation, action_timing
from information_schema.triggers
where event_object_schema in ('public', 'auth', 'storage')
order by event_object_schema, event_object_table, trigger_name, event_manipulation;

select schemaname, tablename, rowsecurity
from pg_tables
where schemaname in ('public', 'auth', 'storage')
order by schemaname, tablename;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'auth', 'storage')
order by schemaname, tablename, policyname;

-- psql 会把下面生成的 SELECT 逐条执行；只有 count/min/max/group by，不读取业务正文。
select format(
  'select %L as table_schema, %L as table_name, count(*)::bigint as row_count from %I.%I;',
  table_schema, table_name, table_schema, table_name
)
from information_schema.tables
where table_schema in ('public', 'auth', 'storage')
  and table_type = 'BASE TABLE'
order by table_schema, table_name
\gexec

select format(
  'select %L as table_schema, %L as table_name, min(%I)::text as min_value, max(%I)::text as max_value from %I.%I;',
  c.table_schema, c.table_name, c.column_name, c.column_name, c.table_schema, c.table_name
)
from information_schema.columns c
where c.table_schema = 'public'
  and c.column_name in ('created_at', 'updated_at')
order by c.table_name, c.column_name
\gexec

select format(
  'select %L as table_schema, %L as table_name, %L as dimension, coalesce(%I::text, ''<null>'') as value, count(*)::bigint as row_count from %I.%I group by %I order by row_count desc, value;',
  c.table_schema, c.table_name, c.column_name, c.column_name, c.table_schema, c.table_name, c.column_name
)
from information_schema.columns c
where c.table_schema = 'public'
  and c.column_name in ('user_id', 'owner_id', 'visibility', 'status')
order by c.table_name, c.column_name
\gexec

select count(*)::bigint as total_users,
       count(*) filter (where is_anonymous is true)::bigint as anonymous_users
from auth.users;

select count(*)::bigint as admin_users
from public.profiles
where role = 'admin';

select id as admin_user_id
from public.profiles
where role = 'admin'
order by id;

select b.id as bucket,
       count(o.id)::bigint as object_count,
       coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0)::bigint as total_bytes,
       coalesce(max(coalesce((o.metadata ->> 'size')::bigint, 0)), 0)::bigint as largest_object_bytes
from storage.buckets b
left join storage.objects o on o.bucket_id = b.id
group by b.id
order by b.id;

select coalesce(nullif(o.metadata ->> 'mimetype', ''), '<unknown>') as content_type,
       count(*)::bigint as object_count,
       coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0)::bigint as total_bytes
from storage.objects o
group by coalesce(nullif(o.metadata ->> 'mimetype', ''), '<unknown>')
order by object_count desc, content_type;

select pg_database_size(current_database())::bigint as database_bytes;

-- 业务异常只返回数量，不返回行内容或来源 URL。
select 'EXTERNAL_SOURCE_DUPLICATE' as finding_code, count(*)::bigint as finding_count
from (
  select source_name, source_id, entity_type
  from public.external_sources
  group by source_name, source_id, entity_type
  having count(*) > 1
) duplicates;

select 'ARCHIVE_POSITION_DUPLICATE' as finding_code, count(*)::bigint as finding_count
from (
  select collection_id, position
  from public.archive_items
  group by collection_id, position
  having count(*) > 1
) duplicates;

select 'PROFILE_WITHOUT_AUTH_USER' as finding_code, count(*)::bigint as finding_count
from public.profiles p
left join auth.users u on u.id = p.id
where u.id is null;

select 'SONG_WITHOUT_PROFILE' as finding_code, count(*)::bigint as finding_count
from public.songs s
left join public.profiles p on p.id = s.user_id
where p.id is null;

select 'PRACTICE_WITHOUT_SONG' as finding_code, count(*)::bigint as finding_count
from public.practice_sessions ps
left join public.songs s on s.id = ps.song_id
where s.id is null;

select 'ARCHIVE_ITEM_WITHOUT_COLLECTION' as finding_code, count(*)::bigint as finding_count
from public.archive_items ai
left join public.archive_collections ac on ac.id = ai.collection_id
where ac.id is null;

rollback;
