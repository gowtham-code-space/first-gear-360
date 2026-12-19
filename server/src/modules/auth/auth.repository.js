import { prisma } from '../../config/prisma.js';
import { ROLES } from '../../constants/roles.js';

export const authRepository = {
  findUserById(id) {
    return prisma.user.findUnique({
      where: { id },
    });
  },

  findUserByEmail(email) {
    return prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
  },

  async upsertGoogleUser({ googleId, email, name, avatarUrl }) {
    const normalizedEmail = email.toLowerCase();
    const now = new Date();

    const byGoogleId = await prisma.user.findUnique({ where: { googleId } });
    if (byGoogleId) {
      return prisma.user.update({
        where: { id: byGoogleId.id },
        data: {
          name: name ?? byGoogleId.name,
          avatarUrl: avatarUrl ?? byGoogleId.avatarUrl,
          lastLoginAt: now,
        },
      });
    }

    const byEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (byEmail) {
      return prisma.user.update({
        where: { id: byEmail.id },
        data: {
          googleId,
          name: name ?? byEmail.name,
          avatarUrl: avatarUrl ?? byEmail.avatarUrl,
          lastLoginAt: now,
        },
      });
    }

    return prisma.user.create({
      data: {
        googleId,
        email: normalizedEmail,
        name: name || normalizedEmail.split('@')[0],
        avatarUrl: avatarUrl || null,
        role: ROLES.USER,
        isActive: true,
        lastLoginAt: now,
      },
    });
  },

  createRefreshToken({ tokenHash, familyId, userId, userAgent, ipAddress, expiresAt }) {
    return prisma.refreshToken.create({
      data: {
        tokenHash,
        familyId,
        userId,
        userAgent: userAgent || null,
        ipAddress: ipAddress || null,
        expiresAt,
      },
    });
  },

  findRefreshTokenByHash(tokenHash) {
    return prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
  },

  async rotateRefreshToken({ oldTokenId, newTokenData }) {
    return prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: newTokenData,
      });

      await tx.refreshToken.update({
        where: { id: oldTokenId },
        data: {
          revokedAt: new Date(),
          replacedByTokenId: created.id,
        },
      });

      return created;
    });
  },

  revokeRefreshTokenByHash(tokenHash) {
    return prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  revokeTokenFamily(familyId) {
    return prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  revokeAllUserTokens(userId) {
    return prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  listActiveUserSessions(userId) {
    return prisma.refreshToken.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  revokeSessionByIdForUser(sessionId, userId) {
    return prisma.refreshToken.updateMany({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  },
};
