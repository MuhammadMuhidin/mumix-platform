import Redis from 'ioredis';

export function createRedis(url: string) {
  return new Redis(url, {
    commandTimeout: 100,
    connectTimeout: 1000,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
  });
}
