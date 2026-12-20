import { listRecords } from '../../shared/school/school.service.js';
import { ownerSearchResources } from './owner.model.js';

export async function searchOwnerRecords(actor, q) {
  const results = await Promise.all(Object.entries(ownerSearchResources).map(async ([module, resource]) => {
    const { items } = await listRecords(resource, actor, { q, limit: 3 });
    return items.map(({ id, label }) => ({ id, label, module }));
  }));
  return results.flat();
}
