import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export function createPostgresSessionStore(prisma: PrismaClient, ttlSeconds: number, namespace = 'auth') {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 604800) throw new Error('Invalid session TTL');
  return {
    async create(userId: string, version: number) {
      const sessionToken = randomBytes(32).toString('base64url');
      await prisma.$executeRaw`
        INSERT INTO wedding_auth_sessions(namespace,token_hash,user_id,version,expires_at)
        VALUES (${namespace},${digest(sessionToken)},${userId}::uuid,${version}::integer,
                clock_timestamp()+${ttlSeconds}::integer*interval '1 second')`;
      return { sessionToken, expiresIn: ttlSeconds };
    },
    async find(sessionToken: string) {
      const rows = await prisma.$queryRaw<{userId: string; version: number}[]>`
        SELECT user_id AS "userId", version FROM wedding_auth_sessions
        WHERE namespace=${namespace} AND token_hash=${digest(sessionToken)}
        AND expires_at>clock_timestamp()`;
      return rows[0] ?? null;
    },
    async revoke(sessionToken: string) {
      await prisma.$executeRaw`DELETE FROM wedding_auth_sessions
        WHERE namespace=${namespace} AND token_hash=${digest(sessionToken)}`;
    },
    async allowLogin(ip: string, email: string) {
      const rows = await prisma.$queryRaw<{allowed:boolean}[]>`
        SELECT wedding_auth_allow_login(${namespace},${digest('ip:'+ip)},${digest('account:'+email)}) AS allowed`;
      return rows[0]?.allowed === true;
    },
  };
}

export function startAuthStateCleanup(prisma: PrismaClient, reportFailure: () => void) {
  let active: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (active) return;
    active = (async () => {
      await prisma.$executeRaw`DELETE FROM wedding_auth_sessions WHERE (namespace,token_hash) IN
        (SELECT namespace,token_hash FROM wedding_auth_sessions WHERE expires_at<=clock_timestamp()
         ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED)`;
      await prisma.$executeRaw`DELETE FROM wedding_auth_login_windows WHERE (namespace,key) IN
        (SELECT namespace,key FROM wedding_auth_login_windows WHERE expires_at<=clock_timestamp()
         ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED)`;
    })().catch(reportFailure).finally(() => { active=undefined; });
  }, 30_000);
  timer.unref();
  return async () => { clearInterval(timer); await active; };
}
