import { defineMigration } from './runner.js';

const sql = `
alter table public.listening_notes
  add column if not exists rating numeric(3,1)
    check (rating is null or (rating >= 0 and rating <= 10));

create index if not exists listening_notes_rating_idx
  on public.listening_notes (rating desc nulls last, updated_at desc, id desc);
`;

export const LISTENING_NOTES_RATING_MIGRATION = defineMigration('202612170001_listening_notes_rating', sql);
