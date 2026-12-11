import { createHash } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';
import type { createInvitationRedis } from './redis';

// PostgreSQL is authoritative for public invitation reads. No stale local
// or Redis documents in the candidate backend; retain the use-case contract.
export function createInvitationPostgresState(prisma: PrismaClient): ReturnType<typeof createInvitationRedis> {
  return {
    get: async () => undefined,
    set: async () => undefined,
    invalidate: async () => undefined,
    async allow(kind, slug, ip) {
      const key=createHash('sha256').update(JSON.stringify([kind,slug,ip])).digest('hex');
      try {
        const rows=await prisma.$queryRaw<{allowed:boolean}[]>`
          SELECT wedding_guest_allow(${key}) AS allowed`;
        return rows[0]?.allowed===true;
      } catch {
        return false;
      }
    },
  };
}

export function startGuestStateCleanup(prisma: PrismaClient, reportFailure: () => void) {
  let active: Promise<void> | undefined;
  const timer=setInterval(() => {
    if (active) return;
    active=(async () => {
      await prisma.$executeRaw`DELETE FROM wedding_guest_windows WHERE key IN
        (SELECT key FROM wedding_guest_windows WHERE expires_at<=clock_timestamp()
         ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED)`;
    })().catch(reportFailure).finally(() => { active=undefined; });
  },30_000);
  timer.unref();
  return async () => { clearInterval(timer); await active; };
}
