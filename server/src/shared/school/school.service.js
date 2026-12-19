import { insert, requireRow, transaction, update } from '../../db/repository.js';
import { audit, listRows, lockTenant } from './school.model.js';

export function listRecords(resource, actor, query) {
  const scope = resource.scope?.(actor);
  return listRows({ ...resource, scope }, actor.tenantId, query);
}

export function createRecord({ table, serialize }, actor, body) {
  return transaction(async (db) => {
    if (serialize) await lockTenant(db, actor.tenantId);
    const id = await insert(db, table, { tenant_id: actor.tenantId, ...body });
    await audit(db, actor, table, id, 'create');
    return { id };
  });
}

export function editRecord({ table, serialize }, actor, id, body) {
  return transaction(async (db) => {
    if (serialize) await lockTenant(db, actor.tenantId);
    const recordId = BigInt(id);
    await requireRow(db, table, actor.tenantId, recordId, true);
    await update(db, table, actor.tenantId, recordId, body);
    await audit(db, actor, table, recordId, 'update');
    return { id };
  });
}
