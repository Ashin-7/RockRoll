// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  buildMigrationAuditReport,
  type MigrationAuditSnapshot,
} from '../src/migration-audit/report.js';

function createFixture(): MigrationAuditSnapshot {
  return {
    metadata: {
      auditId: 'phase-a-offline-001',
      generatedAt: '2026-08-25T00:00:00.000Z',
      sourceLabel: 'offline-redacted-fixture',
      mode: 'offline-fixture',
    },
    database: {
      serverVersion: 'offline-placeholder',
      schemas: 3,
      tables: 19,
      columns: 120,
      constraints: 42,
      indexes: 28,
      sequences: 0,
      functions: 2,
      triggers: 8,
      extensions: ['pgcrypto'],
    },
    tables: [{
      schema: 'public',
      table: 'archive_items',
      rowCount: 12,
      createdAt: { min: '2026-01-01T00:00:00Z', max: '2026-08-01T00:00:00Z' },
      updatedAt: { min: null, max: null },
      distributions: [
        { column: 'visibility', value: 'public', count: 12 },
        { column: 'status', value: 'ready', count: 12 },
      ],
    }],
    auth: {
      totalUsers: 4,
      anonymousUsers: 1,
      adminUsers: 1,
      adminUserIds: ['00000000-0000-4000-8000-000000000001'],
    },
    storage: {
      buckets: [{
        bucket: 'media-fixture',
        objectCount: 3,
        totalBytes: 4096,
        largestObjectBytes: 2048,
      }],
      contentTypes: [{ contentType: 'audio/mpeg', objectCount: 3, totalBytes: 4096 }],
    },
    dependencies: [
      'auth.users -> public.profiles',
      'public.archive_collections -> public.archive_items',
    ],
    findings: [{
      code: 'ARCHIVE_POSITION_DUPLICATE',
      severity: 'critical',
      count: 2,
      summary: '同一 collection 内存在重复 position。',
    }],
    estimates: {
      databaseBytes: 8192,
      storageBytes: 4096,
      estimatedExportMinutes: null,
      estimatedTransferMinutes: null,
      estimatedRestoreMinutes: null,
      proposedWriteFreezeMinutes: null,
      basis: '离线 fixture 只能验证格式，不能估算真实窗口。',
    },
  };
}

describe('migration audit report', () => {
  it('preflights the source role without exposing its identity', () => {
    const sql = readFileSync(
      new URL('../src/migration-audit/readonly-role-preflight.sql', import.meta.url),
      'utf8',
    );
    const mutatingStatements = sql
      .split(/\r?\n/)
      .filter((line) => /^\s*(insert|update|delete|merge|copy|create|alter|drop|truncate|grant|revoke)\b/i.test(line));

    expect(sql).toMatch(/set transaction read only;/i);
    expect(sql).toMatch(/rolsuper/i);
    expect(sql).toMatch(/rolbypassrls/i);
    expect(sql).toMatch(/has_table_privilege/i);
    expect(sql).toMatch(/has_table_privilege\([^\n]+, 'SELECT'\)/i);
    expect(sql).toMatch(/has_sequence_privilege/i);
    expect(sql).toMatch(/has_schema_privilege/i);
    expect(sql).toMatch(/preflight_passed/i);
    expect(sql).not.toMatch(/select\s+(?:current_user|session_user)/i);
    expect(sql).not.toMatch(/rolname\s+as/i);
    expect(mutatingStatements).toEqual([]);
  });

  it('keeps the source audit SQL inside a read-only transaction', () => {
    const sql = readFileSync(
      new URL('../src/migration-audit/readonly-audit.sql', import.meta.url),
      'utf8',
    );
    const mutatingStatements = sql
      .split(/\r?\n/)
      .filter((line) => /^\s*(insert|update|delete|merge|copy|create|alter|drop|truncate|grant|revoke)\b/i.test(line));

    expect(sql).toMatch(/set transaction read only;/i);
    expect(sql).toMatch(/rollback;/i);
    expect(sql).not.toMatch(/select\s+\*/i);
    expect(mutatingStatements).toEqual([]);
  });

  it('renders only aggregate Phase A sections from an offline fixture', () => {
    const report = buildMigrationAuditReport(createFixture());

    expect(report).toContain('# RockRoll Data Migration Phase A 只读审计报告');
    expect(report).toContain('仅离线格式验证，不能代表真实源库状态');
    expect(report).toContain('| public.archive_items | 12 |');
    expect(report).toContain('| critical | ARCHIVE_POSITION_DUPLICATE | 2 |');
    expect(report).toContain('4.00 KiB');
    expect(report).not.toMatch(/object[_ ]?path/i);
    expect(report).not.toMatch(/https?:\/\//i);
  });

  it('rejects connection URLs even when hidden in an allowed field', () => {
    const fixture = createFixture();
    fixture.metadata.sourceLabel = 'postgresql://readonly:secret@source/db';

    expect(() => buildMigrationAuditReport(fixture))
      .toThrow('Audit snapshot contains a forbidden value');
  });

  it('rejects unknown credential or private-path fields at runtime', () => {
    const fixture = createFixture() as MigrationAuditSnapshot & {
      storageConnection?: string;
    };
    fixture.storageConnection = 'redacted-but-not-allowed';

    expect(() => buildMigrationAuditReport(fixture))
      .toThrow('Audit snapshot contains a forbidden field');
  });

  it('escapes markdown from labels and summaries', () => {
    const fixture = createFixture();
    fixture.metadata.sourceLabel = 'source|fixture';
    fixture.findings[0].summary = 'line one\nline two';

    const report = buildMigrationAuditReport(fixture);

    expect(report).toContain('source\\|fixture');
    expect(report).toContain('line one line two');
  });
});
