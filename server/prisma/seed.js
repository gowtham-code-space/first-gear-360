import { prisma } from '../src/config/prisma.js';
import { logger } from '../src/config/logger.js';
import { ROLES } from '../src/constants/roles.js';

async function main() {
  const seedEmail = process.env.SEED_ADMIN_EMAIL || 'admin@local.dev';

  const admin = await prisma.user.upsert({
    where: { email: seedEmail },
    update: {},
    create: {
      email: seedEmail,
      name: 'System Admin',
      role: ROLES.ADMIN,
      isActive: true,
    },
  });

  logger.info({ userId: admin.id, email: admin.email, role: admin.role }, 'Seed completed');
}

main()
  .catch((error) => {
    logger.error({ err: error }, 'Seed failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
