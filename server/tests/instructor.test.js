import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql } from '../src/db/repository.js';
import { lessonBody } from '../src/feature/instructor/instructor.routes.js';
import { workspace, reportFile } from '../src/feature/instructor/instructor.model.js';
import * as service from '../src/feature/instructor/instructor.service.js';
import { lessonAssessmentBody } from '../src/feature/learning/learning.validation.js';
import { notificationRead } from '../src/feature/administration/administration.service.js';

const membership = { userId: 1n, roles: new Set(['instructor']), permissions: new Set(['learning.record']) };

test('Instructor workspace requires role, permission and a linked active profile', async () => {
  const db = { $queryRaw: async () => [] };
  await assert.rejects(service.instructorContext({ ...membership, roles: new Set() }, db), /Instructor access/);
  await assert.rejects(service.instructorContext({ ...membership, permissions: new Set() }, db), /Instructor access/);
  await assert.rejects(service.instructorContext(membership, db), /link your account/);
});

test('Instructor actions exclude admin transitions and client-supplied assignments', () => {
  for (const body of [{}, { action: 'cancel' }, { action: 'confirm' }, { notes: '', instructor_id: 3 }]) {
    assert.equal(lessonBody.safeParse(body).success, false);
  }
  assert.equal(lessonBody.parse({ action: 'start', notes: ' Hello ' }).notes, 'Hello');
});

test('Instructor reads, attendance, assessment updates and reporting stay scoped and roll back', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async (t) => {
  t.after(() => prisma.$disconnect());
  const rollback = new Error('Rollback fixtures');
  const tag = randomUUID().slice(0, 8);
  await assert.rejects(prisma.$transaction(async (db) => {
    const role = await one(db, sql`SELECT id,tenant_id FROM roles WHERE tenant_id=1 AND code='instructor'`);
    const add = (table, fields) => insert(db, table, { tenant_id: role.tenant_id, ...fields });
    async function createActor(code) {
      const userId = await add('users', { full_name: code, email: code + '@example.invalid', is_active: true });
      await add('user_roles', { user_id: userId, role_id: role.id });
      await add('instructors', { employee_code: code, full_name: code, user_id: userId, status: 'active' });
      return service.instructorContext({ ...membership, userId }, db);
    }
    const actor = await createActor('A' + tag);
    const other = await createActor('B' + tag);
    const learner_id = await add('learners', { learner_code: tag, full_name: 'Test learner' });
    const vehicle_id = await add('vehicles', {
      vehicle_code: tag, registration_number: tag, name: 'Test vehicle', vehicle_type: 'car',
    });
    const lesson = (offset) => add('lessons', {
      learner_id, instructor_id: actor.instructorId, vehicle_id, lesson_type: 'practical',
      starts_at: new Date(Date.now() + offset), ends_at: new Date(Date.now() + offset + 3600000),
      status: 'scheduled', counts_toward_credits: false,
    });
    const id = await lesson(-86400000);
    const missed = await lesson(-172800000);
    const future = await lesson(86400000);
    const note = await add('notifications', { user_id: actor.userId, title: 'Test', category: 'lesson', message: tag });
    await assert.rejects(service.recordLesson(db, other, { notes: 'wrong' }, id), { statusCode: 404 });
    await assert.rejects(service.recordLesson(db, actor, { action: 'start' }, future), { statusCode: 409 });
    await service.recordLesson(db, actor, { action: 'no_show' }, missed);
    await service.recordLesson(db, actor, { action: 'start' }, id);
    await service.recordLesson(db, actor, { action: 'complete', notes: tag }, id);
    const { skills } = await workspace(db, actor);
    const body = lessonAssessmentBody.parse({
      readiness: 'progressing', feedback: tag,
      ratings: skills.filter((s) => Number(s.is_active)).map((s) => ({ skill_id: String(s.id), rating: 80 })),
    });
    await assert.rejects(service.assess(db, other, body, id), { statusCode: 404 });
    await assert.rejects(service.assess(db, actor, body, missed), { statusCode: 409 });
    const first = await service.assess(db, actor, body, id);
    body.ratings[0].rating = 65;
    assert.deepEqual(await service.assess(db, actor, body, id), first);
    const issue = { issue_description: tag, severity: 'high' };
    await assert.rejects(service.reportBreakdown(db, other, issue, id), { statusCode: 404 });
    const report = await service.reportBreakdown(db, actor, issue, id);
    await assert.rejects(service.editReport(db, other, issue, report.id), { statusCode: 404 });
    await service.editReport(db, actor, { ...issue, severity: 'medium' }, report.id);
    const bytes = Buffer.from('%PDF-1.4\n%%EOF');
    await service.attachReportFile(db, actor, report.id, 'test.pdf', 'application/pdf', bytes);
    assert.equal(await reportFile(db, other, report.id), undefined);
    assert.deepEqual(Buffer.from((await reportFile(db, actor, report.id)).content), bytes);
    await notificationRead(db, actor, {}, note);
    const data = await workspace(db, actor);
    assert.equal(data.lessons.find((r) => r.id === id).attendance_status, 'present');
    assert.equal(data.lessons.find((r) => r.id === id).notes, tag);
    assert.equal(data.lessons.find((r) => r.id === missed).attendance_status, 'absent');
    assert.equal(data.lessons.find((r) => r.id === future).status, 'needs_reschedule');
    assert.equal(data.assessments.length, 1);
    assert.equal(data.ratings.length, body.ratings.length);
    assert.ok(data.ratings.some((r) => Number(r.rating) === 65));
    assert.equal(data.reports[0].severity, 'medium');
    assert.ok(data.notifications[0].read_at);
    const unassigned = await workspace(db, other);
    for (const key of ['lessons', 'learners', 'assessments', 'ratings', 'reports', 'notifications']) {
      assert.equal(unassigned[key].length, 0);
    }
    throw rollback;
  }, { timeout: 180000 }), (error) => error === rollback);
  assert.equal(await one(prisma, sql`SELECT id FROM learners WHERE learner_code=${tag}`), undefined);
});
