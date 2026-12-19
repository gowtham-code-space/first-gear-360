import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../src/config/prisma.js';
import { one, sql } from '../src/db/repository.js';
import { getDashboardOverview, getReportActivity, startOfSchoolDay } from '../src/feature/reporting/reporting.service.js';

test('reporting boundaries follow both India time and daylight-saving changes', () => {
  assert.equal(startOfSchoolDay('2026-01-01', 'Asia/Kolkata').toISOString(), '2025-12-31T18:30:00.000Z');
  assert.equal(startOfSchoolDay('2026-03-08', 'America/New_York').toISOString(), '2026-03-08T05:00:00.000Z');
  assert.equal(startOfSchoolDay('2026-03-09', 'America/New_York').toISOString(), '2026-03-09T04:00:00.000Z');
});

test('report activity rejects reversed dates before querying and powerless dashboards return no queues', async () => {
  const actor = { tenantId: 0n, userId: 0n, timezone: 'Asia/Kolkata', permissions: new Set() };
  await assert.rejects(getReportActivity(actor, { from: '2026-02-01', to: '2026-01-01' }), { statusCode: 400 });
  const result = await getDashboardOverview(actor);
  assert.deepEqual(Object.keys(result), ['date', 'timezone']);
});

test('TiDB serves dashboard queues by role and date-filtered reports', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const tenant = await one(prisma, sql`SELECT id, timezone FROM tenants WHERE slug = 'firstgear-demo'`);
  const actor = { tenantId: tenant.id, userId: 0n, timezone: tenant.timezone };
  const staff = await getDashboardOverview({
    ...actor, permissions: new Set(['admissions.manage', 'licence.manage', 'finance.manage', 'calendar.manage']),
  });
  assert.ok(Array.isArray(staff.recent_enrollments));
  assert.ok(Array.isArray(staff.instructor_absences));
  assert.ok(Array.isArray(staff.pending_invoices));
  const learner = await getDashboardOverview({
    ...actor, permissions: new Set(['learning.read_own', 'finance.read_own']),
  });
  assert.deepEqual(learner.lessons, []);
  assert.deepEqual(learner.pending_invoices, []);
  assert.equal(learner.recent_enrollments, undefined);
  assert.equal(learner.fleet_attention, undefined);
  const report = await getReportActivity(actor, { from: '2026-01-01', to: '2026-02-28' });
  assert.deepEqual(report.monthly.map((month) => month.month), ['2026-01', '2026-02']);
  assert.ok(report.enrollments.length > 0);
  assert.ok(report.vehicles.length > 0);
});

test.after(async () => prisma.$disconnect());
