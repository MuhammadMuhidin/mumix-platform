import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import { z } from 'zod';

const sessionSchema = z.object({ userId: z.uuid(), version: z.int().positive(), ssoSid: z.string().min(1).max(255).optional() }).strict();

const loginWindowMs = 60_000;
const checkLoginAttempts = `
  for index, key in ipairs(KEYS) do
    redis.call('ZREMRANGEBYSCORE', key, '-inf', ARGV[1] - ARGV[2])
    if redis.call('ZCARD', key) >= tonumber(ARGV[index + 3]) then
      return 0
    end
  end
  for _, key in ipairs(KEYS) do
    redis.call('ZADD', key, ARGV[1], ARGV[3])
    redis.call('PEXPIRE', key, ARGV[2])
  end
  return 1
`;

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function createSessionStore(redis: Redis, ttlSeconds: number, namespace = 'auth') {
  return {
    async create(userId: string, version: number, ssoSid?: string) {
      const sessionToken = randomBytes(32).toString('base64url');
      if (ssoSid) {
        const expiresIn = Math.min(300, ttlSeconds);
        const created = await redis.eval("if redis.call('GET',KEYS[1]) then return 0 end redis.call('SET',KEYS[2],ARGV[1],'EX',ARGV[2]); return 1", 2, `${namespace}:sso-revoked:${digest(ssoSid)}`, `${namespace}:session:${digest(sessionToken)}`, JSON.stringify({userId,version,ssoSid}), expiresIn);
        if (created !== 1) throw new Error('SSO session revoked');
        return {sessionToken, expiresIn};
      }
      await redis.set(
        `${namespace}:session:${digest(sessionToken)}`,
        JSON.stringify({ userId, version }),
        'EX',
        ttlSeconds,
      );
      return { sessionToken, expiresIn: ttlSeconds };
    },
    async find(sessionToken: string) {
      const json = await redis.get(`${namespace}:session:${digest(sessionToken)}`);
      if (json === null) return null;
      const parsed = sessionSchema.safeParse(JSON.parse(json));
      if (!parsed.success) return null;
      if (parsed.data.ssoSid && await redis.get(`${namespace}:sso-revoked:${digest(parsed.data.ssoSid)}`)) return null;
      return parsed.data;
    },
    async revokeSso(sid: string) {
      await redis.set(`${namespace}:sso-revoked:${digest(sid)}`, '1', 'EX', 28800);
    },
    async revoke(sessionToken: string) {
      await redis.del(`${namespace}:session:${digest(sessionToken)}`);
    },
    async allowLogin(ip: string, email: string) {
      const result = await redis.eval(
        checkLoginAttempts, 2,
        `${namespace}:login:ip:${digest(ip)}`, `${namespace}:login:account:${digest(email)}`,
        Date.now(), loginWindowMs, randomUUID(), 100, 10,
      );
      return result === 1;
    },
  };
}
