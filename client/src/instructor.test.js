import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Instructor uses assigned IDs, school time and recorded ratings without demo records', async (t) => {
  const vite = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { apiClient } = await vite.ssrLoadModule('/src/api/axios.js');
  const { loadInstructor, saveInstructor } = await vite.ssrLoadModule('/src/api/instructor.js');
  const start = '2026-10-05T20:00:00Z';
  const payload = {
    profile: { id: '3', full_name: 'Instructor', timezone: 'Asia/Kolkata' },
    learners: ['4', '5'].map((id) => ({ id, full_name: 'Same Name', created_at: start })),
    lessons: [{
      id: '9', learner_id: '5', course: 'Practical', starts_at: start, ends_at: '2026-10-05T21:00:00Z',
      actual_start_at: start, actual_end_at: '2026-10-05T20:45:00Z', status: 'completed',
    }],
    assessments: [{ id: '7', lesson_id: '9', readiness: 'progressing' }],
    skills: [{ id: '2', name: 'Braking' }, { id: '3', name: 'Parking' }],
    ratings: [{ skill_id: '2', assessment_id: '7', rating: 81 }],
    feedback: [], notifications: [], shifts: [], leaves: [], reports: [],
  };
  const calls = [];
  apiClient.defaults.adapter = async (config) => {
    calls.push([config.method, config.url, config.headers['Idempotency-Key']]);
    return { config, status: 200, data: { data: payload } };
  };
  const data = await loadInstructor();
  assert.equal(data.Lessons[0].date, '2026-10-06');
  assert.equal(data.Lessons[0].end, '02:30');
  assert.equal(data.teachingHours, 0.75);
  assert.equal(data.Learners[0].course, undefined);
  assert.equal(data.Learners[1].course, 'Practical');
  assert.equal(data.Progress[0].learnerId, '5');
  assert.deepEqual(data.Progress[0].scores, { 2: 4.05 });
  assert.equal(data.Maintenance.length, 0);
  await saveInstructor('Progress', data.Progress[0], '9', {}, 'review');
  await saveInstructor('Lessons', {}, '9', { notes: 'Test' }, 'update');
  await saveInstructor('Maintenance', {}, '9', {}, 'create');
  await saveInstructor('Maintenance', { id: '33' }, '', {}, 'edit');
  assert.deepEqual(calls, [
    ['get', '/instructor/workspace', undefined],
    ['post', '/instructor/lessons/9/assessment', 'review'],
    ['post', '/instructor/lessons/9/status', 'update'],
    ['post', '/instructor/lessons/9/breakdowns', 'create'],
    ['patch', '/instructor/breakdowns/33', 'edit'],
  ]);
  apiClient.defaults.adapter = async () => { throw Error('Unavailable'); };
  await assert.rejects(loadInstructor(), /Unavailable/);
});
