import { insert, requireRow, transaction, update } from '../../db/repository.js';
import { audit, listRows, lockSchool } from './school.model.js';

export function listRecords(resource, actor, query, db) {
  const scope = resource.scope?.(actor);
  return listRows({ ...resource, scope }, query, db);
}

export function createRecord({ table, serialize }, actor, body) {
  return transaction(async (db) => {
    if (serialize) await lockSchool(db);
    const id = await insert(db, table, { ...body });
    await audit(db, actor, table, id, 'create');
    return { id };
  });
}

export function editRecord({ table, serialize }, actor, id, body) {
  return transaction(async (db) => {
    if (serialize) await lockSchool(db);
    const recordId = BigInt(id);
    await requireRow(db, table, recordId, true);
    await update(db, table, recordId, body);
    await audit(db, actor, table, recordId, 'update');
    return { id };
  });
}
