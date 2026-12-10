import { defineMigration } from './runner.js';

const sql = `
create schema rockroll_auth;
revoke all on schema rockroll_auth from public;

create table rockroll_auth.users (
  id uuid primary key,
  email text not null,
  email_verified_at timestamptz,
  role text not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email = btrim(email) and email <> ''),
  check (role in ('user', 'admin'))
);

create unique index users_email_normalized_key
  on rockroll_auth.users (lower(email));

-- 迁移用户可以暂时没有凭据，首次安全重置后才创建本表记录。
create table rockroll_auth.credentials (
  user_id uuid primary key references rockroll_auth.users(id) on delete cascade,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (password_hash <> '')
);

-- 只保存随机 Session Token 的 SHA-256，不保存可直接使用的原始 Token。
create table rockroll_auth.sessions (
  id uuid primary key,
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  check (octet_length(token_hash) = 32),
  check (expires_at > created_at),
  check (last_seen_at is null or last_seen_at >= created_at),
  check (revoked_at is null or revoked_at >= created_at)
);

create index sessions_user_active_idx
  on rockroll_auth.sessions (user_id, expires_at)
  where revoked_at is null;

-- 重置 Token 同样只落哈希；used_at 由后续 API 在单次使用事务中原子写入。
create table rockroll_auth.password_reset_tokens (
  id uuid primary key,
  user_id uuid not null references rockroll_auth.users(id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  check (octet_length(token_hash) = 32),
  check (expires_at > created_at),
  check (used_at is null or used_at >= created_at)
);

create index password_reset_tokens_user_active_idx
  on rockroll_auth.password_reset_tokens (user_id, expires_at)
  where used_at is null;

revoke all on all tables in schema rockroll_auth from public;
`;

export const IDENTITY_FOUNDATION_MIGRATION = defineMigration(
  '202608250001_identity_foundation',
  sql,
);
