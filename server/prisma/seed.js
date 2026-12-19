import { z } from 'zod';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { one, sql, transaction } from '../src/db/repository.js';

try {
  const email = z.email().max(254).parse(process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase());
  await transaction(async (db) => {
    const tenant = await one(db, sql`SELECT id FROM tenants WHERE slug = ${env.GOOGLE_TENANT_SLUG} AND is_active = TRUE FOR UPDATE`);
    if (!tenant) throw new Error('Bootstrap the active school before provisioning an owner');
    const existing = await one(db, sql`SELECT u.id, u.email FROM users u JOIN user_roles ur
      ON ur.tenant_id = u.tenant_id AND ur.user_id = u.id JOIN roles r ON r.tenant_id = ur.tenant_id AND r.id = ur.role_id
      WHERE u.tenant_id = ${tenant.id} AND u.is_active = TRUE AND r.code = 'owner' LIMIT 1`);
    if (existing) {
      if (existing.email === email) return;
      throw new Error('School already has an owner. Provision members through the authenticated API');
    }
    const member = await one(db, sql`SELECT id FROM users WHERE tenant_id = ${tenant.id} AND email = ${email}`);
    if (member) throw new Error('The requested email belongs to an existing member');
    await db.$executeRaw(sql`INSERT INTO users (tenant_id, full_name, email, is_active)
      VALUES (${tenant.id}, 'School Owner', ${email}, TRUE)`);
    await db.$executeRaw(sql`INSERT INTO user_roles (tenant_id, user_id, role_id)
      SELECT u.tenant_id, u.id, r.id FROM users u JOIN roles r ON r.tenant_id = u.tenant_id AND r.code = 'owner'
      WHERE u.tenant_id = ${tenant.id} AND u.email = ${email}`);
  });
  console.log('Initial school owner is provisioned');
} catch (error) {
  console.error(error instanceof z.ZodError ? 'Set SEED_ADMIN_EMAIL to a valid Google email' : error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
