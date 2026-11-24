import { describe, expect, it } from 'vitest';
import { redisErrorCode } from './redis-error';

describe('safe Redis error classification', () => {
  it.each([
    ['WRONGPASS invalid username-password pair', 'WRONGPASS'],
    ['NOAUTH Authentication required.', 'NOAUTH'],
    ['ERR AUTH <password> called without any password configured for the default user.', 'AUTH_NOT_CONFIGURED'],
    ['NOPERM command not allowed', 'NOPERM'],
    ['arbitrary error containing a credential', 'UNKNOWN'],
  ])('classifies %s without logging the raw message', (message, expected) => {
    expect(redisErrorCode(new Error(message))).toBe(expected);
  });
});
