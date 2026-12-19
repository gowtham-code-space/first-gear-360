import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql } from '../src/db/repository.js';
import { getLearnerFile, uploadLearnerFile, validateDocumentType } from '../src/feature/documents/documents.service.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

test('private document upload rejects mislabeled files', () => {
  assert.doesNotThrow(() => validateDocumentType('image/png', 'fixture.png', png));
  assert.throws(() => validateDocumentType('application/pdf', 'fixture.pdf', png), { statusCode: 415 });
  assert.throws(() => validateDocumentType('image/png', 'fixture.pdf', png), { statusCode: 415 });
});

test('TiDB stores private file bytes and only the learner or admissions can retrieve them', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back document fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    const tenant = await one(db, sql`SELECT id FROM tenants WHERE slug = 'firstgear-demo'`);
    const course = await one(db, sql`SELECT id FROM courses WHERE tenant_id = ${tenant.id} LIMIT 1`);
    const unique = randomUUID();
    const userId = await insert(db, 'users', {
      tenant_id: tenant.id, full_name: 'Document fixture', email: `${unique}@example.invalid`, is_active: true,
    });
    const learnerId = await insert(db, 'learners', {
      tenant_id: tenant.id, user_id: userId, learner_code: unique, full_name: 'Document fixture',
    });
    const enrollmentId = await insert(db, 'enrollments', {
      tenant_id: tenant.id, learner_id: learnerId, course_id: course.id, enrollment_code: unique,
      agreed_price: '100.00', included_lessons: 1, lesson_duration_minutes: 45,
    });
    const actor = { tenantId: tenant.id, userId, permissions: new Set(['learning.read_own']) };
    const metadata = { file_name: 'fixture.png', document_type: 'photo' };
    await assert.rejects(uploadLearnerFile(db, { ...actor, userId: 0n }, enrollmentId, metadata, 'image/png', png), {
      statusCode: 404,
    });
    const { id } = await uploadLearnerFile(db, actor, enrollmentId, metadata, 'image/png', png);
    const file = await getLearnerFile(actor, id, db);
    assert.deepEqual(Buffer.from(file.content), png);
    await assert.rejects(getLearnerFile({ ...actor, userId: 0n }, id, db), { statusCode: 404 });
    await assert.rejects(getLearnerFile({ ...actor, tenantId: 0n, permissions: new Set(['admissions.manage']) }, id, db), {
      statusCode: 404,
    });
    throw rollback;
  }, { timeout: 30000 }), { message: rollback.message });
});

test.after(async () => prisma.$disconnect());
