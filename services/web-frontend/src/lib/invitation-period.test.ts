import { describe, expect, it } from 'vitest';
import { invitationPeriod, invitationPeriodEnd, formatInvitationDate } from './invitation-period';

describe('admin invitation active period', () => {
  const published = '2026-11-25T02:00:00.000Z';
  const at = (value: string) => Date.parse(value);
  it('adds a calendar month, including shorter months and leap years', () => {
    expect(invitationPeriodEnd(published)).toBe('2026-12-25T02:00:00.000Z');
    expect(invitationPeriodEnd('2027-01-31T16:30:00.000Z')).toBe('2027-02-28T16:30:00.000Z');
    expect(invitationPeriodEnd('2028-01-31T16:30:00.000Z')).toBe('2028-02-29T16:30:00.000Z');
    expect(invitationPeriodEnd('2026-12-31T20:00:00.000Z')).toBe('2027-01-31T20:00:00.000Z');
  });
  it('uses calendar days in WIB for the badge and H-day boundary', () => {
    for (const [date, days, tone] of [
      ['2026-12-04T17:00:00Z', 20, 'safe'],
      ['2026-12-05T17:00:00Z', 19, 'warning'],
      ['2026-12-17T17:00:00Z', 7, 'warning'],
      ['2026-12-23T17:00:00Z', 1, 'warning'],
      ['2026-12-24T17:00:00Z', 0, 'ended'],
      ['2026-12-25T17:00:00Z', -1, 'ended'],
    ] as const) {
      expect(invitationPeriod(published, 'LIVE', at(date))).toMatchObject({ days, tone, label: days <= 0 ? 'Masa berakhir' : days + ' hari lagi' });
    }
  });
  it('handles early manual expiry and missing publication data', () => {
    expect(invitationPeriod(published, 'EXPIRED', at(published))).toMatchObject({ tone: 'ended', label: 'Masa berakhir' });
    expect(invitationPeriod(null, 'LIVE', at(published))).toMatchObject({ tone: 'unknown', end: null });
    expect(formatInvitationDate(published)).toContain('WIB');
    expect(formatInvitationDate(published)).toContain('09');
  });
});
