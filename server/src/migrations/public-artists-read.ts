import { defineMigration } from './runner.js';

const sql = `
grant select on public.artists to rockroll_runtime;

create policy artists_public_read
  on public.artists
  for select
  to rockroll_runtime
  using (visibility = 'public');
`;

export const PUBLIC_ARTISTS_READ_MIGRATION = defineMigration(
  '202608250004_public_artists_read',
  sql,
);
