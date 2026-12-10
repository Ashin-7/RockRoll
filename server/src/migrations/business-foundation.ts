import { defineMigration } from './runner.js';

const sql = `
-- 目标库使用累积式最终结构，不复放依赖 Supabase 会话 helper 的历史 migration。
-- 在业务 API 权限策略完成前，所有业务表保持 write-fenced：启用 RLS，且 runtime 无表权限。
revoke all on schema public from public, rockroll_runtime;
grant usage on schema public to rockroll_runtime;

create table public.profiles (
  id uuid primary key references rockroll_auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  role text not null default 'user',
  constraint profiles_role_check check (role in ('user', 'admin'))
);

create table public.artists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  name text not null,
  sort_name text,
  country text,
  begin_year integer,
  end_year integer,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  visibility text not null default 'private',
  constraint artists_visibility_check check (visibility in ('private', 'public'))
);

create table public.albums (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  artist_id uuid references public.artists(id) on delete set null,
  title text not null,
  release_year integer,
  album_type text not null default 'album',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  visibility text not null default 'private',
  cover_url text,
  styles text[] not null default '{}'::text[],
  constraint albums_visibility_check check (visibility in ('private', 'public'))
);

create table public.genres (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  name text not null,
  parent_id uuid references public.genres(id) on delete set null deferrable initially deferred,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint genres_user_name_key unique (user_id, name)
);

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  album_id uuid references public.albums(id) on delete set null,
  title text not null,
  release_year integer,
  difficulty integer,
  status text not null default 'planned',
  bpm integer,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint songs_difficulty_check check (difficulty is null or difficulty between 1 and 5),
  constraint songs_bpm_check check (bpm is null or bpm > 0),
  constraint songs_id_user_key unique (id, user_id)
);

create table public.song_artists (
  song_id uuid not null,
  artist_id uuid not null references public.artists(id) on delete cascade,
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  role text not null default 'primary',
  primary key (song_id, artist_id, role),
  constraint song_artists_song_owner_fkey
    foreign key (song_id, user_id)
    references public.songs(id, user_id)
    on delete cascade
);

create table public.song_genres (
  song_id uuid not null,
  genre_id uuid not null references public.genres(id) on delete cascade,
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  primary key (song_id, genre_id),
  constraint song_genres_song_owner_fkey
    foreign key (song_id, user_id)
    references public.songs(id, user_id)
    on delete cascade
);

create table public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  song_id uuid references public.songs(id) on delete set null,
  practiced_on date not null default current_date,
  duration_minutes integer not null,
  bpm integer,
  focus_area text not null default '',
  problems text not null default '',
  reflection text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  goal_duration_minutes integer,
  completion_percent integer,
  tags text[] not null default '{}'::text[],
  constraint practice_duration_minutes_check check (duration_minutes > 0),
  constraint practice_bpm_check check (bpm is null or bpm > 0),
  constraint practice_goal_duration_check check (
    goal_duration_minutes is null or goal_duration_minutes > 0
  ),
  constraint practice_completion_percent_check check (
    completion_percent is null or completion_percent between 0 and 100
  )
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  storage_bucket text not null,
  storage_path text not null,
  file_name text not null,
  media_type text not null,
  mime_type text,
  size_bytes bigint,
  duration_seconds integer,
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint media_assets_media_type_check check (
    media_type in ('video', 'audio', 'pdf', 'gp', 'image', 'backing_track', 'link')
  ),
  constraint media_assets_id_user_key unique (id, user_id)
);

create table public.media_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  media_asset_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  constraint media_links_entity_type_check check (
    entity_type in ('song', 'practice_session', 'artist', 'album')
  ),
  constraint media_links_asset_owner_fkey
    foreign key (media_asset_id, user_id)
    references public.media_assets(id, user_id)
    on delete cascade,
  constraint media_links_target_key unique (media_asset_id, entity_type, entity_id)
);

create table public.archive_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  title text not null,
  source text not null default 'manual',
  source_url text not null default '',
  description text not null default '',
  collection_type text not null default 'album_rank',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  visibility text not null default 'private',
  constraint archive_collections_visibility_check check (visibility in ('private', 'public')),
  constraint archive_collections_id_user_key unique (id, user_id)
);

create table public.archive_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  collection_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  display_title text not null,
  position integer,
  note text not null default '',
  external_source text,
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  visibility text not null default 'private',
  constraint archive_items_entity_type_check check (entity_type in ('artist', 'album', 'song')),
  constraint archive_items_position_check check (position is null or position > 0),
  constraint archive_items_visibility_check check (visibility in ('private', 'public')),
  constraint archive_items_collection_owner_fkey
    foreign key (collection_id, user_id)
    references public.archive_collections(id, user_id)
    on delete cascade,
  constraint archive_items_collection_entity_key unique (collection_id, entity_type, entity_id)
);

create table public.external_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  source_name text not null,
  source_id text not null,
  source_url text,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  visibility text not null default 'private',
  constraint external_sources_entity_type_check check (
    entity_type in (
      'artist', 'album', 'song', 'genre', 'archive_collection', 'archive_item', 'media_asset'
    )
  ),
  constraint external_sources_source_name_check check (
    source_name in ('musicbrainz', 'discogs', 'spotify', 'anontraveler')
  ),
  constraint external_sources_visibility_check check (visibility in ('private', 'public')),
  constraint external_sources_source_entity_key
    unique (user_id, source_name, source_id, entity_type)
);

create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  query text not null,
  source_name text not null,
  status text not null default 'pending',
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint import_jobs_source_name_check check (
    source_name in ('musicbrainz', 'discogs', 'spotify', 'anontraveler')
  ),
  constraint import_jobs_status_check check (status in ('pending', 'completed', 'failed')),
  constraint import_jobs_id_user_key unique (id, user_id)
);

create table public.import_candidates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  import_job_id uuid not null,
  entity_type text not null,
  display_title text not null,
  display_subtitle text not null default '',
  source_name text not null,
  source_id text not null,
  source_url text,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint import_candidates_entity_type_check check (entity_type in ('artist', 'album', 'song')),
  constraint import_candidates_job_owner_fkey
    foreign key (import_job_id, user_id)
    references public.import_jobs(id, user_id)
    on delete cascade,
  constraint import_candidates_id_user_job_key unique (id, user_id, import_job_id),
  constraint import_candidates_id_user_key unique (id, user_id)
);

create table public.import_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  import_candidate_id uuid not null,
  entity_type text not null,
  draft_payload jsonb not null,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint import_drafts_entity_type_check check (entity_type in ('artist', 'album', 'song')),
  constraint import_drafts_status_check check (status in ('draft', 'accepted', 'rejected')),
  constraint import_drafts_candidate_owner_fkey
    foreign key (import_candidate_id, user_id)
    references public.import_candidates(id, user_id)
    on delete cascade
);

create table public.import_review_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  import_job_id uuid not null,
  import_candidate_id uuid,
  entity_type text not null,
  source_name text not null,
  source_id text not null,
  source_url text,
  display_title text not null default '',
  planned_action text not null default 'create',
  target_entity_id uuid,
  skip_reason text not null default '',
  error_message text,
  review_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint import_review_items_entity_type_check check (
    entity_type in ('artist', 'album', 'song', 'archive_collection', 'archive_item', 'media_asset')
  ),
  constraint import_review_items_source_name_check check (
    source_name in ('musicbrainz', 'discogs', 'spotify', 'anontraveler')
  ),
  constraint import_review_items_action_check check (
    planned_action in ('create', 'match_existing', 'skip', 'failed')
  ),
  constraint import_review_items_job_owner_fkey
    foreign key (import_job_id, user_id)
    references public.import_jobs(id, user_id)
    on delete cascade,
  constraint import_review_items_candidate_job_owner_fkey
    foreign key (import_candidate_id, user_id, import_job_id)
    references public.import_candidates(id, user_id, import_job_id)
    on delete cascade,
  constraint import_review_items_source_entity_key
    unique (user_id, source_name, source_id, entity_type)
);

create index archive_collections_user_updated_idx
  on public.archive_collections (user_id, updated_at desc);
create index archive_items_collection_position_idx
  on public.archive_items (collection_id, position);
create index archive_items_user_entity_idx
  on public.archive_items (user_id, entity_type, entity_id);
create index import_review_items_job_idx
  on public.import_review_items (import_job_id, created_at);
create index import_review_items_user_action_idx
  on public.import_review_items (user_id, planned_action, created_at);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger songs_set_updated_at
  before update on public.songs
  for each row execute function public.set_updated_at();
create trigger practice_sessions_set_updated_at
  before update on public.practice_sessions
  for each row execute function public.set_updated_at();
create trigger archive_collections_set_updated_at
  before update on public.archive_collections
  for each row execute function public.set_updated_at();
create trigger archive_items_set_updated_at
  before update on public.archive_items
  for each row execute function public.set_updated_at();
create trigger import_review_items_set_updated_at
  before update on public.import_review_items
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.artists enable row level security;
alter table public.albums enable row level security;
alter table public.genres enable row level security;
alter table public.songs enable row level security;
alter table public.song_artists enable row level security;
alter table public.song_genres enable row level security;
alter table public.practice_sessions enable row level security;
alter table public.media_assets enable row level security;
alter table public.media_links enable row level security;
alter table public.archive_collections enable row level security;
alter table public.archive_items enable row level security;
alter table public.external_sources enable row level security;
alter table public.import_jobs enable row level security;
alter table public.import_candidates enable row level security;
alter table public.import_drafts enable row level security;
alter table public.import_review_items enable row level security;

revoke all on all tables in schema public from public, rockroll_runtime;
revoke all on all sequences in schema public from public, rockroll_runtime;
revoke all on all functions in schema public from public, rockroll_runtime;

alter default privileges in schema public revoke all on tables from public, rockroll_runtime;
alter default privileges in schema public revoke all on sequences from public, rockroll_runtime;
alter default privileges in schema public revoke all on functions from public, rockroll_runtime;

create table rockroll_meta.data_imports (
  transform_version text primary key,
  source_checksum text not null,
  table_counts jsonb not null,
  table_checksums jsonb not null,
  applied_at timestamptz not null default now(),
  constraint data_imports_checksum_check check (source_checksum ~ '^[0-9a-f]{64}$')
);

revoke all on rockroll_meta.data_imports from public, rockroll_runtime;
`;

export const BUSINESS_FOUNDATION_MIGRATION = defineMigration(
  '202608250003_business_foundation',
  sql,
);
