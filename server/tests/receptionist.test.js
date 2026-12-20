import test from 'node:test';
import assert from 'node:assert/strict';
import { frontDesk } from '../src/feature/receptionist/workspace.js';

const permissions = new Set(['calendar.manage','admissions.manage','finance.manage','licence.manage']);
const actor = { roles:new Set(['receptionist']),permissions,userId:11n };

test('Front desk requires an active receptionist with all required module permissions', async () => {
  const db = { $queryRaw: async () => [] };
  await assert.rejects(frontDesk(db,{...actor,roles:new Set(['owner'])}),{statusCode:403});
  await assert.rejects(frontDesk(db,{...actor,permissions:new Set(['calendar.manage'])}),{statusCode:403});
  await assert.rejects(frontDesk(db,actor),{statusCode:403});
});

test('Receptionist lists are school scoped and notifications are personal', async () => {
  const queries=[];
  const db = { $queryRaw: async (query) => {
    if (query.sql.includes('FROM school_settings')) return [{tenant_id:7n}];
    queries.push(query);
    return [];
  }};
  const data = await frontDesk(db,actor);
  assert.deepEqual(data.Enquiries,[]);
  assert.deepEqual(data.Payments,[]);
  for (const q of queries) {
    assert.match(q.sql,/tenant_id/);
    assert.ok(q.values.includes(7n));
  }
  assert.ok(queries.find(q=>q.sql.includes('FROM notifications')).values.includes(actor.userId));
});
