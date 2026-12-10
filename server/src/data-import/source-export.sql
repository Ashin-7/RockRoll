begin;

-- 仅用于本地离线快照：由受控 owner 建立列白名单视图，让只读账号完整读取 RLS 数据。
create schema if not exists rockroll_export authorization rockroll_admin;
alter schema rockroll_export owner to rockroll_admin;
revoke all on schema rockroll_export from public;

create or replace view rockroll_export.identities
with (security_barrier = true, security_invoker = false)
as
select
  users.id,
  users.email,
  users.email_confirmed_at,
  users.created_at,
  users.updated_at,
  users.is_anonymous,
  profiles.role
from auth.users as users
left join public.profiles as profiles on profiles.id = users.id;

create or replace view rockroll_export.profiles
with (security_barrier = true, security_invoker = false)
as select id, display_name, created_at, updated_at, role from public.profiles;

create or replace view rockroll_export.artists
with (security_barrier = true, security_invoker = false)
as select id, user_id, name, sort_name, country, begin_year, end_year, notes,
  created_at, updated_at, visibility
from public.artists;

create or replace view rockroll_export.genres
with (security_barrier = true, security_invoker = false)
as select id, user_id, name, parent_id, created_at, updated_at from public.genres;

create or replace view rockroll_export.albums
with (security_barrier = true, security_invoker = false)
as select id, user_id, artist_id, title, release_year, album_type, notes,
  created_at, updated_at, visibility, cover_url, styles
from public.albums;

create or replace view rockroll_export.songs
with (security_barrier = true, security_invoker = false)
as select id, user_id, album_id, title, release_year, difficulty, status, bpm, notes,
  created_at, updated_at
from public.songs;

create or replace view rockroll_export.song_artists
with (security_barrier = true, security_invoker = false)
as select song_id, artist_id, user_id, role from public.song_artists;

create or replace view rockroll_export.song_genres
with (security_barrier = true, security_invoker = false)
as select song_id, genre_id, user_id from public.song_genres;

create or replace view rockroll_export.practice_sessions
with (security_barrier = true, security_invoker = false)
as select id, user_id, song_id, practiced_on, duration_minutes, bpm, focus_area, problems,
  reflection, created_at, updated_at, goal_duration_minutes, completion_percent, tags
from public.practice_sessions;

create or replace view rockroll_export.media_assets
with (security_barrier = true, security_invoker = false)
as select id, user_id, storage_bucket, storage_path, file_name, media_type, mime_type,
  size_bytes, duration_seconds, notes, created_at
from public.media_assets;

create or replace view rockroll_export.media_links
with (security_barrier = true, security_invoker = false)
as select id, user_id, media_asset_id, entity_type, entity_id, created_at
from public.media_links;

create or replace view rockroll_export.archive_collections
with (security_barrier = true, security_invoker = false)
as select id, user_id, title, source, source_url, description, collection_type,
  created_at, updated_at, visibility
from public.archive_collections;

create or replace view rockroll_export.archive_items
with (security_barrier = true, security_invoker = false)
as select id, user_id, collection_id, entity_type, entity_id, display_title, position, note,
  external_source, external_id, created_at, updated_at, visibility
from public.archive_items;

create or replace view rockroll_export.external_sources
with (security_barrier = true, security_invoker = false)
as select id, user_id, entity_type, entity_id, source_name, source_id, source_url, raw_payload,
  created_at, visibility
from public.external_sources;

create or replace view rockroll_export.import_jobs
with (security_barrier = true, security_invoker = false)
as select id, user_id, query, source_name, status, error_message, created_at, completed_at
from public.import_jobs;

create or replace view rockroll_export.import_candidates
with (security_barrier = true, security_invoker = false)
as select id, user_id, import_job_id, entity_type, display_title, display_subtitle,
  source_name, source_id, source_url, raw_payload, created_at
from public.import_candidates;

create or replace view rockroll_export.import_drafts
with (security_barrier = true, security_invoker = false)
as select id, user_id, import_candidate_id, entity_type, draft_payload, status,
  created_at, updated_at
from public.import_drafts;

create or replace view rockroll_export.import_review_items
with (security_barrier = true, security_invoker = false)
as select id, user_id, import_job_id, import_candidate_id, entity_type, source_name, source_id,
  source_url, display_title, planned_action, target_entity_id, skip_reason, error_message,
  review_payload, created_at, updated_at
from public.import_review_items;

revoke all on all tables in schema rockroll_export from public;

commit;
