import { describe, expect, it } from 'vitest';
import type { ThemeContent } from '@/themes/contract';
import { withDemoEventDates } from './demo-event-dates';

const demo: ThemeContent = {
  bride: 'Rika',
  groom: 'Dimas',
  family: {
    brideFather: 'A', brideMother: 'B', brideChildOrder: '',
    groomFather: 'C', groomMother: 'D', groomChildOrder: '',
  },
  events: [
    { title: 'Akad Nikah', date: '2027-02-14', time: '09:00', venue: 'Pendopo', address: 'Bogor' },
    { title: 'Resepsi', date: '2027-02-14', time: '11:00', venue: 'Gedung', address: 'Bogor',
      mapsUrl: 'https://maps.app.goo.gl/example' },
  ],
  story: '',
  gift: { bank: '', account: '', holder: '' },
  media: [],
};

describe('evergreen demo event dates', () => {
  it.each([
    ['2026-12-10T03:31:00Z', '2027-01-31'],
    ['2027-01-10T00:00:00Z', '2027-02-28'],
    ['2027-02-01T00:00:00Z', '2027-03-28'],
    ['2027-03-01T00:00:00Z', '2027-04-25'],
    ['2032-01-15T00:00:00Z', '2032-02-29'],
    ['2026-11-30T16:59:59.999Z', '2026-12-27'],
    ['2026-11-30T17:00:00.000Z', '2027-01-31'],
    ['2026-12-31T16:59:59.999Z', '2027-01-31'],
    ['2026-12-31T17:00:00.000Z', '2027-02-28'],
  ])('uses the last Sunday of the next Jakarta month at %s', (now, expected) => {
    const result = withDemoEventDates(demo, new Date(now));
    expect(result.events.map(event => event.date)).toEqual([expected, expected]);
  });

  it('preserves the full content except event dates and does not mutate the input', () => {
    const before = structuredClone(demo);
    const result = withDemoEventDates(demo, new Date('2026-12-10T00:00:00Z'));
    expect(result).toEqual({
      ...before,
      events: before.events.map(event => ({ ...event, date: '2027-01-31' })),
    });
    expect(demo).toEqual(before);
    expect(result.events).not.toBe(demo.events);
    expect(result.events[0]).not.toBe(demo.events[0]);
  });
});
