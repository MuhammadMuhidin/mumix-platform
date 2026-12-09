import { describe, expect, it } from 'vitest';
import { invitationDeadline } from './invitation-deadline';

describe('invitation expiry in WIB', () => {
  it('clamps shorter months while preserving local time', () => {
    expect(invitationDeadline(new Date('2027-01-31T16:30:00Z')).toISOString()).toBe('2027-02-28T16:30:00.000Z');
    expect(invitationDeadline(new Date('2028-01-31T16:30:00Z')).toISOString()).toBe('2028-02-29T16:30:00.000Z');
    expect(invitationDeadline(new Date('2026-12-31T20:00:00Z')).toISOString()).toBe('2027-01-31T20:00:00.000Z');
  });
});
