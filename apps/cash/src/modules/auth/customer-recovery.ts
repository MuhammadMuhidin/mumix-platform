import { createNotificationWorker } from '@/shared/password-email/notification-worker.mjs';
import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@/generated/prisma/client';
import { platformEvent } from '@/modules/audit/service';
import { config } from '@/shared/config';
import { db, type Tx } from '@/shared/db';
import { bindQueryParameters, createRecovery } from '@/shared/password-email/recovery.mjs';
import { hashPassword, passwordMatches } from './secrets';

export const recovery = createRecovery({
  product: 'cash',
  origin: () => config().APP_ORIGIN,
  passwordPath: '/login/pengaturan-kata-sandi',
  transaction: work => db('control').$transaction(work),
  query(tx: Tx, sql, values) {
    const { strings, parameters } = bindQueryParameters(sql, values);
    return tx.$queryRaw(Prisma.sql(strings, ...parameters));
  },
  findAccount,
  passwordAllowed: async (account, password) => !await passwordMatches(account.passwordHash ?? null, password),
  emailChange: {
    path: '/login/konfirmasi-email',
    findAccount: (tx, accountId) => findAccount(tx, { accountId }),
    async inUse(tx, email) { return Boolean(await tx.account.findUnique({ where: { email }, select: { id: true } })); },
    async update(tx, account, email) {
      await tx.account.update({ where: { id: account.id }, data: { email, email_verified_at: new Date() } });
      await tx.session.updateMany({ where: { user_id: account.id, revoked_at: null }, data: { revoked_at: new Date() } });
      await tx.credential.deleteMany({ where: { user_id: account.id } });
      await platformEvent(tx, account.id, 'CUSTOMER_EMAIL_CONFIRMED', account.id, randomUUID());
    },
  },
  hashPassword,
  async updatePassword(tx: Tx, account, passwordHash, purpose) {
    await tx.account.update({
      where: { id: account.id },
      data: { password_hash: passwordHash, must_change_password: false, temporary_password_expires_at: null,
        email_verified_at: new Date(),
        ...(purpose === 'reset' ? { password_updated_at: new Date() } : {}) },
    });
    await tx.credential.deleteMany({ where: { user_id: account.id } });
    await tx.session.updateMany({ where: { user_id: account.id, revoked_at: null }, data: { revoked_at: new Date() } });
    await platformEvent(tx, account.id, 'CUSTOMER_PASSWORD_RECOVERED', account.id, randomUUID());
  },
  createTransport: nodemailer.createTransport,
});

async function findAccount(tx: Tx, filter: import('@/shared/password-email/recovery.mjs').AccountFilter) {
    const [account] = await tx.$queryRaw<{ id: string; email: string; setupPending: boolean; passwordHash: string | null }[]>`
      SELECT a.id, a.email, a.password_hash AS "passwordHash", (a.password_hash IS NULL) AS "setupPending"
      FROM accounts a JOIN tenants t ON t.owner_id = a.id
      WHERE a.role = 'CUSTOMER' AND a.status = 'ACTIVE'
        AND (a.id = ${filter.accountId ?? null}::uuid OR a.email = ${filter.email ?? null})
      FOR UPDATE OF a`;
    return account ?? null;
}

export const notificationWorker = createNotificationWorker({product:'cash',async validateJob(job){
  if(job.kind!=='cash.proof-ready')return true;
  if(typeof job.scope_id!=='string'||typeof job.subject_id!=='string')return false;
  const [row]=await db('control').$queryRaw<{pending:boolean}[]>`SELECT notification_cash_proof_pending(${job.scope_id}::uuid,${job.subject_id}::uuid) AS pending`;
  return row?.pending===true;
},async resolveDetails(job){
  if(job.kind!=='cash.proof-ready')return null;
  if(typeof job.scope_id!=='string'||typeof job.subject_id!=='string')return null;
  const [row]=await db('control').$queryRaw<{details:string|null}[]>`SELECT notification_cash_proof_details(${job.scope_id}::uuid,${job.subject_id}::uuid) AS details`;
  return row?.details?[row.details]:null;
},transaction:work=>db('control').$transaction(work),query(tx:Tx,sql,values){const {strings,parameters}=bindQueryParameters(sql,values);return tx.$queryRaw(Prisma.sql(strings,...parameters));},createTransport:nodemailer.createTransport});
