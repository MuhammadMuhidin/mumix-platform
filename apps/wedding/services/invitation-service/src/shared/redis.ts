import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';

const cachedInvitation = z.strictObject({
  slug: z.string(),
  themeId: z.string(),
  content: z.json(),
  status: z.literal('LIVE'),
  musicId: z.uuid().nullable().optional(),
  version: z.int().positive(),
  publishedAt: z.iso.datetime().nullable(),
});

export type PublicInvitation = Omit<z.infer<typeof cachedInvitation>, 'content'> & {
  content: Prisma.JsonValue;
};

const slidingWindow = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local window = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
  return 0
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return 1
`;

const cacheKey = (slug: string) => `inv:${slug}`;
const windowMs = 60_000;

interface RedisCommands {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, unit: 'EX', ttl: number): Promise<unknown>;
  del(key: string): Promise<number>;
  eval(script: string, keyCount: number, ...args: (string | number)[]): Promise<unknown>;
}

export function createInvitationRedis(redis: RedisCommands) {
  return {
    async get(slug: string) {
      try {
        const raw = await redis.get(cacheKey(slug));
        if (!raw) return undefined;
        const parsed = cachedInvitation.safeParse(JSON.parse(raw));
        return parsed.success && parsed.data.slug === slug ? parsed.data : undefined;
      } catch {
        return undefined;
      }
    },
    async set(value: PublicInvitation) {
      try {
        await redis.set(cacheKey(value.slug), JSON.stringify(value), 'EX', 300);
      } catch {
        // PostgreSQL remains available on a cache miss.
      }
    },
    async invalidate(slug: string) {
      try {
        await redis.del(cacheKey(slug));
      } catch {
        // Cache hits always verify the current PostgreSQL status and version.
      }
    },
    async allow(kind: 'wish' | 'rsvp', slug: string, ip: string) {
      try {
        const result = await redis.eval(
          slidingWindow, 1, `limit:inv:${kind}:${slug}:${ip}`, windowMs, 5, randomUUID(),
        );
        return result === 1;
      } catch {
        return false;
      }
    },
  };
}

export function createRedisClient(url: string) {
  return new Redis(url, {
    commandTimeout: 75,
    connectTimeout: 1000,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
  });
}
