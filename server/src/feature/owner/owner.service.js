import { listRecords } from '../../shared/school/school.service.js';
import { prisma } from '../../config/prisma.js';
import { listOwnerInstructorProfiles, ownerInstructorAccounts, ownerSearchResources } from './owner.model.js';

export async function getOwnerInstructors(actor, query, db = prisma) {
  const page = await listRecords(ownerInstructorAccounts, actor, query, db);
  if (!page.items.length) return page;
  const profiles = await listOwnerInstructorProfiles(db, page.items.map((row) => row.id));
  const byUser = new Map(profiles.map(({ user_id, ...profile }) => [user_id, profile]));
  return { ...page, items: page.items.map((row) => ({ ...row, ...byUser.get(row.id) })) };
}

export async function searchOwnerRecords(actor, q) {
  const results = await Promise.all(Object.entries(ownerSearchResources).map(async ([module, resource]) => {
    const { items } = await listRecords(resource, actor, { q, limit: 3 });
    return items.map(({ id, label }) => ({ id, label, module }));
  }));
  return results.flat();
}
