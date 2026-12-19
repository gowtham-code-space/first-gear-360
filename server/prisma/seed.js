import { z } from 'zod';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql, transaction } from '../src/db/repository.js';
import { findGoogleAccountByEmail, findUserRoles } from '../src/feature/auth/auth.model.js';
import { lockSchool } from '../src/shared/school/school.model.js';

const roleNames = {
  owner: 'Owner',
  learner: 'Learner',
  fleet_manager: 'Mechanic',
  accountant: 'Accountant',
  instructor: 'Instructor',
  receptionist: 'Receptionist',
};
const approvedAccounts = z.partialRecord(z.enum(Object.keys(roleNames)), z.email().max(254)
  .transform((email) => email.trim().toLowerCase()));

try {
  const provided = process.env.SEED_ROLE_ACCOUNTS;
  const accounts = approvedAccounts.parse(provided ? JSON.parse(provided) : { owner: process.env.SEED_ADMIN_EMAIL });
  const entries = Object.entries(accounts).filter(([, email]) => email);
  if (!entries.length) throw new Error('Provide at least one approved school account');
  await transaction(async (db) => {
    await lockSchool(db);
    for (const [code, email] of entries) {
      const existing = await findGoogleAccountByEmail(db, email);
      if (existing) {
        const roles = await findUserRoles(db, existing.id);
        if (!roles.includes(code)) throw new Error(`Existing account conflicts with the ${code} role`);
        continue;
      }
      if (code === 'owner') {
        const owner = await one(db, sql`SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
          WHERE r.code = 'owner' LIMIT 1`);
        if (owner) throw new Error('An owner is already provisioned');
      }
      const role = await one(db, sql`SELECT id FROM roles WHERE code = ${code}`);
      if (!role) throw new Error(`Missing role: ${code}`);
      const userId = await insert(db, 'users', { full_name: roleNames[code], email, is_active: true });
      await insert(db, 'user_roles', { user_id: userId, role_id: role.id });
    }
  });
  console.log(`Verified ${entries.length} approved account mappings. Google identities will be linked at sign-in.`);
} catch (error) {
  console.error(error instanceof z.ZodError || error instanceof SyntaxError
    ? 'Provide valid approved email addresses in SEED_ROLE_ACCOUNTS or SEED_ADMIN_EMAIL'
    : error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
