import { hash } from 'argon2';
import nodemailer from 'nodemailer';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { bindQueryParameters, createRecovery } from '@/shared/password-email/recovery.mjs';

type Tx = Prisma.TransactionClient;
type AccountFilter = { accountId?: string; email?: string };

export async function lockRecoveryCustomer(tx: Tx, filter: AccountFilter) {
  const match = filter.accountId
    ? { id: filter.accountId, email: null }
    : { id: null, email: filter.email ?? null };
  const [account] = await tx.$queryRaw<{
    id: string; email: string; version: number; setupPending: boolean;
  }[]>`SELECT id, email, version, "passwordSetupPending" AS "setupPending"
       FROM "User" WHERE role = 'CUSTOMER' AND "deletedAt" IS NULL
         AND (id = ${match.id}::uuid OR email = ${match.email}) FOR UPDATE`;
  return account ?? null;
}

export function createWeddingRecovery(prisma: PrismaClient, origin: () => string, env = process.env) {
  return createRecovery({
    product: 'wedding', origin, passwordPath: '/dashboard/login/pengaturan-kata-sandi', env,
    transaction: work => prisma.$transaction(work),
    query(tx: Tx, sql, values) {
      const { strings, parameters } = bindQueryParameters(sql, values);
      return tx.$queryRaw(Prisma.sql(strings, ...parameters));
    },
    findAccount: lockRecoveryCustomer,
    hashPassword: password => hash(password),
    async updatePassword(tx: Tx, account, passwordHash) {
      // The account version is checked on every Redis session lookup.
      await tx.user.update({
        where: { id: account.id },
        data: {
          passwordHash, passwordSetupPending: false, mustChangePassword: false,
          temporaryPasswordExpiresAt: null, version: { increment: 1 },
        },
      });
    },
    createTransport: nodemailer.createTransport,
  });
}

export type WeddingRecovery = ReturnType<typeof createWeddingRecovery>;
