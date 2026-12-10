import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@/generated/prisma/client';
import { platformEvent } from '@/modules/audit/service';
import { config } from '@/shared/config';
import { db, type Tx } from '@/shared/db';
import { bindQueryParameters, createRecovery } from '@/shared/password-email/recovery.mjs';
import { hashPassword } from './secrets';

export const recovery = createRecovery({
  product: 'cash',
  origin: () => config().APP_ORIGIN,
  passwordPath: '/login/pengaturan-kata-sandi',
  transaction: work => db('control').$transaction(work),
  query(tx: Tx, sql, values) {
    const { strings, parameters } = bindQueryParameters(sql, values);
    return tx.$queryRaw(Prisma.sql(strings, ...parameters));
  },
  async findAccount(tx: Tx, filter) {
    const [account] = await tx.$queryRaw<{ id: string; email: string; setupPending: boolean }[]>`
      SELECT a.id, a.email, (a.password_hash IS NULL) AS "setupPending"
      FROM accounts a JOIN tenants t ON t.owner_id = a.id
      WHERE a.role = 'CUSTOMER' AND a.status = 'ACTIVE'
        AND (a.id = ${filter.accountId ?? null}::uuid OR a.email = ${filter.email ?? null})
      FOR UPDATE OF a`;
    return account ?? null;
  },
  hashPassword,
  async updatePassword(tx: Tx, account, passwordHash) {
    await tx.account.update({
      where: { id: account.id },
      data: { password_hash: passwordHash, must_change_password: false, temporary_password_expires_at: null },
    });
    await tx.credential.deleteMany({ where: { user_id: account.id } });
    await tx.session.updateMany({ where: { user_id: account.id, revoked_at: null }, data: { revoked_at: new Date() } });
    await platformEvent(tx, account.id, 'CUSTOMER_PASSWORD_RECOVERED', account.id, randomUUID());
  },
  createTransport: nodemailer.createTransport,
});
