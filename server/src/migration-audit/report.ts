export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditRange {
  min: string | null;
  max: string | null;
}

export interface AuditDistribution {
  column: 'user_id' | 'owner_id' | 'visibility' | 'status';
  value: string;
  count: number;
}

export interface AuditTableSummary {
  schema: string;
  table: string;
  rowCount: number;
  createdAt?: AuditRange;
  updatedAt?: AuditRange;
  distributions: AuditDistribution[];
}

export interface AuditFinding {
  code: string;
  severity: AuditSeverity;
  count: number;
  summary: string;
}

export interface MigrationAuditSnapshot {
  metadata: {
    auditId: string;
    generatedAt: string;
    sourceLabel: string;
    mode: 'offline-fixture' | 'source-readonly';
  };
  database: {
    serverVersion: string;
    schemas: number;
    tables: number;
    columns: number;
    constraints: number;
    indexes: number;
    sequences: number;
    functions: number;
    triggers: number;
    extensions: string[];
  };
  tables: AuditTableSummary[];
  auth: {
    totalUsers: number;
    anonymousUsers: number;
    adminUsers: number;
    adminUserIds: string[];
  };
  storage: {
    buckets: Array<{
      bucket: string;
      objectCount: number;
      totalBytes: number;
      largestObjectBytes: number;
    }>;
    contentTypes: Array<{
      contentType: string;
      objectCount: number;
      totalBytes: number;
    }>;
  };
  dependencies: string[];
  findings: AuditFinding[];
  estimates: {
    databaseBytes: number | null;
    storageBytes: number | null;
    estimatedExportMinutes: number | null;
    estimatedTransferMinutes: number | null;
    estimatedRestoreMinutes: number | null;
    proposedWriteFreezeMinutes: number | null;
    basis: string;
  };
}

const forbiddenKeyPattern = /(connection|string|token|cookie|password|secret|private.*url|object.*path|file.*url)/i;
const forbiddenValuePatterns = [
  /(?:postgres(?:ql)?|https?):\/\//i,
  /(?:eyJ[A-Za-z0-9_-]{10,}\.){2}[A-Za-z0-9_-]{10,}/,
];

function assertSafeValue(value: unknown, path = 'snapshot'): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertSafeValue(item, `${path}[${index}]`));
    return;
  }

  if (value && typeof value === 'object') {
    Object.entries(value).forEach(([key, child]) => {
      if (forbiddenKeyPattern.test(key)) {
        throw new Error(`Audit snapshot contains a forbidden field at ${path}.${key}`);
      }
      assertSafeValue(child, `${path}.${key}`);
    });
    return;
  }

  if (typeof value === 'string' && forbiddenValuePatterns.some((pattern) => pattern.test(value))) {
    throw new Error(`Audit snapshot contains a forbidden value at ${path}`);
  }
}

function escapeCell(value: string | number | null): string {
  if (value === null) {
    return '未采集';
  }

  return String(value)
    .replace(/\|/g, '\\|')
    .replace(/[\r\n]+/g, ' ');
}

function formatBytes(value: number | null): string {
  if (value === null) {
    return '未采集';
  }

  if (value < 1024) {
    return `${value} B`;
  }

  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let amount = value / 1024;
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }

  return `${amount.toFixed(2)} ${units[unitIndex]}`;
}

function formatRange(range: AuditRange | undefined): string {
  if (!range || (!range.min && !range.max)) {
    return '不适用或未采集';
  }
  return `${range.min ?? '无'} → ${range.max ?? '无'}`;
}

function renderTableSummaries(tables: AuditTableSummary[]): string[] {
  const lines = [
    '| 表 | 行数 | created_at 范围 | updated_at 范围 |',
    '| --- | ---: | --- | --- |',
  ];

  tables.forEach((table) => {
    lines.push(`| ${escapeCell(`${table.schema}.${table.table}`)} | ${table.rowCount} | ${escapeCell(formatRange(table.createdAt))} | ${escapeCell(formatRange(table.updatedAt))} |`);
  });
  return lines;
}

function renderDistributions(tables: AuditTableSummary[]): string[] {
  const lines = [
    '| 表 | 维度 | 值 | 数量 |',
    '| --- | --- | --- | ---: |',
  ];
  const rows = tables.flatMap((table) => table.distributions.map((distribution) => ({
    table: `${table.schema}.${table.table}`,
    ...distribution,
  })));

  if (rows.length === 0) {
    lines.push('| - | - | 未采集 | 0 |');
  } else {
    rows.forEach((row) => {
      lines.push(`| ${escapeCell(row.table)} | ${row.column} | ${escapeCell(row.value)} | ${row.count} |`);
    });
  }
  return lines;
}

function renderFindings(findings: AuditFinding[]): string[] {
  const lines = [
    '| 级别 | 代码 | 数量 | 摘要 |',
    '| --- | --- | ---: | --- |',
  ];

  if (findings.length === 0) {
    lines.push('| info | NONE | 0 | 未发现已定义异常 |');
  } else {
    findings.forEach((finding) => {
      lines.push(`| ${finding.severity} | ${escapeCell(finding.code)} | ${finding.count} | ${escapeCell(finding.summary)} |`);
    });
  }
  return lines;
}

export function buildMigrationAuditReport(snapshot: MigrationAuditSnapshot): string {
  assertSafeValue(snapshot);

  const storageTotal = snapshot.storage.buckets.reduce((sum, bucket) => sum + bucket.totalBytes, 0);
  const criticalCount = snapshot.findings
    .filter((finding) => finding.severity === 'critical')
    .reduce((sum, finding) => sum + finding.count, 0);
  const warningCount = snapshot.findings
    .filter((finding) => finding.severity === 'warning')
    .reduce((sum, finding) => sum + finding.count, 0);
  const lines = [
    '# RockRoll Data Migration Phase A 只读审计报告',
    '',
    '> 本报告只包含结构与聚合统计，不包含连接串、Token、Cookie、密码哈希、私有文件 URL、对象路径或文件内容。',
    '',
    '## 审计元数据',
    '',
    `- 审计编号：${escapeCell(snapshot.metadata.auditId)}`,
    `- 生成时间：${escapeCell(snapshot.metadata.generatedAt)}`,
    `- 数据源标签：${escapeCell(snapshot.metadata.sourceLabel)}`,
    `- 模式：${snapshot.metadata.mode}`,
    '',
    '## 结论',
    '',
    `- critical 异常数：${criticalCount}`,
    `- warning 异常数：${warningCount}`,
    `- 当前状态：${snapshot.metadata.mode === 'offline-fixture' ? '仅离线格式验证，不能代表真实源库状态' : '只读源库审计结果，仍需人工复核'}`,
    '',
    '## 数据库结构摘要',
    '',
    `- PostgreSQL：${escapeCell(snapshot.database.serverVersion)}`,
    `- schema / table / column：${snapshot.database.schemas} / ${snapshot.database.tables} / ${snapshot.database.columns}`,
    `- constraint / index / sequence：${snapshot.database.constraints} / ${snapshot.database.indexes} / ${snapshot.database.sequences}`,
    `- function / trigger：${snapshot.database.functions} / ${snapshot.database.triggers}`,
    `- extensions：${snapshot.database.extensions.map(escapeCell).join(', ') || '无'}`,
    '',
    '## 逐表统计',
    '',
    ...renderTableSummaries(snapshot.tables),
    '',
    '## owner / visibility / status 分布',
    '',
    ...renderDistributions(snapshot.tables),
    '',
    '## Auth 汇总',
    '',
    `- 用户总数：${snapshot.auth.totalUsers}`,
    `- 匿名用户：${snapshot.auth.anonymousUsers}`,
    `- 管理员：${snapshot.auth.adminUsers}`,
    `- 管理员 UUID：${snapshot.auth.adminUserIds.map(escapeCell).join(', ') || '无'}`,
    '',
    '## Storage 汇总',
    '',
    '| bucket | 对象数 | 总大小 | 最大对象 |',
    '| --- | ---: | ---: | ---: |',
    ...snapshot.storage.buckets.map((bucket) => `| ${escapeCell(bucket.bucket)} | ${bucket.objectCount} | ${formatBytes(bucket.totalBytes)} | ${formatBytes(bucket.largestObjectBytes)} |`),
    '',
    `Storage 聚合总大小：${formatBytes(storageTotal)}`,
    '',
    '| content type | 对象数 | 总大小 |',
    '| --- | ---: | ---: |',
    ...snapshot.storage.contentTypes.map((entry) => `| ${escapeCell(entry.contentType)} | ${entry.objectCount} | ${formatBytes(entry.totalBytes)} |`),
    '',
    '## 异常清单',
    '',
    ...renderFindings(snapshot.findings),
    '',
    '## 表依赖顺序',
    '',
    ...snapshot.dependencies.map((dependency, index) => `${index + 1}. ${escapeCell(dependency)}`),
    '',
    '## 容量与停写窗口估算',
    '',
    `- 数据库体量：${formatBytes(snapshot.estimates.databaseBytes)}`,
    `- Storage 体量：${formatBytes(snapshot.estimates.storageBytes)}`,
    `- 导出 / 传输 / 恢复：${escapeCell(snapshot.estimates.estimatedExportMinutes)} / ${escapeCell(snapshot.estimates.estimatedTransferMinutes)} / ${escapeCell(snapshot.estimates.estimatedRestoreMinutes)} 分钟`,
    `- 建议停写窗口：${escapeCell(snapshot.estimates.proposedWriteFreezeMinutes)} 分钟`,
    `- 估算依据：${escapeCell(snapshot.estimates.basis)}`,
    '',
    '## 人工复核',
    '',
    '- [ ] 管理员 UUID 清单已由用户确认。',
    '- [ ] 匿名账号逐一选择绑定永久账号或保留为历史 owner。',
    '- [ ] 源库与仓库 migration 的结构漂移已确认。',
    '- [ ] Storage 清单仅含 bucket 级聚合，未输出对象路径或私有 URL。',
    '- [ ] 停写窗口在至少一次完整演练后重新估算。',
    '',
  ];

  return lines.join('\n');
}
