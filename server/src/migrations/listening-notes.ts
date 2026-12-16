import { defineMigration } from './runner.js';

const sql = `
create table if not exists public.listening_notes (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references rockroll_auth.users (id) on delete cascade,
  album_id uuid references public.albums (id) on delete set null,
  title text not null check (length(btrim(title)) > 0),
  album_title text,
  artist_name text,
  summary text,
  content text not null check (length(btrim(content)) > 0),
  tags text[] not null default '{}'::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists listening_notes_set_updated_at on public.listening_notes;
create trigger listening_notes_set_updated_at
  before update on public.listening_notes
  for each row execute function public.set_updated_at();

create index if not exists listening_notes_updated_idx
  on public.listening_notes (updated_at desc, id desc);

create index if not exists listening_notes_album_idx
  on public.listening_notes (album_id)
  where album_id is not null;

grant select, insert, update, delete on public.listening_notes to rockroll_runtime;
`;

export const LISTENING_NOTES_MIGRATION = defineMigration('202612160001_listening_notes', sql);
