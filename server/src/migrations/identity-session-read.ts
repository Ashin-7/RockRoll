import { defineMigration } from './runner.js';

const sql = `
-- 运行角色只能读取验证 Session 所需的最小身份数据。
revoke all on schema rockroll_meta from rockroll_runtime;
revoke all on schema rockroll_auth from rockroll_runtime;
revoke all on all tables in schema rockroll_auth from rockroll_runtime;
revoke all on all sequences in schema rockroll_auth from rockroll_runtime;
revoke all on all functions in schema rockroll_auth from rockroll_runtime;

grant usage on schema rockroll_auth to rockroll_runtime;
grant select on rockroll_auth.users, rockroll_auth.sessions to rockroll_runtime;
`;

export const IDENTITY_SESSION_READ_MIGRATION = defineMigration(
  '202608250002_identity_session_read',
  sql,
);
