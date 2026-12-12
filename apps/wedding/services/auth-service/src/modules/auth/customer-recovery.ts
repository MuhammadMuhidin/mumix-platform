import { createNotificationWorker } from '@/shared/password-email/notification-worker.mjs';
import { hash, verify } from 'argon2';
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
    id: string; email: string; version: number; setupPending: boolean; passwordHash: string;
  }[]>`SELECT id, email, version, "passwordHash", "passwordSetupPending" AS "setupPending"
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
    passwordAllowed: async (account, password) => !account.passwordHash || !await verify(account.passwordHash, password),
    emailChange: {
      path: '/dashboard/login/konfirmasi-email',
      findAccount: (tx, accountId) => lockRecoveryCustomer(tx, { accountId }),
      async inUse(tx, email) { return Boolean(await tx.user.findUnique({ where: { email }, select: { id: true } })); },
      async update(tx, account, email) {
        await tx.user.update({ where: { id: account.id }, data: {
          email, email_verified_at: new Date(), version: { increment: 1 },
        } });
      },
    },
    hashPassword: password => hash(password),
    async updatePassword(tx: Tx, account, passwordHash, purpose) {
      // The account version is checked on every authenticated request.
      await tx.user.update({
        where: { id: account.id },
        data: {
          passwordHash, passwordSetupPending: false, mustChangePassword: false,
          temporaryPasswordExpiresAt: null, ...(purpose === 'setup' ? { email_verified_at: new Date() } : { password_updated_at: new Date() }), version: { increment: 1 },
        },
      });
    },
    createTransport: nodemailer.createTransport,
  });
}

export type WeddingRecovery = ReturnType<typeof createWeddingRecovery>;

export function createWeddingNotificationWorker(prisma:PrismaClient,validateJob:(job:Record<string,unknown>)=>Promise<boolean>,env=process.env){return createNotificationWorker({product:'wedding',env,validateJob,transaction:work=>prisma.$transaction(work),query(tx:Tx,sql,values){const {strings,parameters}=bindQueryParameters(sql,values);return tx.$queryRaw(Prisma.sql(strings,...parameters));},createTransport:nodemailer.createTransport});}
