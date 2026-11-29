import { expect, it } from 'vitest';
import { createLogger } from './logger';

it('redacts credentials, cookies and session tokens while retaining audit fields', () => {
  const records: string[] = [];
  const logger = createLogger({ write: (line) => records.push(line) });
  const secret = 'sensitive-value';
  logger.info({
    userId: 'customer-id',
    password: secret,
    user: { passwordHash: secret },
    req: { url: `/auth/login?password=${secret}`, headers: { cookie: secret, authorization: secret } },
    res: { headers: { 'set-cookie': secret } },
    response: { data: { sessionToken: secret } },
  }, 'User logged in');

  expect(records).toHaveLength(1);
  expect(records[0]).not.toContain(secret);
  expect(records[0]).toContain('"userId":"customer-id"');
  expect(records[0]?.match(/\[Redacted\]/g)).toHaveLength(7);
});
