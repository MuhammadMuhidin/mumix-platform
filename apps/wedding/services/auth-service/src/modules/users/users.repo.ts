import { hash } from 'argon2';
import { randomBytes } from 'node:crypto';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { lockRecoveryCustomer, type WeddingRecovery } from '@/modules/auth/customer-recovery';
import { ApiError } from '@/shared/http';
import { canResendReset, deliveryStatusLabels, emailChangeStatusLabels, passwordStatusLabel, type EmailChangeAction } from '@/shared/password-email/recovery.mjs';

const userFields = {
  id: true, email: true, role: true, deletedAt: true, version: true,
} satisfies Prisma.UserSelect;

export type RecoveryAction = 'reset' | 'resend-setup' | 'resend-reset';

export function createUsersRepo(prisma: PrismaClient, recovery: WeddingRecovery) {
  return {
    listCustomers() {
      return prisma.user.findMany({
        where: { role: 'CUSTOMER' }, orderBy: { email: 'asc' }, select: userFields,
      });
    },
    listRecovery() {
      return prisma.$transaction(async tx => {
        const customers = await tx.user.findMany({
          where: { role: 'CUSTOMER' }, select: { id: true, passwordSetupPending: true, email_verified_at: true, password_updated_at: true },
        });
        const ids = customers.map(({ id }) => id);
        const statuses = await recovery.statuses(tx, ids);
        const emailChanges = await recovery.emailStatuses(tx, ids);
        return customers.map(({ id, passwordSetupPending, email_verified_at, password_updated_at }) => {
          const status = statuses.get(id);
          const change = emailChanges.get(id);
          const passwordLabel = passwordStatusLabel(status, passwordSetupPending, Boolean(password_updated_at));
          return {
            id, passwordLabel, setupPending: passwordSetupPending, emailVerified: Boolean(email_verified_at), emailChange: change ? { ...change, label: emailChangeStatusLabels[change.status], smtpLabel: deliveryStatusLabels[change.smtpStatus] } : null,
            delivery: status ? { ...status, label: passwordStatusLabel(status, passwordSetupPending), smtpLabel: deliveryStatusLabels[status.smtpStatus] } : null,
          };
        });
      });
    },
    async createCustomer(email: string) {
      // User.passwordHash remains non-null for compatibility with existing auth and migrations.
      const passwordHash = await hash(randomBytes(32));
      try {
        return await prisma.$transaction(async tx => {
          const user = await tx.user.create({
            data: { email, passwordHash, role: 'CUSTOMER', passwordSetupPending: true },
            select: userFields,
          });
          if (!await recovery.issue(tx, { id: user.id, email: user.email, setupPending: true }, 'setup')) {
            throw new ApiError(409, 'USER_UPDATE_CONFLICT', 'Setup already requested');
          }
          return user;
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
        throw error;
      }
    },
    updateCustomer(id: string, expectedVersion: number, deletedAt: Date | null) {
      return prisma.$transaction(async tx => {
        const updated = await tx.user.updateManyAndReturn({
          where: { id, role: 'CUSTOMER', deletedAt: deletedAt === null ? { not: null } : null, version: expectedVersion },
          data: { deletedAt, version: { increment: 1 } },
          select: userFields,
        });
        if (updated.length && deletedAt !== null) {
          await recovery.revoke(tx, id);
          await recovery.cancelEmailChange(tx, id);
        }
        return updated;
      });
    },
    changeEmail(id: string, expectedVersion: number, action: EmailChangeAction, email?: string) {
      return prisma.$transaction(async tx => {
        const customer = await lockRecoveryCustomer(tx, { accountId: id });
        if (!customer || customer.version !== expectedVersion || !await recovery.requestEmailChange(tx, customer, action, email)) {
          throw new ApiError(409, 'USER_UPDATE_CONFLICT', 'Perubahan email tidak tersedia. Periksa alamat dan status permintaan.');
        }
        return { id, email: customer.email };
      });
    },
    sendRecovery(id: string, expectedVersion: number, action: RecoveryAction) {
      return prisma.$transaction(async tx => {
        const customer = await lockRecoveryCustomer(tx, { accountId: id });
        const purpose = action === 'resend-setup' ? 'setup' : 'reset';
        if (!customer || customer.version !== expectedVersion || customer.setupPending !== (purpose === 'setup') ||
            (action === 'resend-reset' && !canResendReset(await recovery.status(tx, id)))) {
          throw new ApiError(409, 'USER_UPDATE_CONFLICT', 'Customer state or version has changed');
        }
        if (!await recovery.issue(tx, customer, purpose)) {
          throw new ApiError(429, 'RECOVERY_COOLDOWN', 'Email recently requested');
        }
        return { id: customer.id, email: customer.email };
      });
    },
  };
}
